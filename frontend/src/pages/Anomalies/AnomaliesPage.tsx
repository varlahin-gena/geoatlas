import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, Fragment } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ackAnomaly,
  assignAnomaly,
  fetchAnomalies,
  fetchAnomalyEpisodes,
  type AnomalyEpisode,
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
import type { MapLine } from '@/api/eventsTypes';
import {
  ANOMALY_CODE_OPTIONS,
  anomalyCodeLabel,
  anomalyDetectedClock,
  anomalyEndpointLabel,
  anomalyFiltersActive,
  anomalyMapHref,
  anomalySearchCountLabel,
  compareAnomalies,
  countOpenAnomalies,
  episodeLeadLabel,
  eventCodeLabel,
  formatAlertCountRu,
  formatAnomalyDescription,
  matchesAnomalySearch,
  nextAnomalySort,
  anomalyRowName,
  peerLinesSearchText,
  relTime,
  severityLabel,
  type AnomalySortDir,
  type AnomalySortKey,
} from './anomalyDisplay';
import {
  ANOMALY_PERIOD_DEFAULT,
  anomalyPeriodSinceIso,
  isPeriodPreset,
  periodSelectSections,
} from './anomalyPeriods';
import { AnomalyPeersPanel } from './AnomalyPeersPanel';
import { rememberMapAlert } from '@/pages/Map/AnomalyActiveBanner';
import './anomalies.css';

function episodePlace(ep: AnomalyEpisode, rows: AnomalyEvent[]): string {
  const fps = new Set((ep.fingerprints || []).filter(Boolean));
  const row = rows.find((r) => r.fingerprint && fps.has(r.fingerprint));
  if (!row) return '';
  return (
    [row.src_city, row.dst_city, row.src_country, row.dst_country]
      .map((part) => (part || '').trim())
      .find(Boolean) || ''
  );
}

function EpisodesPanel({
  sinceIso,
  includeAcked,
  severity,
  code,
  rows,
  onPick,
}: {
  sinceIso: string;
  includeAcked: boolean;
  severity: string;
  code: string;
  rows: AnomalyEvent[];
  onPick: (ep: AnomalyEpisode) => void;
}) {
  const [episodes, setEpisodes] = useState<AnomalyEpisode[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    void fetchAnomalyEpisodes({
      since: sinceIso,
      include_acked: includeAcked ? '1' : undefined,
      severity: severity || undefined,
      code: code || undefined,
    })
      .then((data) => {
        if (!cancelled) setEpisodes(data.episodes || []);
      })
      .catch((e) => {
        if (!cancelled) toast(e instanceof Error ? e.message : COPY.episodesLoadFailed, 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, sinceIso, includeAcked, severity, code, toast]);

  if (!open) {
    return (
      <button
        type="button"
        className="btn sm ghost anomaly-episodes-toggle"
        title="Группы алертов, склеенные движком (несколько fingerprint в одном эпизоде)"
        onClick={() => {
          setLoading(true);
          setOpen(true);
        }}
      >
        Связанные алерты
      </button>
    );
  }

  const linked = episodes.filter((ep) => (ep.alert_count ?? 0) > 1);

  return (
    <section className="card card-compact anomaly-episodes-panel">
      <div className="anomaly-episodes-head">
        <h3 className="card-title">Связанные алерты</h3>
        <button type="button" className="btn sm" onClick={() => setOpen(false)}>
          Скрыть
        </button>
      </div>
      {loading ? <p className="hint">Загрузка…</p> : null}
      {!loading && linked.length === 0 ? (
        <p className="hint">
          Нет связанных групп: склейка появляется, когда у эпизода больше одного fingerprint.
        </p>
      ) : null}
      {linked.map((ep) => {
        const lead = episodeLeadLabel(ep, episodePlace(ep, rows));
        return (
          <button
            key={ep.episode_id || ep.anchor_ip || lead.label}
            type="button"
            className="anomaly-episode-row"
            title={lead.title || undefined}
            onClick={() => onPick(ep)}
          >
            <strong>{lead.label}</strong>
            <span className={`sev-${ep.max_severity}`}>{severityLabel(ep.max_severity)}</span>
            <span>{formatAlertCountRu(ep.alert_count ?? 0)}</span>
            <span className="hint">
              {(ep.codes || []).map(anomalyCodeLabel).filter(Boolean).join(', ')}
            </span>
            <span className="hint">{relTime(ep.updated_at)}</span>
          </button>
        );
      })}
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
  if (confirmClose && !acked) {
    return (
      <div className="anomaly-row-actions is-armed">
        <span className="anomaly-confirm-note">{COPY.closeIrreversible}</span>
        <button
          type="button"
          className="btn sm anomaly-confirm-close"
          disabled={acking}
          onClick={onClose}
        >
          Подтвердить
        </button>
        <button type="button" className="btn sm ghost" onClick={onCancelConfirm}>
          Отмена
        </button>
      </div>
    );
  }

  return (
    <div className="anomaly-row-actions">
      {item.fingerprint ? (
        <Link
          to={anomalyMapHref(item)}
          className="btn sm"
          title={COPY.investigateHint}
          onClick={() => rememberMapAlert(item)}
        >
          Разбор
        </Link>
      ) : null}
      {!acked ? (
        <button
          type="button"
          className="btn sm ghost"
          disabled={acking}
          title={COPY.closeConfirmHint}
          onClick={onConfirmClose}
        >
          Закрыть
        </button>
      ) : null}
      {canPeers ? (
        <button
          type="button"
          className="btn sm ghost"
          aria-expanded={expanded}
          title={COPY.peersActionHint}
          onClick={onTogglePeers}
        >
          {expanded ? 'Скрыть связи' : 'Связи'}
        </button>
      ) : null}
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  activeKey,
  dir,
  className,
  onSort,
}: {
  label: string;
  sortKey: AnomalySortKey;
  activeKey: AnomalySortKey;
  dir: AnomalySortDir;
  className?: string;
  onSort: (key: AnomalySortKey) => void;
}) {
  const active = activeKey === sortKey;
  return (
    <th
      scope="col"
      className={className}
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
  const navigate = useNavigate();
  const [rows, setRows] = useState<AnomalyEvent[]>([]);
  const [summary, setSummary] = useState<AnomalySummary | null>(null);
  const [directory, setDirectory] = useState<UserDirectoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [severity, setSeverity] = useState('');
  const [code, setCode] = useState('');
  const [period, setPeriod] = useState(ANOMALY_PERIOD_DEFAULT);
  const [periodFrom, setPeriodFrom] = useState('');
  const [sinceIso, setSinceIso] = useState(() => anomalyPeriodSinceIso(ANOMALY_PERIOD_DEFAULT));
  const [includeAcked, setIncludeAcked] = useState(false);
  const [limit, setLimit] = useState('100');
  const [search, setSearch] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const periodSections = periodSelectSections();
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
  const loadGen = useRef(0);
  const [peerText, setPeerText] = useState<Map<string, string>>(() => new Map());

  const load = useCallback(async () => {
    const gen = ++loadGen.current;
    setLoading(true);
    try {
      const data = await fetchAnomalies({
        since: sinceIso,
        severity: severity || undefined,
        code: code || undefined,
        include_acked: includeAcked ? '1' : undefined,
        limit: Number(limit) || 100,
      });
      if (gen !== loadGen.current) return;
      setRows(data.items || []);
      setSummary(data.summary || null);
      setLoadError('');
      setLastUpdated(data.summary?.updated_at || new Date().toISOString());
      setSelected(new Set());
    } catch (e) {
      if (gen !== loadGen.current) return;
      const msg = e instanceof Error ? e.message : 'Не удалось загрузить аномалии';
      setLoadError(msg);
      toast(msg, 'error');
    } finally {
      if (gen === loadGen.current) setLoading(false);
    }
  }, [code, includeAcked, limit, sinceIso, severity, toast]);

  function selectPeriod(next: string) {
    setPeriod(next);
    if (next === 'custom') return;
    setSinceIso(anomalyPeriodSinceIso(next));
  }

  function applyCustomPeriod() {
    if (period !== 'custom') return;
    setSinceIso(anomalyPeriodSinceIso('custom', periodFrom));
  }

  useEffect(() => {
    document.title = 'ГеоАтлас: Аномалии';
  }, []);

  useLayoutEffect(() => {
    // Mark loading before paint so an empty day does not flash «нет по фильтрам» during the debounce.
    setLoading(true);
    const scheduled = ++loadGen.current;
    const t = window.setTimeout(() => {
      if (scheduled === loadGen.current) void load();
    }, 300);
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

  const filtersActive = anomalyFiltersActive({
    severity,
    code,
    search,
    mineOnly,
    includeAcked,
    limit,
  });

  function resetFilters() {
    setSeverity('');
    setCode('');
    setIncludeAcked(false);
    setLimit('100');
    setSearch('');
    setMineOnly(false);
  }

  const rememberPeers = useCallback((fingerprint: string, lines: MapLine[]) => {
    const text = peerLinesSearchText(lines);
    setPeerText((prev) => {
      if (prev.get(fingerprint) === text) return prev;
      const next = new Map(prev);
      next.set(fingerprint, text);
      return next;
    });
  }, []);

  const filtered = useMemo(
    () =>
      rows.filter((row) => {
        if (mineOnly && (row.assigned_to || '') !== (user?.username || '')) return false;
        const peers = row.fingerprint ? peerText.get(row.fingerprint) : '';
        return matchesAnomalySearch(row, search, peers);
      }),
    [mineOnly, peerText, rows, search, user?.username],
  );

  const sorted = useMemo(() => {
    const list = [...filtered];
    list.sort((a, b) => compareAnomalies(a, b, sortKey, sortDir));
    return list;
  }, [filtered, sortKey, sortDir]);

  useEffect(() => {
    setFocusIdx((i) => Math.min(i, Math.max(0, sorted.length - 1)));
  }, [sorted.length]);

  useEffect(() => {
    const row = tableRef.current?.querySelector<HTMLElement>(`tr[data-focus-idx="${focusIdx}"]`);
    row?.scrollIntoView({ block: 'nearest' });
  }, [focusIdx]);

  const openEpisode = useCallback(
    (ep: AnomalyEpisode) => {
      const fps = (ep.fingerprints || []).filter(Boolean);
      const wanted = new Set(fps);
      if (!wanted.size) return;
      const idx = sorted.findIndex((r) => r.fingerprint && wanted.has(r.fingerprint));
      if (idx >= 0) {
        setFocusIdx(idx);
        tableRef.current
          ?.querySelector<HTMLElement>(`tr[data-focus-idx="${idx}"]`)
          ?.scrollIntoView({ block: 'nearest' });
        return;
      }
      const hit = rows.find((r) => r.fingerprint && wanted.has(r.fingerprint));
      if (hit) {
        navigate(anomalyMapHref(hit));
        return;
      }
      const fp = fps[0];
      if (fp) navigate(`/?alert=${encodeURIComponent(fp)}`);
    },
    [navigate, rows, sorted],
  );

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
    async (item: AnomalyEvent, opts?: { silent?: boolean }): Promise<boolean> => {
      const fp = item.fingerprint;
      if (!fp || acking) return false;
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
        if (!opts?.silent) {
          toast(
            closer
              ? `Алерт закрыт (${personLabel(closer) || closer})`
              : 'Алерт закрыт',
            'success',
          );
        }
        return true;
      } catch (e) {
        if (!opts?.silent) {
          toast(e instanceof Error ? e.message : 'Не удалось закрыть алерт', 'error');
        }
        return false;
      } finally {
        setAcking(null);
      }
    },
    [acking, includeAcked, personLabel, toast, user?.username],
  );

  async function onAssign(
    item: AnomalyEvent,
    assignedTo: string,
    opts?: { skipConfirm?: boolean; silent?: boolean },
  ): Promise<boolean> {
    const fp = item.fingerprint;
    if (!fp || assigning) return false;
    const prev = (item.assigned_to || '').trim();
    if (prev === assignedTo) return true;
    if (!opts?.skipConfirm && prev && prev !== assignedTo) {
      const ok = window.confirm(
        assignedTo
          ? `Сменить ответственного с «${personLabel(prev) || prev}» на «${personLabel(assignedTo) || assignedTo}»?`
          : `Снять назначение с «${personLabel(prev) || prev}»?`,
      );
      if (!ok) return false;
    }
    setAssigning(fp);
    try {
      await assignAnomaly(fp, assignedTo);
      setRows((prevRows) =>
        prevRows.map((r) =>
          r.fingerprint === fp ? { ...r, assigned_to: assignedTo || undefined } : r,
        ),
      );
      if (!opts?.silent) {
        toast(
          assignedTo
            ? `Назначено на ${personLabel(assignedTo) || assignedTo}`
            : 'Назначение снято',
          'success',
        );
      }
      return true;
    } catch (e) {
      if (!opts?.silent) {
        toast(e instanceof Error ? e.message : 'Не удалось назначить исполнителя', 'error');
      }
      return false;
    } finally {
      setAssigning(null);
    }
  }

  const selectedRows = useMemo(
    () => sorted.filter((r) => r.fingerprint && selected.has(r.fingerprint)),
    [sorted, selected],
  );
  const openSelected = useMemo(
    () => selectedRows.filter((r) => !r.acknowledged),
    [selectedRows],
  );
  const skippedClosed = selectedRows.length - openSelected.length;

  async function bulkClose() {
    if (!openSelected.length) return;
    const skippedNote =
      skippedClosed > 0 ? ` Закрытые пропущены: ${fmtNumber(skippedClosed)}.` : '';
    const samples = openSelected
      .slice(0, 3)
      .map((item) => {
        const place =
          [item.dst_country, item.src_country, item.dst_ip, item.src_ip]
            .map((p) => (p || '').trim())
            .find(Boolean) || eventCodeLabel(item);
        return place;
      })
      .filter(Boolean);
    const sampleNote = samples.length
      ? ` Например: ${samples.join(', ')}${openSelected.length > samples.length ? '…' : ''}.`
      : '';
    const ok = window.confirm(
      `Закрыть ${formatAlertCountRu(openSelected.length)}?${sampleNote}${skippedNote} Действие необратимо.`,
    );
    if (!ok) return;
    let closed = 0;
    for (const item of openSelected) {
      if (await closeAlert(item, { silent: true })) closed += 1;
    }
    const failed = openSelected.length - closed;
    if (closed > 0 && failed === 0) toast(`Закрыто: ${formatAlertCountRu(closed)}`, 'success');
    else if (closed > 0) toast(`Закрыто: ${formatAlertCountRu(closed)}. Ошибок: ${failed}.`, 'error');
    else toast('Не удалось закрыть алерты', 'error');
  }

  async function bulkAssign(assignedTo: string) {
    if (!openSelected.length || !assignedTo) return;
    const ok = window.confirm(
      `Назначить ${formatAlertCountRu(openSelected.length)} на «${personLabel(assignedTo) || assignedTo}»?`,
    );
    if (!ok) return;
    let assigned = 0;
    for (const item of openSelected) {
      if (await onAssign(item, assignedTo, { skipConfirm: true, silent: true })) assigned += 1;
    }
    const failed = openSelected.length - assigned;
    const who = personLabel(assignedTo) || assignedTo;
    if (assigned > 0 && failed === 0) {
      toast(`Назначено на ${who}: ${formatAlertCountRu(assigned)}`, 'success');
    } else if (assigned > 0) {
      toast(`Назначено на ${who}: ${formatAlertCountRu(assigned)}. Ошибок: ${failed}.`, 'error');
    } else {
      toast('Не удалось назначить исполнителя', 'error');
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
        // Map-like: one layer per Esc (confirm → menus → peers → selection).
        e.preventDefault();
        if (confirmCloseFp) {
          setConfirmCloseFp(null);
          return;
        }
        const openMore = document.querySelector('details.anomaly-more[open]');
        if (openMore) {
          openMore.removeAttribute('open');
          return;
        }
        if (expandedFp) {
          setExpandedFp(null);
          return;
        }
        if (selected.size) {
          setSelected(new Set());
        }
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
  }, [closeAlert, confirmCloseFp, expandedFp, focusIdx, load, selected, sorted]);

  const moduleOff = summary?.module_loaded === false;
  const scanPaused = !moduleOff && summary?.enabled === false;
  const searchActive = Boolean(search.trim());
  const visibleCounts = countOpenAnomalies(filtered);
  const periodTotal = summary?.total ?? rows.length;
  const highCount = searchActive ? visibleCounts.high : summary?.high || 0;
  const warnCount = searchActive ? visibleCounts.warn : summary?.warn || 0;
  const infoChipCount = searchActive ? visibleCounts.info : infoCount;
  const openCount = searchActive ? visibleCounts.open : summary?.total || 0;
  const colCount = denseCols ? 8 : 11;
  const limitN = Number(limit) || 100;
  const shownOf =
    rows.length === limitN && (summary?.total || 0) > rows.length
      ? { n: rows.length, m: summary?.total || 0 }
      : null;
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
  if (mineOnly) {
    filterChips.push({
      key: 'mine',
      label: 'Мои',
      clear: () => setMineOnly(false),
    });
  }
  if (includeAcked) {
    filterChips.push({
      key: 'acked',
      label: 'С закрытыми',
      clear: () => setIncludeAcked(false),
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
            <EpisodesPanel
              sinceIso={sinceIso}
              includeAcked={includeAcked}
              severity={severity}
              code={code}
              rows={rows}
              onPick={openEpisode}
            />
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
              <strong className="sev-high">{fmtNumber(highCount)}</strong>
            </button>
            <button
              type="button"
              className={`anomaly-summary-chip${severity === 'warn' ? ' is-active' : ''}`}
              aria-pressed={severity === 'warn'}
              onClick={() => toggleSeverityFilter('warn')}
            >
              <span className="anomaly-summary-label">Внимание</span>
              <strong className="sev-warn">{fmtNumber(warnCount)}</strong>
            </button>
            <button
              type="button"
              className={`anomaly-summary-chip${severity === 'info' ? ' is-active' : ''}`}
              aria-pressed={severity === 'info'}
              onClick={() => toggleSeverityFilter('info')}
              title="Справочные сигналы без срочности"
            >
              <span className="anomaly-summary-label">Справка</span>
              <strong className="sev-info">{fmtNumber(infoChipCount)}</strong>
            </button>
            <button
              type="button"
              className={`anomaly-summary-chip${!severity ? ' is-clear' : ''}`}
              aria-pressed={false}
              title={severity ? 'Сбросить фильтр важности' : 'Все открытые'}
              onClick={() => setSeverity('')}
            >
              <span className="anomaly-summary-label">Открытые</span>
              <strong>{fmtNumber(openCount)}</strong>
            </button>
          </div>
        ) : null}

        <div className="toolbar anomaly-toolbar">
          <div className="anomaly-toolbar-search">
            <input
              ref={searchRef}
              type="search"
              className="anomaly-toolbar-control"
              placeholder="Среди показанных…"
              aria-label="Поиск среди показанных алертов"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {searchActive ? (
            <span className="hint anomaly-search-count" role="status">
              {anomalySearchCountLabel(periodTotal, filtered.length)}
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
            <div className="period-control anomaly-period-control">
              <div className="period-tabs" role="group" aria-label="Период">
                {periodSections.presets.map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    className={period === v ? 'active' : undefined}
                    aria-pressed={period === v}
                    onClick={() => selectPeriod(v)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <select
                className="period-more anomaly-toolbar-control"
                title="Другой период"
                aria-label="Другой период"
                value={isPeriodPreset(period) ? '' : period}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next) selectPeriod(next);
                }}
              >
                <option value="">{isPeriodPreset(period) ? 'Ещё…' : 'Сменить…'}</option>
                <optgroup label="Короткие">
                  {periodSections.moreShort.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Длинные">
                  {periodSections.moreLong.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </optgroup>
                <option value={periodSections.custom[0]}>{periodSections.custom[1]}</option>
              </select>
              {period === 'custom' ? (
                <div className="period-custom visible anomaly-period-custom">
                  <label htmlFor="anomalyPeriodFrom">От</label>
                  <input
                    type="datetime-local"
                    id="anomalyPeriodFrom"
                    className="anomaly-toolbar-control"
                    value={periodFrom}
                    onChange={(e) => setPeriodFrom(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn sm period-apply-btn"
                    onClick={applyCustomPeriod}
                    disabled={!periodFrom.trim()}
                  >
                    Применить
                  </button>
                </div>
              ) : null}
            </div>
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
            {user?.username ? (
              <button
                type="button"
                className={`btn sm anomaly-mine-toggle${mineOnly ? ' is-on' : ''}`}
                aria-pressed={mineOnly}
                onClick={() => setMineOnly((v) => !v)}
              >
                Мои
              </button>
            ) : null}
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

        {shownOf || lastUpdated ? (
          <div className="anomaly-meta-row">
            {shownOf ? (
              <span className="hint" role="status">
                Показаны {fmtNumber(shownOf.n)} из {fmtNumber(shownOf.m)}
              </span>
            ) : null}
            {lastUpdated ? (
              <span className="hint" role="status">
                Обновлено {relTime(lastUpdated) || fmtDate(lastUpdated)}
              </span>
            ) : null}
          </div>
        ) : null}

        {selectedRows.length > 0 ? (
          <div className="anomaly-bulk-bar" role="toolbar" aria-label="Массовые действия">
            <span>
              Открытых: {fmtNumber(openSelected.length)}
              {skippedClosed > 0 ? (
                <span className="hint"> · закрытые пропущены: {fmtNumber(skippedClosed)}</span>
              ) : null}
            </span>
            <button
              type="button"
              className="btn sm"
              disabled={!openSelected.length}
              onClick={() => void bulkClose()}
            >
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
                  <th scope="col" className="anomaly-col-sev">Важность</th>
                  <th scope="col" className="anomaly-col-detected">Обнаружено</th>
                  <th scope="col" className="anomaly-col-type">Тип</th>
                  <th scope="col" className="anomaly-col-desc">Описание</th>
                  <th scope="col" className="anomaly-col-assignee">Ответственный</th>
                  <th scope="col" className="anomaly-col-status">Статус</th>
                  <th scope="col" className="anomaly-col-actions">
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
            title={
              filtersActive
                ? 'Нет алертов по текущим фильтрам'
                : period === ANOMALY_PERIOD_DEFAULT
                  ? 'За 1 день алертов нет'
                  : 'Нет алертов за выбранный период'
            }
            description={
              filtersActive
                ? 'Сбросьте фильтры или расширьте период: возможно, события уже есть за другое окно.'
                : period === ANOMALY_PERIOD_DEFAULT
                  ? 'Попробуйте 7 дней или откройте карту — движок мог ещё не накопить сигналы за сутки.'
                  : 'Когда движок зафиксирует аномалию, она появится здесь.'
            }
            action={
              filtersActive ? (
                <button type="button" className="btn" onClick={resetFilters}>
                  Сбросить фильтры
                </button>
              ) : period === ANOMALY_PERIOD_DEFAULT ? (
                <button type="button" className="btn primary" onClick={() => selectPeriod('7d')}>
                  Показать за 7 дней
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
                  <th scope="col" className="anomaly-col-select">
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
                    className="anomaly-col-sev"
                    onSort={onSort}
                  />
                  <SortHeader
                    label="Обнаружено"
                    sortKey="detected_at"
                    activeKey={sortKey}
                    dir={sortDir}
                    className="anomaly-col-detected"
                    onSort={onSort}
                  />
                  <SortHeader
                    label="Тип"
                    sortKey="code"
                    activeKey={sortKey}
                    dir={sortDir}
                    className="anomaly-col-type"
                    onSort={onSort}
                  />
                  <th scope="col" className="anomaly-col-desc">Описание</th>
                  {!denseCols ? <th scope="col" className="anomaly-col-src">Источник</th> : null}
                  {!denseCols ? <th scope="col" className="anomaly-col-dst">Назначение</th> : null}
                  <th scope="col" className="anomaly-col-assignee">Ответственный</th>
                  {!denseCols ? (
                    <SortHeader
                      label="Событий"
                      sortKey="event_count"
                      activeKey={sortKey}
                      dir={sortDir}
                      className="anomaly-col-count"
                      onSort={onSort}
                    />
                  ) : null}
                  <th scope="col" className="anomaly-col-status">Статус</th>
                  <th scope="col" className="anomaly-col-actions">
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
                  const rowName = anomalyRowName(item);
                  const statusText = acked
                    ? item.ack_by
                      ? `Закрыт (${personLabel(item.ack_by) || item.ack_by})`
                      : 'Закрыт'
                    : 'Открыт';
                  const focused = idx === focusIdx;
                  return (
                    <Fragment key={fp}>
                      <tr
                        data-focus-idx={idx}
                        tabIndex={focused ? 0 : undefined}
                        aria-current={focused ? 'true' : undefined}
                        className={[
                          acked ? 'is-acked' : '',
                          expanded ? 'is-expanded' : '',
                          focused ? 'is-focused' : '',
                        ]
                          .filter(Boolean)
                          .join(' ') || undefined}
                        onClick={() => setFocusIdx(idx)}
                      >
                        <td className="anomaly-col-select" data-label="Выбор">
                          {item.fingerprint ? (
                            <input
                              type="checkbox"
                              aria-label={`Выбрать ${rowName}`}
                              checked={selected.has(item.fingerprint)}
                              onChange={() => toggleSelect(item.fingerprint!)}
                            />
                          ) : null}
                        </td>
                        <td className="anomaly-col-sev" data-label="Важность">
                          <span className={`anomaly-sev-badge sev-${item.severity || 'warn'}`}>
                            {severityLabel(item.severity)}
                          </span>
                        </td>
                        <td
                          className="anomaly-col-detected"
                          data-label="Обнаружено"
                          title={
                            item.detected_at
                              ? `${fmtDate(item.detected_at)} · ${relTime(item.detected_at)}`
                              : undefined
                          }
                        >
                          <div className="anomaly-detected-clock">
                            {anomalyDetectedClock(item.detected_at) || 'н/д'}
                          </div>
                          {item.detected_at ? (
                            <div className="hint anomaly-detected-rel">{relTime(item.detected_at)}</div>
                          ) : null}
                        </td>
                        <td
                          className="anomaly-col-type anomaly-type-cell"
                          data-label="Тип"
                          title={`${eventCodeLabel(item)}${item.code ? ` (${item.code})` : ''}`}
                        >
                          {eventCodeLabel(item)}
                        </td>
                        <td className="anomaly-col-desc anomaly-title-cell" data-label="Описание">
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
                              'anomaly-col-src',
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
                            className={['anomaly-col-dst', 'anomaly-endpoint-cell', item.dst_ip ? 'mono' : undefined]
                              .filter(Boolean)
                              .join(' ')}
                            data-label="Назначение"
                            title={dstLabel || undefined}
                          >
                            {dstLabel ? dstLabel : <span className="anomaly-empty-cell">н/д</span>}
                          </td>
                        ) : null}
                        <td className="anomaly-col-assignee" data-label="Ответственный">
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
                              aria-label={`Ответственный, ${rowName}`}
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
                          <td className="anomaly-col-count mono" data-label="Событий">
                            {fmtNumber(item.event_count || 0)}
                          </td>
                        ) : null}
                        <td className="anomaly-col-status" data-label="Статус">
                          <span
                            className={`anomaly-status-chip${acked ? ' is-closed' : ' is-open'}`}
                          >
                            {statusText}
                          </span>
                        </td>
                        <td className="anomaly-col-actions actions" data-label="Действия">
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
                            <AnomalyPeersPanel
                              item={item}
                              onLinesLoaded={(lines) => {
                                if (item.fingerprint) rememberPeers(item.fingerprint, lines);
                              }}
                            />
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
