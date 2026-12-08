import { useCallback, useEffect, useMemo, useRef, useState, Fragment } from 'react';
import { Link } from 'react-router-dom';
import {
  ackAnomaly,
  assignAnomaly,
  fetchAnomalies,
  fetchAnomalyEpisodes,
  type AnomalyEvent,
  type AnomalySummary,
} from '@/api/anomalies';
import { listUserDirectory, type UserDirectoryEntry } from '@/api/users';
import { useAuth } from '@/auth/AuthContext';
import { AdminLayout } from '@/components/AdminLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { COPY } from '@/lib/glossary';
import { fmtDate, fmtNumber } from '@/lib/format';
import {
  ANOMALY_CODE_OPTIONS,
  ANOMALY_SINCE_OPTIONS,
  anomalyCodeLabel,
  anomalyEndpointLabel,
  anomalyMapHref,
  compareAnomalies,
  eventCodeLabel,
  formatAnomalyDescription,
  matchesAnomalySearch,
  nextAnomalySort,
  relTime,
  severityLabel,
  sinceIsoHoursAgo,
  type AnomalySortDir,
  type AnomalySortKey,
} from './anomalyDisplay';
import { AnomalyPeersPanel } from './AnomalyPeersPanel';
import { rememberMapAlert } from '@/pages/Map/AnomalyActiveBanner';
import './anomalies.css';

function EpisodesPanel({
  sinceHours,
  includeAcked,
}: {
  sinceHours: string;
  includeAcked: boolean;
}) {
  const [episodes, setEpisodes] = useState<import('@/api/anomalies').AnomalyEpisode[]>([]);
  const [open, setOpen] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchAnomalyEpisodes({
      since: sinceIsoHoursAgo(Number(sinceHours) || 24),
      include_acked: includeAcked ? '1' : undefined,
    })
      .then((data) => {
        if (!cancelled) setEpisodes(data.episodes || []);
      })
      .catch((e) => {
        if (!cancelled) toast(e instanceof Error ? e.message : COPY.episodesLoadFailed, 'error');
      });
    return () => {
      cancelled = true;
    };
  }, [open, sinceHours, includeAcked, toast]);

  if (!open) {
    return (
      <button type="button" className="btn sm ghost anomaly-episodes-toggle" onClick={() => setOpen(true)}>
        Связанные алерты
      </button>
    );
  }

  return (
    <section className="card card-compact anomaly-episodes-panel">
      <div className="anomaly-episodes-head">
        <h3 className="card-title">Связанные алерты</h3>
        <button type="button" className="btn sm" onClick={() => setOpen(false)}>
          Скрыть
        </button>
      </div>
      {!episodes.length ? (
        <p className="hint">За этот период связанных алертов нет.</p>
      ) : null}
      {episodes.map((ep) => (
        <div key={ep.episode_id || ep.anchor_ip} className="anomaly-episode-row">
          <strong>{ep.anchor_ip || ep.episode_id?.slice(0, 8) || 'н/д'}</strong>
          <span className={`sev-${ep.max_severity}`}>{severityLabel(ep.max_severity)}</span>
          <span>{fmtNumber(ep.alert_count ?? 0)} алертов</span>
          <span className="hint">
            {(ep.codes || []).map(anomalyCodeLabel).filter(Boolean).join(', ')}
          </span>
          <span className="hint">{relTime(ep.updated_at)}</span>
        </div>
      ))}
    </section>
  );
}

function AnomalyRowActions({
  item,
  acked,
  expanded,
  canPeers,
  acking,
  confirmClose,
  onConfirmClose,
  onCancelConfirm,
  onTogglePeers,
  onClose,
}: {
  item: AnomalyEvent;
  acked: boolean;
  expanded: boolean;
  canPeers: boolean;
  acking: boolean;
  confirmClose: boolean;
  onConfirmClose: () => void;
  onCancelConfirm: () => void;
  onTogglePeers: () => void;
  onClose: () => void;
}) {
  const mapPrimary = item.severity === 'high' && !acked;
  const moreRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    if (!confirmClose) return;
    const t = window.setTimeout(() => onCancelConfirm(), 5000);
    return () => window.clearTimeout(t);
  }, [confirmClose, onCancelConfirm]);

  return (
    <div className="anomaly-row-actions">
      {item.fingerprint ? (
        <Link
          to={anomalyMapHref(item)}
          className={`btn sm${mapPrimary ? ' primary' : ''}`}
          title={COPY.investigateHint}
          onClick={() => rememberMapAlert(item)}
        >
          Разбор
        </Link>
      ) : null}
      {canPeers || !acked ? (
        <details
          ref={moreRef}
          className="anomaly-more"
          onToggle={(e) => {
            if (!(e.currentTarget as HTMLDetailsElement).open) onCancelConfirm();
          }}
        >
          <summary className="btn sm ghost" title="Ещё действия">
            Ещё
          </summary>
          <div className="anomaly-more-menu" role="menu">
            {canPeers ? (
              <button
                type="button"
                className="anomaly-more-item"
                role="menuitem"
                title={COPY.peersActionHint}
                onClick={() => {
                  onTogglePeers();
                  moreRef.current?.removeAttribute('open');
                }}
              >
                {expanded ? 'Скрыть связи' : 'Связи'}
              </button>
            ) : null}
            {!acked ? (
              <>
                {canPeers ? <div className="anomaly-more-sep" /> : null}
                {!confirmClose ? (
                  <button
                    type="button"
                    className="anomaly-more-item"
                    role="menuitem"
                    disabled={acking}
                    title={COPY.closeConfirmHint}
                    onClick={onConfirmClose}
                  >
                    Закрыть
                  </button>
                ) : (
                  <button
                    type="button"
                    className="anomaly-more-item anomaly-more-item--danger"
                    role="menuitem"
                    disabled={acking}
                    title={COPY.closeConfirmHint}
                    onClick={() => {
                      onClose();
                      moreRef.current?.removeAttribute('open');
                    }}
                  >
                    Подтвердить закрытие
                  </button>
                )}
              </>
            ) : null}
          </div>
        </details>
      ) : null}
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  activeKey,
  dir,
  onSort,
}: {
  label: string;
  sortKey: AnomalySortKey;
  activeKey: AnomalySortKey;
  dir: AnomalySortDir;
  onSort: (key: AnomalySortKey) => void;
}) {
  const active = activeKey === sortKey;
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        className={`anomaly-sort-btn${active ? ' is-active' : ''}`}
        onClick={() => onSort(sortKey)}
      >
        {label}
        <span className="anomaly-sort-ind" aria-hidden="true">
          {active ? (dir === 'asc' ? '↑' : '↓') : ''}
        </span>
      </button>
    </th>
  );
}

export default function AnomaliesPage() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [rows, setRows] = useState<AnomalyEvent[]>([]);
  const [summary, setSummary] = useState<AnomalySummary | null>(null);
  const [directory, setDirectory] = useState<UserDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [severity, setSeverity] = useState('');
  const [code, setCode] = useState('');
  const [sinceHours, setSinceHours] = useState('24');
  const [includeAcked, setIncludeAcked] = useState(false);
  const [limit, setLimit] = useState('100');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<AnomalySortKey>('detected_at');
  const [sortDir, setSortDir] = useState<AnomalySortDir>('desc');
  const [acking, setAcking] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [expandedFp, setExpandedFp] = useState<string | null>(null);
  const [confirmCloseFp, setConfirmCloseFp] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [denseCols, setDenseCols] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(0);
  const [focusIdx, setFocusIdx] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const hours = Number(sinceHours) || 24;
      const data = await fetchAnomalies({
        since: sinceIsoHoursAgo(hours),
        severity: severity || undefined,
        code: code || undefined,
        include_acked: includeAcked ? '1' : undefined,
        limit: Number(limit) || 100,
      });
      setRows(data.items || []);
      setSummary(data.summary || null);
      setLoadError('');
      setLastUpdated(data.summary?.updated_at || new Date().toISOString());
      setSelected(new Set());
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Не удалось загрузить аномалии';
      setLoadError(msg);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [code, includeAcked, limit, sinceHours, severity, toast]);

  useEffect(() => {
    document.title = 'ГеоАтлас: Аномалии';
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 300);
    return () => window.clearTimeout(t);
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    void listUserDirectory()
      .then((data) => {
        if (!cancelled) setDirectory(data.users || []);
      })
      .catch(() => {
        if (!cancelled) setDirectory([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick((n) => n + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const filtersActive =
    Boolean(severity || code || search) ||
    includeAcked ||
    sinceHours !== '24' ||
    limit !== '100';

  function resetFilters() {
    setSeverity('');
    setCode('');
    setSinceHours('24');
    setIncludeAcked(false);
    setLimit('100');
    setSearch('');
  }

  const filtered = useMemo(
    () => rows.filter((row) => matchesAnomalySearch(row, search)),
    [rows, search],
  );

  const sorted = useMemo(() => {
    const list = [...filtered];
    list.sort((a, b) => compareAnomalies(a, b, sortKey, sortDir));
    return list;
  }, [filtered, sortKey, sortDir]);

  useEffect(() => {
    setFocusIdx((i) => Math.min(i, Math.max(0, sorted.length - 1)));
  }, [sorted.length]);

  function onSort(nextKey: AnomalySortKey) {
    const next = nextAnomalySort(sortKey, sortDir, nextKey);
    setSortKey(next.key);
    setSortDir(next.dir);
  }

  const showSummary =
    (summary?.high || 0) > 0 ||
    (summary?.warn || 0) > 0 ||
    (summary?.total || 0) > 0 ||
    filtered.length > 0;

  const showEpisodes = (summary?.total || 0) > 0 || filtered.length > 0 || includeAcked;

  const infoCount = useMemo(
    () => rows.filter((r) => r.severity === 'info' && !r.acknowledged).length,
    [rows],
  );

  const fioByUsername = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of directory) {
      const fio = (u.full_name || '').trim();
      if (u.username && fio) map.set(u.username, fio);
    }
    if (user?.username) {
      const selfFio = (user.full_name || '').trim();
      if (selfFio) map.set(user.username, selfFio);
    }
    return map;
  }, [directory, user?.full_name, user?.username]);

  const personLabel = useCallback(
    (username: string | undefined | null) => {
      const login = (username || '').trim();
      if (!login) return '';
      return fioByUsername.get(login) || login;
    },
    [fioByUsername],
  );

  const assigneeOptions = useMemo(() => {
    const names = new Set(directory.map((u) => u.username));
    if (user?.username) names.add(user.username);
    for (const row of rows) {
      if (row.assigned_to) names.add(row.assigned_to);
      if (row.ack_by) names.add(row.ack_by);
    }
    return [...names]
      .filter(Boolean)
      .map((username) => ({ username, label: personLabel(username) || username }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ru'));
  }, [directory, personLabel, rows, user?.username]);

  function toggleSeverityFilter(next: string) {
    setSeverity((cur) => (cur === next ? '' : next));
  }

  const closeAlert = useCallback(
    async (item: AnomalyEvent) => {
      const fp = item.fingerprint;
      if (!fp || acking) return;
      setAcking(fp);
      setConfirmCloseFp(null);
      try {
        const res = await ackAnomaly(fp);
        const closer = res.ack_by || user?.username || '';
        if (!includeAcked) {
          setRows((prev) => prev.filter((r) => r.fingerprint !== fp));
        } else {
          setRows((prev) =>
            prev.map((r) =>
              r.fingerprint === fp
                ? {
                    ...r,
                    acknowledged: true,
                    ack_by: closer || r.ack_by,
                    assigned_to: r.assigned_to || closer,
                  }
                : r,
            ),
          );
        }
        setSelected((prev) => {
          if (!prev.has(fp)) return prev;
          const next = new Set(prev);
          next.delete(fp);
          return next;
        });
        setSummary((prev) => {
          if (!prev || includeAcked) return prev;
          const high =
            item.severity === 'high' ? Math.max(0, (prev.high || 0) - 1) : prev.high || 0;
          const warn =
            item.severity === 'warn' ? Math.max(0, (prev.warn || 0) - 1) : prev.warn || 0;
          return { ...prev, high, warn, total: Math.max(0, (prev.total || 0) - 1) };
        });
        toast(
          closer
            ? `Алерт закрыт (${personLabel(closer) || closer})`
            : 'Алерт закрыт',
          'success',
        );
      } catch (e) {
        toast(e instanceof Error ? e.message : 'Не удалось закрыть алерт', 'error');
      } finally {
        setAcking(null);
      }
    },
    [acking, includeAcked, personLabel, toast, user?.username],
  );

  async function onAssign(
    item: AnomalyEvent,
    assignedTo: string,
    opts?: { skipConfirm?: boolean },
  ) {
    const fp = item.fingerprint;
    if (!fp || assigning) return;
    const prev = (item.assigned_to || '').trim();
    if (prev === assignedTo) return;
    if (!opts?.skipConfirm && prev && prev !== assignedTo) {
      const ok = window.confirm(
        assignedTo
          ? `Сменить ответственного с «${personLabel(prev) || prev}» на «${personLabel(assignedTo) || assignedTo}»?`
          : `Снять назначение с «${personLabel(prev) || prev}»?`,
      );
      if (!ok) return;
    }
    setAssigning(fp);
    try {
      await assignAnomaly(fp, assignedTo);
      setRows((prevRows) =>
        prevRows.map((r) =>
          r.fingerprint === fp ? { ...r, assigned_to: assignedTo || undefined } : r,
        ),
      );
      toast(
        assignedTo
          ? `Назначено на ${personLabel(assignedTo) || assignedTo}`
          : 'Назначение снято',
        'success',
      );
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Не удалось назначить исполнителя', 'error');
    } finally {
      setAssigning(null);
    }
  }

  const openSelected = useMemo(
    () => sorted.filter((r) => r.fingerprint && selected.has(r.fingerprint) && !r.acknowledged),
    [sorted, selected],
  );

  async function bulkClose() {
    if (!openSelected.length) return;
    const ok = window.confirm(
      `Закрыть ${openSelected.length} алерт(ов)? Действие необратимо.`,
    );
    if (!ok) return;
    for (const item of openSelected) {
      await closeAlert(item);
    }
  }

  async function bulkAssign(assignedTo: string) {
    if (!openSelected.length || !assignedTo) return;
    const ok = window.confirm(
      `Назначить ${openSelected.length} алерт(ов) на «${personLabel(assignedTo) || assignedTo}»?`,
    );
    if (!ok) return;
    for (const item of openSelected) {
      await onAssign(item, assignedTo, { skipConfirm: true });
    }
  }

  function toggleSelect(fp: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(fp)) next.delete(fp);
      else next.add(fp);
      return next;
    });
  }

  function toggleSelectAll() {
    const fps = sorted.map((r) => r.fingerprint).filter(Boolean) as string[];
    setSelected((prev) => {
      if (fps.length && fps.every((fp) => prev.has(fp))) return new Set();
      return new Set(fps);
    });
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable;
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === 'Escape') {
        setConfirmCloseFp(null);
        setSelected(new Set());
        document.querySelectorAll('details.anomaly-more[open]').forEach((el) => {
          el.removeAttribute('open');
        });
        return;
      }
      if (typing) return;
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        void load();
        return;
      }
      if (!sorted.length) return;
      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusIdx((i) => Math.min(sorted.length - 1, i + 1));
        return;
      }
      if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusIdx((i) => Math.max(0, i - 1));
        return;
      }
      if (e.key === 'x' || e.key === 'X') {
        const fp = sorted[focusIdx]?.fingerprint;
        if (fp) toggleSelect(fp);
        return;
      }
      if (e.key === 'c' || e.key === 'C') {
        const item = sorted[focusIdx];
        if (!item || item.acknowledged || !item.fingerprint) return;
        if (confirmCloseFp === item.fingerprint) void closeAlert(item);
        else setConfirmCloseFp(item.fingerprint);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeAlert, confirmCloseFp, focusIdx, load, sorted]);

  const moduleOff = summary?.module_loaded === false;
  const scanPaused = !moduleOff && summary?.enabled === false;
  const searchActive = Boolean(search.trim());
  const colCount = denseCols ? 8 : 11;
  void nowTick;

  const filterChips: { key: string; label: string; clear: () => void }[] = [];
  if (severity) {
    filterChips.push({
      key: 'sev',
      label: `Важность: ${severityLabel(severity)}`,
      clear: () => setSeverity(''),
    });
  }
  if (code) {
    filterChips.push({
      key: 'code',
      label: `Тип: ${anomalyCodeLabel(code) || code}`,
      clear: () => setCode(''),
    });
  }
  if (search.trim()) {
    filterChips.push({
      key: 'q',
      label: `Поиск: ${search.trim()}`,
      clear: () => setSearch(''),
    });
  }
  if (includeAcked) {
    filterChips.push({
      key: 'acked',
      label: 'С закрытыми',
      clear: () => setIncludeAcked(false),
    });
  }
  if (sinceHours !== '24') {
    filterChips.push({
      key: 'since',
      label: ANOMALY_SINCE_OPTIONS.find((o) => o.value === sinceHours)?.label || sinceHours,
      clear: () => setSinceHours('24'),
    });
  }
  if (limit !== '100') {
    filterChips.push({
      key: 'limit',
      label: `до ${limit}`,
      clear: () => setLimit('100'),
    });
  }

  return (
    <AdminLayout title="Аномалии">
      <div className="page-content-inner wide">
        {moduleOff ? (
          <p className="hint warn-banner">
            Модуль аномалий отключён на сервере. Журнал недоступен — обратитесь к администратору.
          </p>
        ) : null}
        {scanPaused ? (
          <p className="hint warn-banner">
            Поиск аномалий приостановлен в{' '}
            <Link to="/anomalies/engine">движке аномалий</Link>: журнал показывает ранее найденные
            алерты.
          </p>
        ) : null}
        {!moduleOff && !scanPaused && summary?.learning ? (
          <div className="anomaly-learning-note" role="status">
            <p className="page-lead">
              Пока идёт привыкание, часть правил ограничена.
            </p>
            <details className="hint-more">
              <summary>Подробнее</summary>
              <p>
                «Новая страна» не ищется. «Регулярные короткие сессии» показываются только если
                внешний адрес уже отмечен. Параметры: в{' '}
                <Link to="/anomalies/engine">движке аномалий</Link>.
              </p>
            </details>
          </div>
        ) : null}

        {showEpisodes ? (
          <div className="anomaly-episodes-wrap">
            <EpisodesPanel sinceHours={sinceHours} includeAcked={includeAcked} />
          </div>
        ) : null}

        {showSummary ? (
          <div className="anomaly-summary-row" role="group" aria-label="Сводка по важности">
            <button
              type="button"
              className={`anomaly-summary-chip${severity === 'high' ? ' is-active' : ''}`}
              aria-pressed={severity === 'high'}
              onClick={() => toggleSeverityFilter('high')}
            >
              <span className="anomaly-summary-label">Важно</span>
              <strong className="sev-high">{fmtNumber(summary?.high || 0)}</strong>
            </button>
            <button
              type="button"
              className={`anomaly-summary-chip${severity === 'warn' ? ' is-active' : ''}`}
              aria-pressed={severity === 'warn'}
              onClick={() => toggleSeverityFilter('warn')}
            >
              <span className="anomaly-summary-label">Внимание</span>
              <strong className="sev-warn">{fmtNumber(summary?.warn || 0)}</strong>
            </button>
            <button
              type="button"
              className={`anomaly-summary-chip${severity === 'info' ? ' is-active' : ''}`}
              aria-pressed={severity === 'info'}
              onClick={() => toggleSeverityFilter('info')}
              title="Справочные алерты (severity=info)"
            >
              <span className="anomaly-summary-label">Справка</span>
              <strong className="sev-info">{fmtNumber(infoCount)}</strong>
            </button>
            <button
              type="button"
              className={`anomaly-summary-chip${!severity ? ' is-active' : ''}`}
              aria-pressed={!severity}
              onClick={() => setSeverity('')}
            >
              <span className="anomaly-summary-label">Открытые</span>
              <strong>{fmtNumber(summary?.total || 0)}</strong>
            </button>
          </div>
        ) : null}

        <div className="toolbar anomaly-toolbar">
          <div className="anomaly-toolbar-search">
            <input
              ref={searchRef}
              type="search"
              className="anomaly-toolbar-control"
              placeholder="Поиск по загруженным…"
              aria-label="Поиск по загруженным алертам"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {searchActive ? (
            <span className="hint anomaly-search-count" role="status">
              В загруженных: {fmtNumber(filtered.length)}
            </span>
          ) : null}
          <div className="anomaly-toolbar-filters">
            <select
              className="anomaly-toolbar-control"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              aria-label="Тип"
            >
              {ANOMALY_CODE_OPTIONS.map((opt) => (
                <option key={opt.value || 'all'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              className="anomaly-toolbar-control"
              value={sinceHours}
              onChange={(e) => setSinceHours(e.target.value)}
              aria-label="Период"
            >
              {ANOMALY_SINCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <select
              className="anomaly-toolbar-control"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
              aria-label="Лимит"
            >
              {[50, 100, 200].map((n) => (
                <option key={n} value={String(n)}>
                  до {n}
                </option>
              ))}
            </select>
            <label className="checkbox anomaly-include-acked">
              <input
                type="checkbox"
                checked={includeAcked}
                onChange={(e) => setIncludeAcked(e.target.checked)}
              />
              <span>Показывать закрытые</span>
            </label>
          </div>
          <div className="anomaly-toolbar-actions">
            <button
              type="button"
              className="btn sm"
              aria-pressed={!denseCols}
              title="Показать или скрыть колонки источника, цели и числа событий"
              onClick={() => setDenseCols((v) => !v)}
            >
              {denseCols ? 'Все колонки' : 'Кратко'}
            </button>
            {filtersActive ? (
              <button type="button" className="btn" onClick={resetFilters}>
                Сбросить фильтры
              </button>
            ) : null}
            <button type="button" className="btn" onClick={() => void load()} disabled={loading}>
              Обновить
            </button>
          </div>
        </div>

        {filterChips.length > 0 ? (
          <div className="anomaly-filter-chips" aria-label="Активные фильтры">
            {filterChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                className="anomaly-filter-chip"
                onClick={chip.clear}
                title="Снять фильтр"
              >
                {chip.label}
                <span aria-hidden="true"> ×</span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="anomaly-meta-row">
          {lastUpdated ? (
            <span className="hint" role="status">
              Обновлено {relTime(lastUpdated) || fmtDate(lastUpdated)}
            </span>
          ) : null}
          <details className="anomaly-shortcuts hint">
            <summary>Клавиши</summary>
            <p>
              <kbd>/</kbd> поиск · <kbd>j</kbd>/<kbd>k</kbd> строка · <kbd>x</kbd> выбор ·{' '}
              <kbd>c</kbd> закрыть (дважды) · <kbd>r</kbd> обновить · <kbd>Esc</kbd> сброс
            </p>
          </details>
        </div>

        {openSelected.length > 0 ? (
          <div className="anomaly-bulk-bar" role="toolbar" aria-label="Массовые действия">
            <span>
              Выбрано: {fmtNumber(openSelected.length)}
            </span>
            <button type="button" className="btn sm" onClick={() => void bulkClose()}>
              Закрыть выбранные
            </button>
            <select
              className="anomaly-toolbar-control"
              aria-label="Назначить выбранным"
              defaultValue=""
              onChange={(e) => {
                const v = e.target.value;
                if (v) void bulkAssign(v);
                e.target.value = '';
              }}
            >
              <option value="">Назначить…</option>
              {assigneeOptions.map((opt) => (
                <option key={opt.username} value={opt.username}>
                  {opt.label}
                </option>
              ))}
            </select>
            <button type="button" className="btn sm" onClick={() => setSelected(new Set())}>
              Снять выбор
            </button>
          </div>
        ) : null}

        {(loading || loadError) && sorted.length === 0 ? (
          <div className="table-wrap table-wrap--dense">
            <table className="anomalies-table">
              <thead>
                <tr>
                  <th scope="col">Важность</th>
                  <th scope="col">Обнаружено</th>
                  <th scope="col">Тип</th>
                  <th scope="col">Описание</th>
                  <th scope="col">Ответственный</th>
                  <th scope="col">Статус</th>
                  <th scope="col">
                    <span className="visually-hidden">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <TableLoadRows
                  cols={7}
                  rows={6}
                  loading={loading}
                  error={loadError || undefined}
                  onRetry={() => void load()}
                />
              </tbody>
            </table>
          </div>
        ) : null}

        {!loading && !loadError && sorted.length === 0 ? (
          <EmptyState
            title="Нет алертов по текущим фильтрам"
            description={
              filtersActive
                ? 'Сбросьте фильтры или расширьте период: возможно, события уже есть за другое окно.'
                : 'Когда движок зафиксирует аномалию, она появится здесь.'
            }
            action={
              filtersActive ? (
                <button type="button" className="btn" onClick={resetFilters}>
                  Сбросить фильтры
                </button>
              ) : (
                <Link className="btn primary" to="/">
                  Открыть карту
                </Link>
              )
            }
          />
        ) : null}

        {sorted.length > 0 ? (
          <div
            className={`table-wrap table-wrap--dense anomaly-table-shell${loading ? ' is-refreshing' : ''}`}
            ref={tableRef}
          >
            {loading ? (
              <div className="anomaly-refresh-overlay" role="status">
                Обновление…
              </div>
            ) : null}
            <table className={`anomalies-table${denseCols ? ' is-dense' : ''}`}>
              <thead>
                <tr>
                  <th scope="col" className="anomaly-select-col">
                    <input
                      type="checkbox"
                      aria-label="Выбрать все"
                      checked={
                        sorted.length > 0 &&
                        sorted.every((r) => r.fingerprint && selected.has(r.fingerprint))
                      }
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <SortHeader
                    label="Важность"
                    sortKey="severity"
                    activeKey={sortKey}
                    dir={sortDir}
                    onSort={onSort}
                  />
                  <SortHeader
                    label="Обнаружено"
                    sortKey="detected_at"
                    activeKey={sortKey}
                    dir={sortDir}
                    onSort={onSort}
                  />
                  <SortHeader
                    label="Тип"
                    sortKey="code"
                    activeKey={sortKey}
                    dir={sortDir}
                    onSort={onSort}
                  />
                  <th scope="col">Описание</th>
                  {!denseCols ? <th scope="col">Источник</th> : null}
                  {!denseCols ? <th scope="col">Цель</th> : null}
                  <th scope="col">Ответственный</th>
                  {!denseCols ? (
                    <SortHeader
                      label="Событий"
                      sortKey="event_count"
                      activeKey={sortKey}
                      dir={sortDir}
                      onSort={onSort}
                    />
                  ) : null}
                  <th scope="col">Статус</th>
                  <th scope="col">
                    <span className="visually-hidden">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((item, idx) => {
                  const fp = item.fingerprint || item.title;
                  const acked = Boolean(item.acknowledged);
                  const expanded = expandedFp === item.fingerprint;
                  const canPeers = Boolean(item.src_ip || item.map?.q);
                  const detail =
                    item.detail && typeof item.detail === 'object' && !Array.isArray(item.detail)
                      ? (item.detail as Record<string, unknown>)
                      : undefined;
                  const networkFallback =
                    (typeof detail?.network === 'string' && detail.network.trim()) ||
                    (item.device || '').trim() ||
                    undefined;
                  const srcLabel = anomalyEndpointLabel(
                    item.src_ip,
                    item.src_city,
                    item.src_country,
                    networkFallback,
                  );
                  const dstLabel = anomalyEndpointLabel(
                    item.dst_ip,
                    item.dst_city,
                    item.dst_country,
                  );
                  const statusText = acked
                    ? item.ack_by
                      ? `Закрыт (${personLabel(item.ack_by) || item.ack_by})`
                      : 'Закрыт'
                    : 'Открыт';
                  const focused = idx === focusIdx;
                  return (
                    <Fragment key={fp}>
                      <tr
                        className={[
                          acked ? 'is-acked' : '',
                          expanded ? 'is-expanded' : '',
                          focused ? 'is-focused' : '',
                        ]
                          .filter(Boolean)
                          .join(' ') || undefined}
                        onClick={() => setFocusIdx(idx)}
                      >
                        <td className="anomaly-select-col" data-label="Выбор">
                          {item.fingerprint ? (
                            <input
                              type="checkbox"
                              aria-label={`Выбрать ${eventCodeLabel(item)}`}
                              checked={selected.has(item.fingerprint)}
                              onChange={() => toggleSelect(item.fingerprint!)}
                            />
                          ) : null}
                        </td>
                        <td data-label="Важность">
                          <span className={`anomaly-sev-badge sev-${item.severity || 'warn'}`}>
                            {severityLabel(item.severity)}
                          </span>
                        </td>
                        <td
                          data-label="Обнаружено"
                          title={item.detected_at ? fmtDate(item.detected_at) : undefined}
                        >
                          {relTime(item.detected_at)}
                        </td>
                        <td className="anomaly-type-cell" data-label="Тип" title={eventCodeLabel(item)}>
                          {eventCodeLabel(item)}
                        </td>
                        <td className="anomaly-title-cell" data-label="Описание">
                          <AnomalyDescriptionCell item={item} />
                          {denseCols ? (
                            <div className="anomaly-desc-endpoints hint">
                              {[srcLabel, dstLabel].filter(Boolean).join(' → ') || null}
                            </div>
                          ) : null}
                        </td>
                        {!denseCols ? (
                          <td
                            className={[
                              'anomaly-endpoint-cell',
                              item.src_ip || (networkFallback && srcLabel === networkFallback)
                                ? 'mono'
                                : undefined,
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            data-label="Источник"
                            title={srcLabel || undefined}
                          >
                            {srcLabel ? srcLabel : <span className="anomaly-empty-cell">н/д</span>}
                          </td>
                        ) : null}
                        {!denseCols ? (
                          <td
                            className={['anomaly-endpoint-cell', item.dst_ip ? 'mono' : undefined]
                              .filter(Boolean)
                              .join(' ')}
                            data-label="Цель"
                            title={dstLabel || undefined}
                          >
                            {dstLabel ? dstLabel : <span className="anomaly-empty-cell">н/д</span>}
                          </td>
                        ) : null}
                        <td data-label="Ответственный">
                          {acked ? (
                            <span
                              title={
                                item.ack_by
                                  ? `Закрыл: ${personLabel(item.ack_by) || item.ack_by}`
                                  : undefined
                              }
                            >
                              {personLabel(item.assigned_to || item.ack_by) || 'н/д'}
                            </span>
                          ) : (
                            <select
                              className="anomaly-assignee-select"
                              aria-label="Ответственный"
                              value={item.assigned_to || ''}
                              disabled={assigning === item.fingerprint}
                              onChange={(e) => {
                                void onAssign(item, e.target.value);
                              }}
                            >
                              <option value="">Не назначен</option>
                              {assigneeOptions.map((opt) => (
                                <option key={opt.username} value={opt.username} title={opt.username}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>
                        {!denseCols ? (
                          <td className="mono" data-label="Событий">
                            {fmtNumber(item.event_count || 0)}
                          </td>
                        ) : null}
                        <td data-label="Статус">
                          <span
                            className={`anomaly-status-chip${acked ? ' is-closed' : ' is-open'}`}
                          >
                            {statusText}
                          </span>
                        </td>
                        <td className="actions" data-label="Действия">
                          <AnomalyRowActions
                            item={item}
                            acked={acked}
                            expanded={expanded}
                            canPeers={canPeers}
                            acking={acking === item.fingerprint}
                            confirmClose={confirmCloseFp === item.fingerprint}
                            onConfirmClose={() => setConfirmCloseFp(item.fingerprint || null)}
                            onCancelConfirm={() =>
                              setConfirmCloseFp((cur) =>
                                cur === item.fingerprint ? null : cur,
                              )
                            }
                            onTogglePeers={() =>
                              setExpandedFp((cur) =>
                                cur === item.fingerprint ? null : item.fingerprint || null,
                              )
                            }
                            onClose={() => void closeAlert(item)}
                          />
                        </td>
                      </tr>
                      {expanded && canPeers ? (
                        <tr className="anomaly-peers-row">
                          <td colSpan={colCount}>
                            <AnomalyPeersPanel item={item} />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </AdminLayout>
  );
}

function AnomalyDescriptionCell({ item }: { item: AnomalyEvent }) {
  const parts = formatAnomalyDescription(item);
  return (
    <div className="anomaly-desc">
      <div className="anomaly-desc-subject" title={parts.subject}>
        {parts.subject}
      </div>
      {parts.detail ? (
        <div className="anomaly-desc-detail mono" title={parts.detail}>
          {parts.detail}
        </div>
      ) : null}
      {parts.delta ? (
        <div className="anomaly-desc-delta" title={parts.delta}>
          {parts.delta}
        </div>
      ) : null}
    </div>
  );
}
