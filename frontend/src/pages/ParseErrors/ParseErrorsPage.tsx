import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  deleteAllParseErrors,
  deleteParseErrors,
  listParseErrors,
  type ParseErrorRow,
} from '@/api/parseErrors';
import { listParsers } from '@/api/parsers';
import { fetchRetention } from '@/api/system';
import { SettingsLayout } from '@/components/SettingsLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { fmtDate, fmtNumber } from '@/lib/format';
import {
  formatParserList,
  invisibleRawNotes,
  parseErrorKind,
  parseErrorParsers,
  parseErrorReasonCounts,
  parseErrorReasonLabel,
  parseErrorTriageHint,
  parserDisplayName,
  shortParseErrorRaw,
  sortParseErrorRows,
  stripBom,
  type ParseErrorCluster,
  type ParseErrorKind,
} from './parseErrorDisplay';
import './parseErrors.css';

type DeleteMode =
  | { type: 'ids'; ids: string[]; scope: 'selected' | 'cluster'; label?: string }
  | { type: 'all'; filterActive?: boolean; visibleCount?: number };

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useDialogA11y<T extends HTMLElement>(open: boolean, onDismiss: () => void) {
  const ref = useRef<T | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!open) return;
    const root = ref.current;
    if (!root) return;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const nodes = () => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
    (nodes()[0] ?? root).focus();

    const previouslyInert: HTMLElement[] = [];
    for (const el of Array.from(document.body.children)) {
      if (!(el instanceof HTMLElement) || el.contains(root) || el === root) continue;
      if (el.hasAttribute('inert')) continue;
      el.setAttribute('inert', '');
      previouslyInert.push(el);
    }

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismissRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = nodes();
      if (list.length === 0) {
        e.preventDefault();
        root?.focus();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      for (const el of previouslyInert) el.removeAttribute('inert');
      prev?.focus();
    };
  }, [open]);

  return ref;
}

function ConfirmDeleteModal({
  mode,
  busy,
  sample,
  onClose,
  onConfirm,
}: {
  mode: DeleteMode;
  busy: boolean;
  sample?: { time?: string; preview?: string };
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y<HTMLDivElement>(true, onClose);
  const isAll = mode.type === 'all';
  const count = mode.type === 'ids' ? mode.ids.length : 0;
  const single = mode.type === 'ids' && mode.ids.length === 1 && mode.scope === 'selected';

  let title = 'Удалить выбранные?';
  let body = `Будет удалено записей: ${fmtNumber(count)}. Это нельзя отменить.`;
  if (isAll) {
    title =
      mode.type === 'all' && mode.filterActive
        ? 'Удалить всё в хранилище?'
        : 'Удалить все записи?';
    body =
      mode.type === 'all' && mode.filterActive
        ? `Сейчас на экране ${fmtNumber(mode.visibleCount ?? 0)} по фильтру, но будут удалены все нераспознанные строки в хранилище, не только найденные. Это нельзя отменить.`
        : 'Все нераспознанные строки в хранилище будут удалены. Это нельзя отменить.';
  } else if (mode.type === 'ids' && mode.scope === 'cluster') {
    title = `Удалить «${mode.label || 'кластер'}»?`;
    body = `Будет удалено записей этого типа: ${fmtNumber(count)}. Это нельзя отменить.`;
  } else if (single) {
    title = 'Удалить эту запись?';
    const bits = [
      sample?.time ? `Время: ${sample.time}` : '',
      sample?.preview ? `Строка: ${sample.preview}` : '',
    ].filter(Boolean);
    body = bits.length
      ? `${bits.join('. ')}. Это нельзя отменить.`
      : 'Запись будет удалена. Это нельзя отменить.';
  }

  return (
    <div
      className="modal-backdrop show"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId}>{title}</h3>
        <p className="hint" style={{ marginBottom: 16 }}>
          {body}
        </p>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="btn danger" disabled={busy} onClick={onConfirm}>
            {busy ? 'Удаление…' : isAll ? 'Удалить всё' : 'Удалить'}
          </button>
        </div>
      </div>
    </div>
  );
}

function RawCell({ raw }: { raw?: string }) {
  const [open, setOpen] = useState(false);
  const full = raw || '';
  const cleaned = stripBom(full);
  const preview = shortParseErrorRaw(full);
  const notes = invisibleRawNotes(full);
  if (!cleaned.trim() && !notes.length) return <span>н/д</span>;
  const needsToggle = cleaned.replace(/\s+/g, ' ').trim().length > 72 || notes.length > 0;

  return (
    <div className="pe-raw">
      {!open ? (
        <span className="pe-raw-preview" title={cleaned.trim() || undefined}>
          {notes.length ? <span className="pe-raw-flag">[{notes[0]}] </span> : null}
          {preview}
        </span>
      ) : (
        <>
          {notes.length ? (
            <p className="pe-raw-notes" role="note">
              {notes.join(' · ')}
            </p>
          ) : null}
          <pre className="pe-raw-full">{cleaned}</pre>
        </>
      )}
      {needsToggle ? (
        <button
          type="button"
          className="pe-raw-toggle"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Свернуть' : 'Показать полностью'}
        </button>
      ) : null}
    </div>
  );
}

function ReasonCell({
  reason,
  names,
}: {
  reason?: string;
  names: ReadonlyMap<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const label = parseErrorReasonLabel(reason, names);
  const full = (reason || '').trim();
  const parsers = parseErrorParsers(reason);
  const kind = parseErrorKind(reason);
  const hint = parseErrorTriageHint(kind, parsers, names);
  const showToggle = Boolean(full && (full !== label || hint));
  const parserId = parsers[0];
  const parserName = parserId ? parserDisplayName(parserId, names) : '';

  return (
    <div className="pe-reason">
      <span className="pe-reason-label" title={full || undefined}>
        {label}
      </span>
      {parserId ? (
        <>
          {' '}
          <Link
            className="pe-parser-link pe-quiet-link"
            to={`/parsers?parser=${encodeURIComponent(parserId)}`}
          >
            {parserName || 'Парсер'}
          </Link>
        </>
      ) : null}
      {showToggle ? (
        <>
          {' '}
          <button
            type="button"
            className="pe-raw-toggle"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Скрыть' : 'Подробнее'}
          </button>
          {open ? (
            <span className="pe-reason-full">
              {hint ? <span className="pe-reason-hint">{hint}</span> : null}
              {full && full !== label ? <span className="pe-reason-backend">{full}</span> : null}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export default function ParseErrorsPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [rows, setRows] = useState<ParseErrorRow[]>([]);
  const [limit, setLimit] = useState('100');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<DeleteMode | null>(null);
  const [retentionDays, setRetentionDays] = useState<number | null>(null);
  const [parserNames, setParserNames] = useState<Map<string, string>>(() => new Map());
  const [baselineClusters, setBaselineClusters] = useState<ParseErrorCluster[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listParseErrors({ limit, search });
      const next = sortParseErrorRows(data.errors || []);
      setRows(next);
      setSelected(new Set());
      setLoadError('');
      if (!search.trim()) {
        setBaselineClusters(parseErrorReasonCounts(next).slice(0, 4));
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Не удалось загрузить ошибки парсинга';
      setLoadError(msg);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [limit, search, toast]);

  useEffect(() => {
    document.title = 'ГеоАтлас: Ошибки парсинга';
  }, []);

  useEffect(() => {
    let cancelled = false;
    listParsers()
      .then((res) => {
        if (cancelled) return;
        const map = new Map<string, string>();
        for (const item of res.parsers || []) {
          if (item.id && item.name) map.set(item.id, item.name);
        }
        setParserNames(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchRetention()
      .then((res) => {
        if (cancelled) return;
        const days = res.retention?.parse_errors_days;
        if (typeof days === 'number' && days > 0) setRetentionDays(days);
      })
      .catch(() => {
        /* keep null → fallback copy */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 300);
    return () => window.clearTimeout(t);
  }, [load]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '/' ) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        void load();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [load]);

  const filterOn = Boolean(search.trim());
  const filteredClusters = useMemo(() => parseErrorReasonCounts(rows).slice(0, 4), [rows]);
  const clusters = useMemo(() => {
    const source =
      filterOn && baselineClusters.length > 0
        ? baselineClusters.map((base) => {
            const live = filteredClusters.find((c) => c.filter === base.filter);
            const active = search.trim() === base.filter;
            return {
              ...base,
              count: active && live ? live.count : base.count,
            };
          })
        : filteredClusters;
    return source.map((c) => ({
      ...c,
      label: parseErrorReasonLabel(c.sampleReason, parserNames),
    }));
  }, [filterOn, baselineClusters, filteredClusters, search, parserNames]);

  const showVendor = useMemo(() => rows.some((r) => Boolean(r.vendor?.trim())), [rows]);
  const tableCols = 5 + (showVendor ? 1 : 0);
  const listCapped = !loading && rows.length > 0 && rows.length >= Number(limit);
  const primaryCluster = clusters[0];

  async function deleteIds(ids: string[]) {
    if (!ids.length) return;
    await deleteParseErrors(ids);
    setRows((prev) => prev.filter((r) => !ids.includes(r.id)));
    setSelected(new Set());
    toast(`Удалено записей: ${fmtNumber(ids.length)}`, 'success');
  }

  async function confirmPendingDelete() {
    if (!pendingDelete || deleteBusy) return;
    setDeleteBusy(true);
    try {
      if (pendingDelete.type === 'all') {
        await deleteAllParseErrors();
        setRows([]);
        setSelected(new Set());
        setBaselineClusters([]);
        toast('Таблица очищена', 'success');
      } else {
        await deleteIds(pendingDelete.ids);
        if (!filterOn) {
          setBaselineClusters(
            parseErrorReasonCounts(
              rows.filter((r) => !pendingDelete.ids.includes(r.id)),
            ).slice(0, 4),
          );
        }
      }
      setPendingDelete(null);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Не удалось удалить', 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  function openInParserTest(raw: string) {
    const cleaned = stripBom(raw || '');
    try {
      localStorage.setItem('nm.parserTest.prefill', cleaned);
    } catch {
      /* ignore */
    }
    navigate('/parser-test');
  }

  function clearFilter() {
    setSearch('');
  }

  function toggleChip(filter: string) {
    setSearch((prev) => (prev.trim() === filter ? '' : filter));
  }

  function deleteCluster(label: string, filter: string) {
    const ids = rows
      .filter(
        (r) =>
          parseErrorReasonLabel(r.reason, parserNames) === label ||
          parseErrorFilterQueryMatch(r, filter),
      )
      .map((r) => r.id);
    if (!ids.length) return;
    setPendingDelete({ type: 'ids', ids, scope: 'cluster', label });
  }

  function requestDeleteAll() {
    setPendingDelete({
      type: 'all',
      filterActive: filterOn,
      visibleCount: rows.length,
    });
  }

  const allSelected = rows.length > 0 && selected.size === rows.length;
  const pendingSample =
    pendingDelete?.type === 'ids' && pendingDelete.ids.length === 1
      ? rows.find((r) => r.id === pendingDelete.ids[0])
      : undefined;

  const retentionLabel =
    retentionDays != null ? `${fmtNumber(retentionDays)} дн.` : '7 дней (по умолчанию)';

  return (
    <SettingsLayout title="Ошибки парсинга" plainTitle>
      <div className="page-content-inner">
        <p className="page-lead">
          Неразобранные строки syslog. Хранятся {retentionLabel} (
          <Link to="/system">Система</Link>).
        </p>

        <p className="parse-errors-summary" role="status">
          {rows.length ? (
            <>
              <span>{fmtNumber(rows.length)} на экране</span>
              {filterOn ? <span className="hint">, фильтр «{search.trim()}»</span> : null}
              {listCapped ? (
                <span className="hint">
                  {' '}
                  · показаны первые {fmtNumber(Number(limit))}; увеличьте «Показать», чтобы увидеть
                  старше
                </span>
              ) : null}
            </>
          ) : loading ? (
            <span className="hint">Загрузка…</span>
          ) : (
            <span className="hint">
              {filterOn ? `Нет совпадений по «${search.trim()}»` : 'Нет записей в выборке'}
            </span>
          )}
        </p>

        {clusters.length > 0 ? (
          <div className="parse-errors-clusters" aria-label="Частые причины">
            {clusters.map((c) => {
              const active = search.trim() === c.filter;
              const dimmed = filterOn && !active;
              const canDelete =
                (!filterOn || active) && (c.count > 1 || c.kind === 'unknown');
              return (
                <div
                  key={c.filter || c.label}
                  className={`parse-errors-chip-wrap${active ? ' is-active' : ''}${dimmed ? ' is-dimmed' : ''}`}
                >
                  <button
                    type="button"
                    className="parse-errors-chip"
                    aria-pressed={active}
                    onClick={() => toggleChip(c.filter)}
                  >
                    <strong>{fmtNumber(c.count)}</strong>
                    {c.label}
                  </button>
                  {canDelete ? (
                    <button
                      type="button"
                      className="parse-errors-chip-delete"
                      title={`Удалить кластер «${c.label}»`}
                      disabled={deleteBusy}
                      onClick={() => deleteCluster(c.label, c.filter)}
                    >
                      Удалить эти {fmtNumber(c.count)}
                    </button>
                  ) : !filterOn && c.kind === 'unparsed' && c.parsers[0] ? (
                    <Link
                      className="parse-errors-chip-link"
                      to={`/parsers?parser=${encodeURIComponent(c.parsers[0])}`}
                    >
                      Открыть {parserDisplayName(c.parsers[0], parserNames) || 'парсер'}
                    </Link>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {primaryCluster && !filterOn ? (
          <p className="parse-errors-triage hint">
            {parseErrorTriageHint(
              primaryCluster.kind as ParseErrorKind,
              primaryCluster.parsers,
              parserNames,
            )}{' '}
            {primaryCluster.kind === 'unknown' ? (
              <Link to="/parsers">Парсеры</Link>
            ) : primaryCluster.parsers[0] ? (
              <Link to={`/parsers?parser=${encodeURIComponent(primaryCluster.parsers[0])}`}>
                Парсеры · {formatParserList(primaryCluster.parsers.slice(0, 1), parserNames)}
              </Link>
            ) : (
              <Link to="/parsers">Парсеры</Link>
            )}
          </p>
        ) : null}

        <div className="parse-errors-toolbar">
          <div className="field parse-errors-search">
            <label htmlFor="parse-errors-search">Поиск</label>
            <input
              ref={searchRef}
              id="parse-errors-search"
              type="search"
              placeholder="По строке или причине…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="field parse-errors-limit">
            <label htmlFor="parse-errors-limit">Показать</label>
            <select
              id="parse-errors-limit"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            >
              {[50, 100, 200, 500].map((n) => (
                <option key={n} value={String(n)}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn" onClick={() => void load()} disabled={loading} title="R">
            {loading ? 'Обновление…' : 'Обновить'}
          </button>
          <div className="parse-errors-actions">
            <button
              type="button"
              className="btn"
              disabled={!selected.size || deleteBusy}
              onClick={() =>
                setPendingDelete({ type: 'ids', ids: [...selected], scope: 'selected' })
              }
            >
              Удалить выбранные{selected.size ? ` (${fmtNumber(selected.size)})` : ''}
            </button>
            <button
              type="button"
              className="btn danger"
              disabled={!rows.length || deleteBusy}
              title={
                filterOn
                  ? 'Удалит все записи в хранилище, не только найденные по фильтру'
                  : undefined
              }
              onClick={requestDeleteAll}
            >
              {filterOn ? 'Удалить всё в хранилище…' : 'Удалить все'}
            </button>
          </div>
        </div>

        <div
          className={`table-wrap card${loading && rows.length ? ' is-busy' : ''}`}
          aria-busy={loading || undefined}
        >
          <table className="parse-errors-table">
            <colgroup>
              <col className="pe-col-check" />
              <col className="pe-col-time" />
              {showVendor ? <col className="pe-col-vendor" /> : null}
              <col className="pe-col-reason" />
              <col className="pe-col-raw" />
              <col className="pe-col-actions" />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">
                  {rows.length ? (
                    <label className="pe-check">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        aria-label="Выбрать все"
                        onChange={(e) => {
                          setSelected(
                            e.target.checked ? new Set(rows.map((r) => r.id)) : new Set(),
                          );
                        }}
                      />
                    </label>
                  ) : (
                    <span className="visually-hidden">Выбор</span>
                  )}
                </th>
                <th scope="col">Время</th>
                {showVendor ? <th scope="col">Вендор</th> : null}
                <th scope="col">Причина</th>
                <th scope="col">Строка</th>
                <th scope="col">
                  <span className="visually-hidden">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(loading || loadError) && !rows.length ? (
                <TableLoadRows
                  cols={tableCols}
                  rows={5}
                  loading={loading}
                  error={loadError || undefined}
                  onRetry={() => void load()}
                />
              ) : !rows.length ? (
                <tr>
                  <td colSpan={tableCols} className="empty">
                    {filterOn ? (
                      <EmptyState
                        compact
                        title={`Нет совпадений по «${search.trim()}»`}
                        description="Измените поиск или сбросьте фильтр, чтобы снова увидеть все ошибки."
                        action={
                          <button type="button" className="btn primary" onClick={clearFilter}>
                            Сбросить фильтр
                          </button>
                        }
                      />
                    ) : (
                      <EmptyState
                        compact
                        title="Нет нераспознанных строк"
                        description="Ошибки появятся здесь, если syslog не удалось разобрать. Можно проверить пресеты в тесте парсеров или открыть Парсеры."
                        action={
                          <>
                            <Link className="btn" to="/parser-test">
                              Тест парсеров
                            </Link>{' '}
                            <Link className="btn" to="/parsers">
                              Парсеры
                            </Link>
                          </>
                        }
                      />
                    )}
                  </td>
                </tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <label className="pe-check">
                        <input
                          type="checkbox"
                          checked={selected.has(r.id)}
                          aria-label={`Выбрать запись ${fmtDate(r.timestamp)}`}
                          onChange={(e) => {
                            setSelected((prev) => {
                              const n = new Set(prev);
                              if (e.target.checked) n.add(r.id);
                              else n.delete(r.id);
                              return n;
                            });
                          }}
                        />
                      </label>
                    </td>
                    <td className="pe-time">{fmtDate(r.timestamp)}</td>
                    {showVendor ? <td>{r.vendor || 'н/д'}</td> : null}
                    <td className="pe-reason-cell">
                      <ReasonCell reason={r.reason} names={parserNames} />
                    </td>
                    <td className="pe-raw-cell">
                      <RawCell raw={r.raw} />
                    </td>
                    <td className="actions">
                      <div className="parse-errors-row-actions">
                        <button
                          type="button"
                          className="btn sm primary"
                          title="Открыть строку в тесте парсеров"
                          onClick={() => openInParserTest(r.raw || '')}
                        >
                          В тест
                        </button>
                        <button
                          type="button"
                          className="btn sm ghost pe-row-delete"
                          aria-label="Удалить запись"
                          title="Удалить запись"
                          disabled={deleteBusy}
                          onClick={() =>
                            setPendingDelete({ type: 'ids', ids: [r.id], scope: 'selected' })
                          }
                        >
                          Удалить
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {pendingDelete ? (
        <ConfirmDeleteModal
          mode={pendingDelete}
          busy={deleteBusy}
          sample={
            pendingSample
              ? {
                  time: fmtDate(pendingSample.timestamp),
                  preview: shortParseErrorRaw(pendingSample.raw, 64),
                }
              : undefined
          }
          onClose={() => {
            if (!deleteBusy) setPendingDelete(null);
          }}
          onConfirm={() => void confirmPendingDelete()}
        />
      ) : null}
    </SettingsLayout>
  );
}

function parseErrorFilterQueryMatch(row: ParseErrorRow, filter: string): boolean {
  const hay = `${row.reason || ''} ${row.raw || ''}`.toLowerCase();
  return hay.includes(filter.toLowerCase());
}
