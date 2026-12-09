import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetchRaw, isAbortError } from '@/api/client';
import {
  createReputationFeed,
  deleteReputationList,
  getReputationSettings,
  listReputationCatalog,
  listReputationFeeds,
  listReputationLists,
  putReputationSettings,
  refreshReputation,
  type ReputationFeed as Feed,
  type ReputationList as RepList,
} from '@/api/reputation';
import { useAuth } from '@/auth/AuthContext';
import { AdminLayout } from '@/components/AdminLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { fmtDate, fmtNumber } from '@/lib/format';
import {
  REPUTATION_CATEGORY_OPTIONS,
  REPUTATION_FEED_NAME_PATTERN,
  REPUTATION_FEED_NAME_RE,
  REPUTATION_FORMAT_OPTIONS,
  reputationCategoryLabel,
  reputationErrorRu,
  reputationFormatLabel,
  reputationSourceLabel,
  shortReputationUrl,
} from './reputationDisplay';
import './reputation.css';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type ActiveRow = {
  name: string;
  category: string;
  format: string;
  url: string;
  count: number;
  source: string;
  updated_at?: string;
  last_error: string;
};

type AddMode = 'url' | 'file';

function useDialogA11y<T extends HTMLElement>(
  open: boolean,
  onDismiss: () => void,
  initialFocusSelector?: string,
) {
  const ref = useRef<T | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!open) return;
    const root = ref.current;
    if (!root) return;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const nodes = () => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
    const preferred = initialFocusSelector
      ? root.querySelector<HTMLElement>(initialFocusSelector)
      : null;
    (preferred ?? nodes()[0] ?? root).focus();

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
  }, [open, initialFocusSelector]);

  return ref;
}

function SourceCell({ url, source }: { url: string; source: string }) {
  if (!url) {
    const label = reputationSourceLabel(source);
    return <span title={source || undefined}>{label === 'н/д' ? 'Файл' : label}</span>;
  }
  const short = shortReputationUrl(url);
  const safe = /^https?:\/\//i.test(url);
  if (safe) {
    return (
      <a href={url} target="_blank" rel="noreferrer" title={url}>
        {short}
      </a>
    );
  }
  return <span title={url}>{short}</span>;
}

function DeleteListModal({
  name,
  rangeCount,
  busy,
  onClose,
  onConfirm,
}: {
  name: string;
  rangeCount: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y<HTMLDivElement>(true, onClose);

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
        <h3 id={titleId}>Удалить список?</h3>
        <p className="hint" style={{ marginBottom: 16 }}>
          «{name}» будет снят
          {rangeCount > 0 ? ` (${fmtNumber(rangeCount)} диапазонов)` : ''}. URL-фид с тем же именем
          тоже удалится. Карта и аномалии перестанут использовать этот список. Это нельзя отменить.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="btn danger" disabled={busy} onClick={onConfirm}>
            {busy ? 'Удаление…' : 'Удалить'}
          </button>
        </div>
      </div>
    </div>
  );
}

function AddFeedModal({
  mode,
  busy,
  uploadName,
  name,
  url,
  category,
  format,
  nameError,
  fileInputRef,
  onClose,
  onMode,
  onChangeName,
  onChangeUrl,
  onChangeCategory,
  onChangeFormat,
  onSubmit,
  onPickFile,
}: {
  mode: AddMode;
  busy: boolean;
  uploadName: string;
  name: string;
  url: string;
  category: string;
  format: string;
  nameError: string;
  fileInputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onMode: (m: AddMode) => void;
  onChangeName: (v: string) => void;
  onChangeUrl: (v: string) => void;
  onChangeCategory: (v: string) => void;
  onChangeFormat: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
  onPickFile: (file: File) => void;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y<HTMLDivElement>(
    true,
    () => {
      if (!busy) onClose();
    },
    mode === 'url' ? '#rep-feed-name' : undefined,
  );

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
        className="modal reputation-add-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId}>{mode === 'url' ? 'Фид по URL' : 'Файл со списками'}</h3>
        <div className="reputation-add-modes" role="tablist" aria-label="Способ добавления">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'url'}
            className={`btn${mode === 'url' ? ' is-active' : ''}`}
            disabled={busy}
            onClick={() => onMode('url')}
          >
            Фид по URL
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'file'}
            className={`btn${mode === 'file' ? ' is-active' : ''}`}
            disabled={busy}
            onClick={() => onMode('file')}
          >
            Файл со списками
          </button>
        </div>

        {mode === 'url' ? (
          <>
            <p className="hint reputation-add-lead">
              Адрес опрашивается по расписанию. После добавления списки скачаются сразу.
            </p>
            <form className="reputation-add-form" onSubmit={onSubmit} noValidate>
              <div className="field">
                <label htmlFor="rep-feed-name">Имя</label>
                <input
                  id="rep-feed-name"
                  required
                  value={name}
                  onChange={(e) => onChangeName(e.target.value)}
                  placeholder="my_blocklist"
                  autoComplete="off"
                  pattern={REPUTATION_FEED_NAME_PATTERN}
                  maxLength={64}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby="rep-feed-name-hint"
                />
                <p id="rep-feed-name-hint" className={nameError ? 'field-error' : 'field-hint'}>
                  {nameError || 'Латиница, цифры, _ и -, до 64 символов'}
                </p>
              </div>
              <div className="field">
                <label htmlFor="rep-feed-url">URL</label>
                <input
                  id="rep-feed-url"
                  required
                  type="url"
                  value={url}
                  onChange={(e) => onChangeUrl(e.target.value)}
                  placeholder="https://…"
                  autoComplete="off"
                />
              </div>
              <div className="reputation-add-row">
                <div className="field">
                  <label htmlFor="rep-feed-cat">Категория</label>
                  <select
                    id="rep-feed-cat"
                    value={category}
                    onChange={(e) => onChangeCategory(e.target.value)}
                  >
                    {REPUTATION_CATEGORY_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="rep-feed-fmt">Формат</label>
                  <select
                    id="rep-feed-fmt"
                    value={format}
                    onChange={(e) => onChangeFormat(e.target.value)}
                  >
                    {REPUTATION_FORMAT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" disabled={busy} onClick={onClose}>
                  Отмена
                </button>
                <button type="submit" className="btn primary" disabled={busy}>
                  {busy ? 'Добавление…' : 'Добавить'}
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="reputation-upload">
            <p className="hint reputation-add-lead">
              CSV с колонками <code>Network</code>, <code>List</code>, <code>Category</code>. Имена
              списков берутся из файла; URL не нужен. Пример строки:{' '}
              <code>203.0.113.0/24,my_list,attacks</code>
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv,text/plain"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onPickFile(file);
              }}
            />
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              {busy ? 'Загрузка…' : 'Выбрать CSV…'}
            </button>
            {uploadName ? <span className="reputation-upload-name">{uploadName}</span> : null}
            <div className="modal-actions">
              <button type="button" className="btn" disabled={busy} onClick={onClose}>
                Отмена
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function isOlderThan(iso: string | null | undefined, intervalHours: number, now: number): boolean {
  if (!iso || !intervalHours) return false;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return false;
  const graceMs = Math.max(intervalHours, 1) * 3600_000 * 1.25;
  return now - t > graceMs;
}

function scheduleStale(
  lastCheckAt: string | null,
  newestContentAt: string | null,
  intervalHours: number,
  now = Date.now(),
): boolean {
  if (isOlderThan(lastCheckAt, intervalHours, now)) return true;
  // До первого RecordRun: если содержимое старше интервала — тоже Внимание.
  if (!lastCheckAt && isOlderThan(newestContentAt, intervalHours, now)) return true;
  return false;
}

export default function ReputationPage() {
  const { toast } = useToast();
  const { reputationEnabled } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const refreshAbortRef = useRef<AbortController | null>(null);
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [lists, setLists] = useState<RepList[]>([]);
  const [catalog, setCatalog] = useState<Feed[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('attacks');
  const [format, setFormat] = useState('netset');
  const [nameError, setNameError] = useState('');
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [uploadName, setUploadName] = useState('');
  const [lastRefreshAt, setLastRefreshAt] = useState<string | null>(null);
  const [lastCheckAt, setLastCheckAt] = useState<string | null>(null);
  const [lastContentAt, setLastContentAt] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addMode, setAddMode] = useState<AddMode>('url');
  const [addBusy, setAddBusy] = useState(false);
  const [catalogAdding, setCatalogAdding] = useState<string | null>(null);
  const [fetchIntervalHours, setFetchIntervalHours] = useState(6);
  const [savedIntervalHours, setSavedIntervalHours] = useState(6);
  const [intervalBusy, setIntervalBusy] = useState(false);
  const [intervalError, setIntervalError] = useState('');

  function resetAddForm() {
    setName('');
    setUrl('');
    setCategory('attacks');
    setFormat('netset');
    setNameError('');
  }

  function closeAddModal() {
    if (addBusy || uploadName) return;
    setAddOpen(false);
    resetAddForm();
    setAddMode('url');
  }

  const activeNames = useMemo(
    () => new Set(feeds.map((f) => f.name).filter(Boolean)),
    [feeds],
  );

  const catalogAvailable = useMemo(
    () => catalog.filter((f) => f?.name && !activeNames.has(f.name)),
    [catalog, activeNames],
  );

  const activeRows = useMemo((): ActiveRow[] => {
    const byFeed: Record<string, Feed> = {};
    const byList: Record<string, RepList> = {};
    feeds.forEach((f) => {
      if (f?.name) byFeed[f.name] = f;
    });
    lists.forEach((l) => {
      if (l?.name) byList[l.name] = l;
    });
    return Object.keys({ ...byFeed, ...byList })
      .sort()
      .map((n) => {
        const f = byFeed[n];
        const l = byList[n];
        return {
          name: n,
          category: f?.category || l?.category || '',
          format: f ? f.format || 'netset' : '',
          url: f?.url || '',
          count: l?.count || 0,
          source: l?.source || (f ? 'url' : ''),
          updated_at: l?.updated_at,
          last_error: l?.last_error || '',
        };
      });
  }, [feeds, lists]);

  const totalRanges = useMemo(
    () => lists.reduce((s, x) => s + (x.count || 0), 0),
    [lists],
  );

  const errorCount = useMemo(
    () => activeRows.filter((r) => r.last_error).length,
    [activeRows],
  );

  const showFormatCol = useMemo(
    () => activeRows.some((r) => r.format && r.format !== 'netset'),
    [activeRows],
  );

  const showErrorCol = errorCount > 0;
  const newestContentAt = useMemo(() => {
    let best: string | null = lastContentAt;
    let bestT = best ? Date.parse(best) : NaN;
    for (const r of activeRows) {
      if (!r.updated_at) continue;
      const t = Date.parse(r.updated_at);
      if (!Number.isFinite(t)) continue;
      if (!Number.isFinite(bestT) || t > bestT) {
        best = r.updated_at;
        bestT = t;
      }
    }
    return best;
  }, [activeRows, lastContentAt]);
  const stale = scheduleStale(lastCheckAt, newestContentAt, savedIntervalHours);
  const pendingDeleteRow = pendingDelete
    ? activeRows.find((r) => r.name === pendingDelete)
    : undefined;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [f, l, c, s] = await Promise.all([
        listReputationFeeds(),
        listReputationLists(),
        listReputationCatalog(),
        getReputationSettings(),
      ]);
      setFeeds(f.feeds || []);
      setLists(l.lists || []);
      setCatalog(c.feeds || []);
      const hours = s.settings?.fetch_interval_hours ?? 6;
      setFetchIntervalHours(hours);
      setSavedIntervalHours(hours);
      setLastCheckAt(s.settings?.last_check_at || null);
      setLastContentAt(s.settings?.last_content_at || null);
      setLoadError('');
    } catch (e) {
      const msg = reputationErrorRu(e instanceof Error ? e.message : '');
      setLoadError(msg);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  async function saveInterval() {
    if (intervalBusy) return;
    const hours = Math.round(Number(fetchIntervalHours));
    if (!Number.isFinite(hours) || hours < 1 || hours > 168) {
      setIntervalError('Интервал: от 1 до 168 часов');
      return;
    }
    setIntervalError('');
    setIntervalBusy(true);
    try {
      const data = await putReputationSettings({ fetch_interval_hours: hours });
      const saved = data.settings?.fetch_interval_hours ?? hours;
      setFetchIntervalHours(saved);
      setSavedIntervalHours(saved);
      setLastCheckAt(data.settings?.last_check_at || lastCheckAt);
      setLastContentAt(data.settings?.last_content_at || lastContentAt);
      toast(`Интервал обновления: каждые ${saved} ч`, 'success');
    } catch (err) {
      const msg = reputationErrorRu(err instanceof Error ? err.message : '');
      setIntervalError(msg);
      toast(msg, 'error');
    } finally {
      setIntervalBusy(false);
    }
  }

  useEffect(() => {
    document.title = 'ГеоАтлас: Репутация IP';
    if (!reputationEnabled) {
      navigate('/', { replace: true });
      return;
    }
    void load();
  }, [load, reputationEnabled, navigate]);

  useEffect(() => {
    return () => {
      refreshAbortRef.current?.abort();
    };
  }, []);

  async function addFeedBody(body: {
    name: string;
    url: string;
    category: string;
    format: string;
  }) {
    await createReputationFeed(body);
  }

  async function refreshFeeds(opts?: { quiet?: boolean }) {
    if (refreshBusy) return;
    refreshAbortRef.current?.abort();
    const ac = new AbortController();
    refreshAbortRef.current = ac;
    setRefreshBusy(true);
    if (!opts?.quiet) {
      toast('Скачивание фидов… это может занять несколько минут', 'info');
    }
    try {
      const data = await refreshReputation(true, { signal: ac.signal });
      const updated = Array.isArray(data.updated) ? data.updated : [];
      const skipped = Array.isArray(data.skipped) ? data.skipped : [];
      const failNames = Array.isArray(data.failed) ? data.failed : [];
      const errMap = data.errors && typeof data.errors === 'object' ? data.errors : {};
      const counts = data.counts && typeof data.counts === 'object' ? data.counts : {};

      const lines: string[] = [];
      if (updated.length) {
        let total = 0;
        const perFeed = updated.map((n) => {
          if (String(n).startsWith('removed:')) {
            return `${String(n).slice('removed:'.length)} (удалён устаревший)`;
          }
          const c = Number(counts[n]) || 0;
          total += c;
          return `${n}: ${fmtNumber(c)}`;
        });
        lines.push(`Обновлено ${updated.length} (диапазонов: ${fmtNumber(total)})`);
        lines.push(perFeed.join('\n'));
      } else {
        lines.push('Обновлено: 0');
      }
      if (skipped.length) {
        lines.push(`Без изменений: ${skipped.length} (${skipped.join(', ')})`);
      }
      if (failNames.length) {
        lines.push(`Ошибок: ${failNames.length}`);
        lines.push(
          failNames
            .map((n) => `${n}: ${errMap[n] ? reputationErrorRu(String(errMap[n])) : 'ошибка'}`)
            .join('\n'),
        );
      }
      setLastRefreshAt(new Date().toISOString());
      await load();
      toast(lines.join('\n'), failNames.length ? 'error' : 'success');
    } catch (e) {
      if (isAbortError(e)) {
        toast('Скачивание отменено', 'info');
        return;
      }
      toast(reputationErrorRu(e instanceof Error ? e.message : ''), 'error');
    } finally {
      if (refreshAbortRef.current === ac) refreshAbortRef.current = null;
      setRefreshBusy(false);
    }
  }

  function cancelRefresh() {
    refreshAbortRef.current?.abort();
  }

  async function onAddFeed(e: FormEvent) {
    e.preventDefault();
    if (addBusy) return;
    const feedName = name.trim();
    if (!REPUTATION_FEED_NAME_RE.test(feedName)) {
      setNameError('Латиница, цифры, _ и -, до 64 символов, начинается с буквы или цифры');
      return;
    }
    setNameError('');
    setAddBusy(true);
    try {
      await addFeedBody({
        name: feedName,
        url: url.trim(),
        category: category.trim() || 'unknown',
        format: format || 'netset',
      });
      setAddOpen(false);
      resetAddForm();
      await load();
      toast(`Фид «${feedName}» добавлен — скачиваем диапазоны…`, 'success');
      void refreshFeeds({ quiet: true });
    } catch (err) {
      toast(reputationErrorRu(err instanceof Error ? err.message : ''), 'error');
    } finally {
      setAddBusy(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteReputationList(pendingDelete);
      toast(`Удалено: ${pendingDelete}`, 'success');
      setPendingDelete(null);
      void load();
    } catch (e) {
      toast(reputationErrorRu(e instanceof Error ? e.message : ''), 'error');
    } finally {
      setDeleteBusy(false);
    }
  }

  async function onUploadFile(file: File) {
    setUploadName(file.name);
    setAddBusy(true);
    try {
      const res = await apiFetchRaw('/upload-reputation', {
        method: 'POST',
        headers: { 'Content-Type': 'text/csv' },
        body: await file.text(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        ranges?: number;
      };
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      toast(`Загружено диапазонов: ${fmtNumber(data.ranges || 0)}`, 'success');
      setAddOpen(false);
      resetAddForm();
      setAddMode('url');
      void load();
    } catch (err) {
      toast(reputationErrorRu(err instanceof Error ? err.message : ''), 'error');
    } finally {
      setUploadName('');
      setAddBusy(false);
    }
  }

  async function addFromCatalog(c: Feed) {
    if (catalogAdding) return;
    setCatalogAdding(c.name);
    try {
      await addFeedBody({
        name: c.name,
        url: c.url || '',
        category: c.category || 'unknown',
        format: c.format || 'netset',
      });
      await load();
      toast(`«${c.name}» из каталога — скачиваем диапазоны…`, 'success');
      void refreshFeeds({ quiet: true });
    } catch (err) {
      toast(reputationErrorRu(err instanceof Error ? err.message : ''), 'error');
    } finally {
      setCatalogAdding(null);
    }
  }

  const activeColSpan = 5 + (showFormatCol ? 1 : 0) + (showErrorCol ? 1 : 0);
  const emptyLists = !loading && !loadError && !activeRows.length;

  return (
    <AdminLayout title="Репутация IP">
      <div className="page-content-inner">
        <h1>Репутация IP</h1>
        <div className="reputation-lead-row">
          <p className="page-lead">
            Подключите списки вредоносных IP: они обновляются по расписанию и участвуют в проверке
            репутации на карте и в аномалиях.
          </p>
          <Link className="reputation-map-link" to="/">
            Показать на карте
          </Link>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              resetAddForm();
              setAddMode('url');
              setAddOpen(true);
            }}
          >
            Добавить фид
          </button>
          {refreshBusy ? (
            <button type="button" className="btn" onClick={cancelRefresh}>
              Отменить скачивание
            </button>
          ) : null}
          <button
            type="button"
            className={emptyLists ? 'btn' : 'btn primary'}
            disabled={refreshBusy}
            onClick={() => void refreshFeeds()}
          >
            {refreshBusy ? 'Скачивание…' : 'Скачать фиды сейчас'}
          </button>
        </div>

        <div className={`reputation-interval card${stale ? ' is-stale' : ''}`}>
          <div className="field reputation-interval-field">
            <label htmlFor="rep-fetch-interval">Интервал обновления фидов (часы)</label>
            <input
              id="rep-fetch-interval"
              type="number"
              min={1}
              max={168}
              value={fetchIntervalHours}
              disabled={loading || intervalBusy}
              aria-invalid={intervalError ? true : undefined}
              aria-describedby="rep-fetch-interval-hint"
              onChange={(e) => {
                setFetchIntervalHours(Number(e.target.value));
                setIntervalError('');
              }}
            />
          </div>
          <button
            type="button"
            className="btn"
            disabled={loading || intervalBusy || fetchIntervalHours === savedIntervalHours}
            onClick={() => void saveInterval()}
          >
            {intervalBusy ? 'Сохранение…' : 'Сохранить'}
          </button>
          <p id="rep-fetch-interval-hint" className="hint reputation-interval-hint">
            {intervalError ||
              'По умолчанию 6 часов. Диапазон 1…168. Применяется сразу, без рестарта.'}
          </p>
          {stale ? (
            <p className="reputation-interval-status warn" role="status">
              Внимание: последний опрос{' '}
              {lastCheckAt ? fmtDate(lastCheckAt) : 'не зафиксирован'}, при интервале{' '}
              {savedIntervalHours} ч расписание выглядит просроченным.
            </p>
          ) : lastCheckAt ? (
            <p className="reputation-interval-status hint" role="status">
              Последний опрос: {fmtDate(lastCheckAt)}
              {lastContentAt ? ` · содержимое менялось ${fmtDate(lastContentAt)}` : ''}
            </p>
          ) : (
            <p className="reputation-interval-status hint" role="status">
              Опросов ещё не было — нажмите «Скачать фиды сейчас» или дождитесь расписания.
            </p>
          )}
        </div>

        <p className="reputation-summary" role="status">
          {activeRows.length ? (
            <>
              <span>
                {fmtNumber(activeRows.length)}{' '}
                {activeRows.length === 1 ? 'список' : activeRows.length < 5 ? 'списка' : 'списков'}
              </span>
              <span>{fmtNumber(totalRanges)} диапазонов</span>
              {errorCount ? (
                <span className="hint" style={{ color: 'var(--red)' }}>
                  с ошибкой: {errorCount}
                </span>
              ) : null}
              {lastRefreshAt ? (
                <span className="hint">ручное скачивание {fmtDate(lastRefreshAt)}</span>
              ) : null}
            </>
          ) : (
            <span className="hint">
              Списки ещё не загружены: добавьте фид, выберите пресет из каталога или загрузите CSV.
            </span>
          )}
        </p>

        <details className="hint-more">
          <summary>Как это устроено</summary>
          <p>
            После добавления URL-фида диапазоны появляются после опроса (сразу или по интервалу
            выше). Колонка «Содержимое» — когда список реально переписали; 304 без изменений её не
            двигает.
          </p>
          <p>
            Интервал задаёт, как часто сервер проверяет фиды. «Последний опрос» показывает, жив ли
            scheduler, даже если содержимое не менялось.
          </p>
          <p>
            Файл со списками — CSV с колонками Network, List, Category. Форматы URL-фида:{' '}
            {REPUTATION_FORMAT_OPTIONS.map((o) => o.label).join('; ')}.
          </p>
        </details>

        <div className="card reputation-card">
          <h2>Активные списки</h2>
          <div className="table-wrap">
            <table className="reputation-table">
              <thead>
                <tr>
                  <th scope="col">Имя</th>
                  <th scope="col">Категория</th>
                  {showFormatCol ? <th scope="col">Формат</th> : null}
                  <th scope="col">Адрес</th>
                  <th scope="col" className="num">
                    Диапазонов
                  </th>
                  <th scope="col">Содержимое</th>
                  {showErrorCol ? <th scope="col">Ошибка</th> : null}
                  <th scope="col">
                    <span className="visually-hidden">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading || loadError ? (
                  <TableLoadRows
                    cols={activeColSpan}
                    rows={4}
                    loading={loading}
                    error={loadError || undefined}
                    onRetry={() => void load()}
                  />
                ) : !activeRows.length ? (
                  <tr>
                    <td colSpan={activeColSpan} className="empty">
                      <EmptyState
                        compact
                        title="Нет активных списков"
                        description="Добавьте URL-фид, выберите пресет из каталога или загрузите CSV."
                        action={
                          <button
                            type="button"
                            className={emptyLists ? 'btn primary' : 'btn'}
                            onClick={() => {
                              resetAddForm();
                              setAddMode('url');
                              setAddOpen(true);
                            }}
                          >
                            Добавить фид
                          </button>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  activeRows.map((r) => (
                    <tr key={r.name} className={r.last_error ? 'has-error' : undefined}>
                      <td className="rep-name">{r.name}</td>
                      <td>{reputationCategoryLabel(r.category)}</td>
                      {showFormatCol ? <td>{reputationFormatLabel(r.format)}</td> : null}
                      <td className="rep-url">
                        <SourceCell url={r.url} source={r.source} />
                      </td>
                      <td className="num">{fmtNumber(r.count)}</td>
                      <td>{fmtDate(r.updated_at)}</td>
                      {showErrorCol ? (
                        <td className="rep-error" title={r.last_error || undefined}>
                          {r.last_error ? reputationErrorRu(r.last_error) : ''}
                        </td>
                      ) : null}
                      <td className="actions">
                        {r.count === 0 && r.url ? (
                          <button
                            type="button"
                            className="btn sm"
                            disabled={refreshBusy}
                            onClick={() => void refreshFeeds()}
                          >
                            Скачать
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn sm danger ghost"
                          onClick={() => setPendingDelete(r.name)}
                        >
                          Удалить
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card reputation-card">
          <h2>Каталог</h2>
          <p className="hint">Пресеты, которых ещё нет среди активных списков.</p>
          <div className="table-wrap">
            <table className="reputation-table">
              <thead>
                <tr>
                  <th scope="col">Имя</th>
                  <th scope="col">Категория</th>
                  <th scope="col">Формат</th>
                  <th scope="col">Адрес</th>
                  <th scope="col">
                    <span className="visually-hidden">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading || loadError ? (
                  <TableLoadRows
                    cols={5}
                    rows={4}
                    loading={loading}
                    error={loadError || undefined}
                    onRetry={() => void load()}
                  />
                ) : !catalog.length ? (
                  <tr>
                    <td colSpan={5} className="empty">
                      <EmptyState
                        compact
                        title="Каталог пуст"
                        description="Пресеты фидов недоступны на этом сервере."
                      />
                    </td>
                  </tr>
                ) : !catalogAvailable.length ? (
                  <tr>
                    <td colSpan={5} className="empty">
                      <EmptyState
                        compact
                        title="Все пресеты уже подключены"
                        description="Активные фиды покрывают весь каталог: остаётся скачать списки или добавить свой URL."
                      />
                    </td>
                  </tr>
                ) : (
                  catalogAvailable.map((c) => (
                    <tr key={c.name}>
                      <td className="rep-name">{c.name}</td>
                      <td>{reputationCategoryLabel(c.category)}</td>
                      <td>{reputationFormatLabel(c.format || 'netset')}</td>
                      <td className="rep-url">
                        <SourceCell url={c.url || ''} source="url" />
                      </td>
                      <td className="actions">
                        <button
                          type="button"
                          className="btn sm"
                          disabled={catalogAdding === c.name || refreshBusy}
                          onClick={() => void addFromCatalog(c)}
                        >
                          {catalogAdding === c.name ? 'Добавление…' : 'Добавить'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {addOpen ? (
        <AddFeedModal
          mode={addMode}
          busy={addBusy || Boolean(uploadName)}
          uploadName={uploadName}
          name={name}
          url={url}
          category={category}
          format={format}
          nameError={nameError}
          fileInputRef={fileInputRef}
          onClose={closeAddModal}
          onMode={setAddMode}
          onChangeName={(v) => {
            setName(v);
            setNameError('');
          }}
          onChangeUrl={setUrl}
          onChangeCategory={setCategory}
          onChangeFormat={setFormat}
          onSubmit={(e) => void onAddFeed(e)}
          onPickFile={(file) => void onUploadFile(file)}
        />
      ) : null}

      {pendingDelete ? (
        <DeleteListModal
          name={pendingDelete}
          rangeCount={pendingDeleteRow?.count || 0}
          busy={deleteBusy}
          onClose={() => {
            if (!deleteBusy) setPendingDelete(null);
          }}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}
    </AdminLayout>
  );
}
