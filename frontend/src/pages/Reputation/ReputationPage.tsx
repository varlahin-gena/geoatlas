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
  updateReputationFeed,
  type ReputationFeed as Feed,
  type ReputationList as RepList,
} from '@/api/reputation';
import { useAuth } from '@/auth/AuthContext';
import { AdminLayout } from '@/components/AdminLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { useDirtyNavigationGuard } from '@/hooks/useDirtyNavigationGuard';
import { fmtDate, fmtNumber } from '@/lib/format';
import {
  GA_REPUTATION_COMMAND,
  isReputationCommandDetail,
} from '@/lib/reputationCommandBus';
import {
  REPUTATION_CATEGORY_GROUPS,
  REPUTATION_CATEGORY_OPTIONS,
  REPUTATION_FEED_NAME_PATTERN,
  REPUTATION_FEED_NAME_RE,
  REPUTATION_FORMAT_OPTIONS,
  reputationCatalogHint,
  reputationCategoryFormatHint,
  reputationCategoryLabel,
  reputationCategoryLabelShort,
  reputationCsvDataRows,
  reputationErrorRu,
  reputationFormatLabel,
  reputationFormatShort,
  reputationMapHref,
  reputationOverlaps,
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
  /** URL-фид в reputation_feeds.json (можно pause/edit). */
  isFeed: boolean;
  enabled: boolean;
};

type AddMode = 'url' | 'file';

/** Feeds/lists can take 15–20s on appliance; don't flash false «stuck» at 5s. */
const REPUTATION_TABLE_STUCK_MS = 25_000;

const INTERVAL_DIRTY_LEAVE =
  'Интервал обновления не сохранён. Уйти со страницы и потерять изменения?';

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

function CategorySelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {REPUTATION_CATEGORY_GROUPS.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.values.map((v) => {
            const o = REPUTATION_CATEGORY_OPTIONS.find((opt) => opt.value === v);
            return (
              <option key={v} value={v}>
                {o?.label || v}
              </option>
            );
          })}
        </optgroup>
      ))}
    </select>
  );
}

function SourceCell({ url, source }: { url: string; source: string }) {
  if (!url) {
    const label = reputationSourceLabel(source);
    return <span title={source || undefined}>{label === 'н/д' ? 'Файл' : label}</span>;
  }
  const short = shortReputationUrl(url);
  const safe = /^https?:\/\//i.test(url);
  return (
    <span className="rep-source">
      <span title={url}>{short}</span>
      {safe ? (
        <a href={url} target="_blank" rel="noreferrer" className="rep-ext" title={url}>
          Источник
        </a>
      ) : null}
    </span>
  );
}

function CatalogAddModal({
  feed,
  hint,
  busy,
  onClose,
  onConfirm,
}: {
  feed: Feed;
  hint: string | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y<HTMLDivElement>(true, () => {
    if (!busy) onClose();
  });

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
        <h3 id={titleId}>Добавить и скачать?</h3>
        <p className="hint" style={{ marginBottom: 16 }}>
          «{feed.name}» появится в активных списках, затем скачаются диапазоны.
          {hint ? ` ${hint}` : ''}
        </p>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="btn primary" disabled={busy} onClick={onConfirm}>
            Добавить и скачать
          </button>
        </div>
      </div>
    </div>
  );
}

function DeleteListModal({
  names,
  rangeCount,
  busy,
  onClose,
  onConfirm,
}: {
  names: string[];
  rangeCount: number;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y<HTMLDivElement>(true, onClose);
  const many = names.length > 1;
  const listed = names.slice(0, 8);
  const extra = names.length - listed.length;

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
        <h3 id={titleId}>{many ? `Удалить списки (${names.length})?` : 'Удалить список?'}</h3>
        <p className="hint" style={{ marginBottom: 16 }}>
          {many ? listed.map((n) => `«${n}»`).join(', ') : `«${names[0]}»`}
          {extra > 0 ? ` и ещё ${extra}` : ''}
          {rangeCount > 0 ? ` (${fmtNumber(rangeCount)} диапазонов)` : ''} снимутся с карты и
          аномалий. URL-источник с тем же именем тоже удалится. Это нельзя отменить.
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
  pendingCsv,
  onClose,
  onMode,
  onChangeName,
  onChangeUrl,
  onChangeCategory,
  onChangeFormat,
  onSubmit,
  onPickFile,
  onConfirmCsv,
  onClearCsv,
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
  pendingCsv: { name: string; rows: number } | null;
  onClose: () => void;
  onMode: (m: AddMode) => void;
  onChangeName: (v: string) => void;
  onChangeUrl: (v: string) => void;
  onChangeCategory: (v: string) => void;
  onChangeFormat: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
  onPickFile: (file: File) => void;
  onConfirmCsv: () => void;
  onClearCsv: () => void;
}) {
  const titleId = useId();
  const canDismiss = !(busy && mode === 'url' && !uploadName);
  const urlPanelId = useId();
  const filePanelId = useId();
  const pairHint = reputationCategoryFormatHint(category, format);
  const dialogRef = useDialogA11y<HTMLDivElement>(
    true,
    () => {
      if (canDismiss) onClose();
    },
    mode === 'url' ? '#rep-feed-name' : undefined,
  );

  return (
    <div
      className="modal-backdrop show"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && canDismiss) onClose();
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
        <h3 id={titleId}>Добавить список</h3>
        <div className="reputation-add-modes" role="tablist" aria-label="Способ добавления">
          <button
            type="button"
            role="tab"
            id={`${urlPanelId}-tab`}
            aria-controls={urlPanelId}
            aria-selected={mode === 'url'}
            className={`btn${mode === 'url' ? ' is-active' : ''}`}
            disabled={busy}
            onClick={() => onMode('url')}
          >
            По URL
          </button>
          <button
            type="button"
            role="tab"
            id={`${filePanelId}-tab`}
            aria-controls={filePanelId}
            aria-selected={mode === 'file'}
            className={`btn${mode === 'file' ? ' is-active' : ''}`}
            disabled={busy}
            onClick={() => onMode('file')}
          >
            Файл со списками
          </button>
        </div>

        {mode === 'url' ? (
          <div id={urlPanelId} role="tabpanel" aria-labelledby={`${urlPanelId}-tab`}>
            <p className="hint reputation-add-lead">
              Адрес опрашивается по расписанию. После добавления диапазоны скачаются сразу.
            </p>
            <form className="reputation-add-form" onSubmit={onSubmit} noValidate>
              <div className="field">
                <label htmlFor="rep-feed-name">Имя</label>
                <input
                  id="rep-feed-name"
                  required
                  value={name}
                  onChange={(e) => onChangeName(e.target.value)}
                  placeholder="spisok_atak"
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
                  <CategorySelect
                    id="rep-feed-cat"
                    value={category}
                    onChange={onChangeCategory}
                  />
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
              {pairHint ? (
                <p className="field-hint reputation-pair-hint" role="note">
                  {pairHint}
                </p>
              ) : null}
              <div className="modal-actions">
                <button type="button" className="btn" disabled={!canDismiss} onClick={onClose}>
                  Отмена
                </button>
                <button type="submit" className="btn primary" disabled={busy}>
                  {busy ? 'Добавление…' : 'Добавить'}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div
            id={filePanelId}
            role="tabpanel"
            aria-labelledby={`${filePanelId}-tab`}
            className="reputation-upload"
          >
            <p className="hint reputation-add-lead">
              CSV с колонками Network, List, Category. Имена списков берутся из файла. Пример:{' '}
              <code>203.0.113.0/24,spisok,attacks</code>. В колонке Category — ключ:{' '}
              attacks, c2, drop, block…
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
            {pendingCsv ? (
              <span className="reputation-upload-name">
                {pendingCsv.name}
                {pendingCsv.rows ? ` · ${fmtNumber(pendingCsv.rows)} строк` : ''}
              </span>
            ) : uploadName ? (
              <span className="reputation-upload-name">{uploadName}</span>
            ) : null}
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                disabled={!canDismiss}
                onClick={() => {
                  if (pendingCsv) onClearCsv();
                  else onClose();
                }}
              >
                Отмена
              </button>
              {pendingCsv ? (
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={onConfirmCsv}
                >
                  {busy ? 'Загрузка…' : `Загрузить${pendingCsv.rows ? ` ${fmtNumber(pendingCsv.rows)} строк` : ''}`}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn primary"
                  disabled={busy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  Выбрать CSV…
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function EditFeedModal({
  name,
  url,
  category,
  format,
  busy,
  onClose,
  onChangeUrl,
  onChangeCategory,
  onChangeFormat,
  onSubmit,
}: {
  name: string;
  url: string;
  category: string;
  format: string;
  busy: boolean;
  onClose: () => void;
  onChangeUrl: (v: string) => void;
  onChangeCategory: (v: string) => void;
  onChangeFormat: (v: string) => void;
  onSubmit: (e: FormEvent) => void;
}) {
  const titleId = useId();
  const pairHint = reputationCategoryFormatHint(category, format);
  const dialogRef = useDialogA11y<HTMLDivElement>(true, () => {
    if (!busy) onClose();
  }, '#rep-edit-url');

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
        <h3 id={titleId}>Изменить список</h3>
        <p className="hint reputation-add-lead">
          Имя «{name}» нельзя менять. «Сохранить» запишет URL и скачает диапазоны этого списка.
        </p>
        <form className="reputation-add-form" onSubmit={onSubmit} noValidate>
          <div className="field">
            <label htmlFor="rep-edit-url">URL</label>
            <input
              id="rep-edit-url"
              required
              type="url"
              className="rep-url-input"
              value={url}
              onChange={(e) => onChangeUrl(e.target.value)}
              placeholder="https://…"
              autoComplete="off"
              disabled={busy}
              dir="ltr"
              title={url}
            />
          </div>
          <div className="reputation-add-row">
            <div className="field">
              <label htmlFor="rep-edit-cat">Категория</label>
              <CategorySelect
                id="rep-edit-cat"
                value={category}
                disabled={busy}
                onChange={onChangeCategory}
              />
            </div>
            <div className="field">
              <label htmlFor="rep-edit-fmt">Формат</label>
              <select
                id="rep-edit-fmt"
                value={format}
                disabled={busy}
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
          {pairHint ? (
            <p className="field-hint reputation-pair-hint" role="note">
              {pairHint}
            </p>
          ) : null}
          <div className="modal-actions">
            <button type="button" className="btn" disabled={busy} onClick={onClose}>
              Отмена
            </button>
            <button type="submit" className="btn primary" disabled={busy}>
              {busy ? 'Сохранение…' : 'Сохранить и скачать'}
            </button>
          </div>
        </form>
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
  const [settingsReady, setSettingsReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('attacks');
  const [format, setFormat] = useState('netset');
  const [nameError, setNameError] = useState('');
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [pendingBulkDelete, setPendingBulkDelete] = useState(false);
  const [pendingCatalog, setPendingCatalog] = useState<Feed | null>(null);
  const [pendingCsv, setPendingCsv] = useState<{ file: File; rows: number } | null>(null);
  const [menuOpen, setMenuOpen] = useState<string | null>(null);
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
  const [editName, setEditName] = useState<string | null>(null);
  const [editUrl, setEditUrl] = useState('');
  const [editCategory, setEditCategory] = useState('attacks');
  const [editFormat, setEditFormat] = useState('netset');
  const [editBusy, setEditBusy] = useState(false);
  const [toggleBusy, setToggleBusy] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  function resetAddForm() {
    setName('');
    setUrl('');
    setCategory('attacks');
    setFormat('netset');
    setNameError('');
  }

  function closeAddModal() {
    // URL submit: keep modal until done. Upload: allow Esc/Отмена (request may finish in background).
    if (addBusy && !uploadName) return;
    setAddOpen(false);
    resetAddForm();
    setAddMode('url');
    setPendingCsv(null);
  }

  function openEdit(row: ActiveRow) {
    if (!row.isFeed) return;
    setEditName(row.name);
    setEditUrl(row.url);
    setEditCategory(row.category || 'unknown');
    setEditFormat(row.format || 'netset');
  }

  function closeEditModal() {
    if (editBusy) return;
    setEditName(null);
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
          isFeed: Boolean(f),
          enabled: f ? f.enabled !== false : true,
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

  const showErrorCol = errorCount > 0;
  const overlaps = useMemo(
    () => reputationOverlaps(activeRows.map((r) => r.name)),
    [activeRows],
  );
  const selectedRows = useMemo(
    () => activeRows.filter((r) => selected.has(r.name)),
    [activeRows, selected],
  );
  const allSelected =
    activeRows.length > 0 && activeRows.every((r) => selected.has(r.name));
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
  const intervalDirty = settingsReady && fetchIntervalHours !== savedIntervalHours;
  useDirtyNavigationGuard(intervalDirty, INTERVAL_DIRTY_LEAVE);
  const pendingDeleteNames = pendingBulkDelete
    ? selectedRows.map((r) => r.name)
    : pendingDelete
      ? [pendingDelete]
      : [];
  const pendingDeleteRange = pendingDeleteNames.reduce((s, n) => {
    const row = activeRows.find((r) => r.name === n);
    return s + (row?.count || 0);
  }, 0);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');

    const settingsP = getReputationSettings()
      .then((s) => {
        const hours = s.settings?.fetch_interval_hours ?? 6;
        setFetchIntervalHours(hours);
        setSavedIntervalHours(hours);
        setLastCheckAt(s.settings?.last_check_at || null);
        setLastContentAt(s.settings?.last_content_at || null);
        setSettingsReady(true);
      })
      .catch((e) => {
        setSettingsReady(true);
        throw e;
      });

    const listsP = Promise.all([
      listReputationFeeds(),
      listReputationLists(),
      listReputationCatalog(),
    ]).then(([f, l, c]) => {
      setFeeds(f.feeds || []);
      setLists(l.lists || []);
      setCatalog(c.feeds || []);
    });

    const [settingsResult, listsResult] = await Promise.allSettled([settingsP, listsP]);

    if (settingsResult.status === 'rejected') {
      const msg = reputationErrorRu(
        settingsResult.reason instanceof Error ? settingsResult.reason.message : '',
      );
      toast(msg, 'error');
    }

    if (listsResult.status === 'rejected') {
      const msg = reputationErrorRu(
        listsResult.reason instanceof Error ? listsResult.reason.message : '',
      );
      setLoadError(msg);
      toast(msg, 'error');
    } else {
      setLoadError('');
    }

    setLoading(false);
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
    document.title = 'ГеоАтлас: Репутация';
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

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(null);
    };
    const onPointer = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      const root = document.getElementById(`rep-menu-${menuOpen}`);
      if (root && !root.contains(target)) setMenuOpen(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [menuOpen]);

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
      toast('Скачивание списков… это может занять несколько минут', 'info');
    }
    try {
      const data = await refreshReputation(true, { signal: ac.signal });
      const updated = Array.isArray(data.updated) ? data.updated : [];
      const skipped = Array.isArray(data.skipped) ? data.skipped : [];
      const failNames = Array.isArray(data.failed) ? data.failed : [];
      const errMap = data.errors && typeof data.errors === 'object' ? data.errors : {};
      const counts = data.counts && typeof data.counts === 'object' ? data.counts : {};

      let updatedRanges = 0;
      const removed: string[] = [];
      for (const n of updated) {
        if (String(n).startsWith('removed:')) {
          removed.push(String(n).slice('removed:'.length));
          continue;
        }
        updatedRanges += Number(counts[n]) || 0;
      }
      const lines: string[] = [];
      if (updated.length - removed.length > 0) {
        lines.push(
          `Обновлено ${updated.length - removed.length}, диапазонов: ${fmtNumber(updatedRanges)}`,
        );
      } else {
        lines.push('Обновлено: 0');
      }
      if (skipped.length) lines.push(`Без изменений: ${skipped.length}`);
      if (removed.length) lines.push(`Снято устаревших: ${removed.length}`);
      if (failNames.length) {
        lines.push(`Ошибок: ${failNames.length}`);
        lines.push(
          failNames
            .slice(0, 3)
            .map((n) => `${n}: ${errMap[n] ? reputationErrorRu(String(errMap[n])) : 'ошибка'}`)
            .join('\n'),
        );
        if (failNames.length > 3) lines.push(`…и ещё ${failNames.length - 3}`);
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

  const refreshFeedsRef = useRef(refreshFeeds);
  refreshFeedsRef.current = refreshFeeds;

  useEffect(() => {
    function onCmd(e: Event) {
      const detail = (e as CustomEvent).detail;
      if (!isReputationCommandDetail(detail)) return;
      if (detail.type === 'add') {
        resetAddForm();
        setAddMode('url');
        setAddOpen(true);
        return;
      }
      if (detail.type === 'refresh') {
        void refreshFeedsRef.current();
      }
    }
    document.addEventListener(GA_REPUTATION_COMMAND, onCmd);
    return () => document.removeEventListener(GA_REPUTATION_COMMAND, onCmd);
  }, []);

  async function refreshOneFeed(name: string) {
    if (refreshBusy || !name) return;
    refreshAbortRef.current?.abort();
    const ac = new AbortController();
    refreshAbortRef.current = ac;
    setRefreshBusy(true);
    toast(`Скачивание «${name}»…`, 'info');
    try {
      const data = await refreshReputation(true, { signal: ac.signal }, { name });
      const failNames = Array.isArray(data.failed) ? data.failed : [];
      const updated = Array.isArray(data.updated) ? data.updated : [];
      const skipped = Array.isArray(data.skipped) ? data.skipped : [];
      const errMap = data.errors && typeof data.errors === 'object' ? data.errors : {};
      const counts = data.counts && typeof data.counts === 'object' ? data.counts : {};
      setLastRefreshAt(new Date().toISOString());
      await load();
      if (failNames.length) {
        toast(
          failNames
            .map((n) => `${n}: ${errMap[n] ? reputationErrorRu(String(errMap[n])) : 'ошибка'}`)
            .join('\n'),
          'error',
        );
      } else if (updated.length) {
        const c = Number(counts[name]) || 0;
        toast(`«${name}»: ${fmtNumber(c)} диапазонов`, 'success');
      } else if (skipped.length) {
        toast(`«${name}»: без изменений`, 'success');
      } else {
        toast(`«${name}»: готово`, 'success');
      }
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

  function toggleSelect(name: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function toggleSelectAll() {
    if (allSelected) {
      setSelected(new Set());
      return;
    }
    setSelected(new Set(activeRows.map((r) => r.name)));
  }

  async function bulkPause(enabled: boolean) {
    const feedsOnly = selectedRows.filter((r) => r.isFeed && r.enabled !== enabled);
    if (!feedsOnly.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      for (const r of feedsOnly) {
        await updateReputationFeed(r.name, { enabled });
      }
      toast(
        enabled
          ? `Включено: ${feedsOnly.length}`
          : `На паузе: ${feedsOnly.length} — с карты сняты, конфиг сохранён`,
        'success',
      );
      setSelected(new Set());
      await load();
      if (enabled) void refreshFeeds({ quiet: true });
    } catch (e) {
      toast(reputationErrorRu(e instanceof Error ? e.message : ''), 'error');
    } finally {
      setBulkBusy(false);
    }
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
      toast(`Список «${feedName}» добавлен — скачиваем диапазоны…`, 'success');
      void refreshFeeds({ quiet: true });
    } catch (err) {
      toast(reputationErrorRu(err instanceof Error ? err.message : ''), 'error');
    } finally {
      setAddBusy(false);
    }
  }

  async function confirmDelete() {
    if (!pendingDeleteNames.length || deleteBusy || bulkBusy) return;
    const names = pendingDeleteNames;
    const bulk = pendingBulkDelete;
    if (bulk) setBulkBusy(true);
    else setDeleteBusy(true);
    try {
      for (const n of names) {
        await deleteReputationList(n);
      }
      toast(names.length === 1 ? `Удалено: ${names[0]}` : `Удалено: ${names.length}`, 'success');
      setPendingDelete(null);
      setPendingBulkDelete(false);
      setSelected(new Set());
      void load();
    } catch (e) {
      toast(reputationErrorRu(e instanceof Error ? e.message : ''), 'error');
    } finally {
      setDeleteBusy(false);
      setBulkBusy(false);
    }
  }

  async function setFeedEnabled(name: string, enabled: boolean, opts?: { undo?: boolean }) {
    setToggleBusy(name);
    try {
      await updateReputationFeed(name, { enabled });
      if (enabled) {
        toast(`«${name}» снова на карте — скачиваем диапазоны…`, 'success');
        await load();
        void refreshFeeds({ quiet: true });
      } else {
        toast(`«${name}» на паузе: с карты снят, конфиг сохранён`, 'success', {
          action:
            opts?.undo === false
              ? undefined
              : {
                  label: 'Вернуть',
                  onClick: () => {
                    void setFeedEnabled(name, true, { undo: false });
                  },
                },
        });
        await load();
      }
    } catch (e) {
      toast(reputationErrorRu(e instanceof Error ? e.message : ''), 'error');
    } finally {
      setToggleBusy(null);
    }
  }

  async function toggleFeedEnabled(row: ActiveRow) {
    if (!row.isFeed || toggleBusy) return;
    await setFeedEnabled(row.name, !row.enabled);
  }

  async function pauseOverlapExtras(extras: string[]) {
    if (!extras.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      for (const n of extras) {
        await updateReputationFeed(n, { enabled: false });
      }
      toast(`На паузе: ${extras.join(', ')} — с карты сняты, конфиг сохранён`, 'success');
      await load();
    } catch (e) {
      toast(reputationErrorRu(e instanceof Error ? e.message : ''), 'error');
    } finally {
      setBulkBusy(false);
    }
  }

  async function onEditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editName || editBusy) return;
    const urlTrim = editUrl.trim();
    if (!urlTrim) {
      toast('Укажите URL списка', 'error');
      return;
    }
    setEditBusy(true);
    const saved = editName;
    try {
      await updateReputationFeed(saved, {
        url: urlTrim,
        category: editCategory,
        format: editFormat as 'netset' | 'plain' | 'spamhaus_json' | 'csv_ip',
      });
      toast(`«${saved}» обновлён — скачиваем этот список…`, 'success');
      setEditName(null);
      await load();
      void refreshOneFeed(saved);
    } catch (err) {
      toast(reputationErrorRu(err instanceof Error ? err.message : ''), 'error');
    } finally {
      setEditBusy(false);
    }
  }

  function onPickCsv(file: File) {
    void file.text().then((text) => {
      setPendingCsv({ file, rows: reputationCsvDataRows(text) });
    });
  }

  async function onConfirmCsv() {
    const pending = pendingCsv;
    if (!pending || addBusy) return;
    setUploadName(pending.file.name);
    setAddBusy(true);
    try {
      const res = await apiFetchRaw('/upload-reputation', {
        method: 'POST',
        headers: { 'Content-Type': 'text/csv' },
        body: await pending.file.text(),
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
      setPendingCsv(null);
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

  const activeColSpan = 7 + (showErrorCol ? 1 : 0);
  const emptyLists = !loading && !loadError && !activeRows.length;

  return (
    <AdminLayout title="Репутация">
      <div className="page-content-inner">
        <div className="reputation-lead-row">
          <p className="page-lead">
            Подключите списки вредоносных IP: они обновляются по расписанию и участвуют в проверке
            репутации на карте и в аномалиях.
          </p>
          <Link className="reputation-map-link" to={reputationMapHref()}>
            Показать на карте
          </Link>
        </div>
        <div className="page-actions">
          <button
            type="button"
            className={emptyLists ? 'btn primary' : 'btn'}
            onClick={() => {
              resetAddForm();
              setAddMode('url');
              setAddOpen(true);
            }}
          >
            Добавить список
          </button>
          {refreshBusy ? (
            <button type="button" className="btn" onClick={cancelRefresh}>
              Отменить скачивание
            </button>
          ) : null}
          <button
            type="button"
            className={emptyLists || stale ? 'btn primary' : 'btn'}
            disabled={refreshBusy}
            onClick={() => void refreshFeeds()}
          >
            {refreshBusy ? 'Скачивание…' : 'Скачать списки сейчас'}
          </button>
        </div>

        <div
          className={`reputation-interval card${stale ? ' is-stale' : ''}${
            intervalDirty ? ' is-dirty' : ''
          }`}
        >
          <div className="field reputation-interval-field">
            <label htmlFor="rep-fetch-interval">Интервал обновления списков (часы)</label>
            <input
              id="rep-fetch-interval"
              type="number"
              min={1}
              max={168}
              step={1}
              value={Number.isFinite(fetchIntervalHours) ? fetchIntervalHours : ''}
              disabled={!settingsReady || intervalBusy}
              aria-invalid={intervalError ? true : undefined}
              aria-describedby="rep-fetch-interval-hint"
              onChange={(e) => {
                const n = Number(e.target.value);
                setFetchIntervalHours(n);
                if (!Number.isFinite(n) || n < 1 || n > 168) {
                  setIntervalError('Интервал: от 1 до 168 часов');
                } else {
                  setIntervalError('');
                }
              }}
            />
          </div>
          <button
            type="button"
            className={intervalDirty ? 'btn primary' : 'btn'}
            disabled={!settingsReady || intervalBusy || !intervalDirty || Boolean(intervalError)}
            onClick={() => void saveInterval()}
          >
            {intervalBusy ? 'Сохранение…' : 'Сохранить'}
          </button>
          {intervalDirty ? (
            <button
              type="button"
              className="btn"
              disabled={intervalBusy}
              onClick={() => {
                setFetchIntervalHours(savedIntervalHours);
                setIntervalError('');
              }}
            >
              Сбросить
            </button>
          ) : null}
          <p
            id="rep-fetch-interval-hint"
            className={`${intervalError ? 'field-error' : 'hint'} reputation-interval-hint`}
          >
            {intervalError ||
              (intervalDirty
                ? 'Не сохранено — уход со страницы спросит подтверждение.'
                : 'По умолчанию 6 часов. Диапазон 1…168. Применяется сразу, без рестарта.')}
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
              Опросов ещё не было — нажмите «Скачать списки сейчас» или дождитесь расписания.
            </p>
          )}
        </div>

        <p className="reputation-summary" role="status">
          {loading && !activeRows.length ? (
            <span className="hint">Загрузка списков…</span>
          ) : loadError && !activeRows.length ? (
            <span className="hint" style={{ color: 'var(--red)' }}>
              Не удалось загрузить списки
            </span>
          ) : activeRows.length ? (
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
              {!loading && catalogAvailable.length > 0 ? (
                <span className="hint">в каталоге доступно: {catalogAvailable.length}</span>
              ) : null}
            </>
          ) : (
            <span className="hint">
              Списки ещё не загружены: добавьте фид, выберите пресет из каталога или загрузите CSV.
            </span>
          )}
        </p>

        {overlaps.length ? (
          <ul className="reputation-overlap hint" role="note">
            {overlaps.map((o) => (
              <li key={o.label}>
                <span>{o.note}</span>{' '}
                <button
                  type="button"
                  className="btn sm"
                  disabled={bulkBusy}
                  onClick={() => void pauseOverlapExtras(o.extras)}
                >
                  {o.keepLabel}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <details className="hint-more">
          <summary>Как это устроено</summary>
          <p>
            Дата в «Обновлено» меняется, только если список переписали. Если источник ответил «без
            изменений», дата стоит.
          </p>
          <p>
            Интервал — как часто сервер спрашивает источники. «Последний опрос» показывает, жива ли
            фоновая проверка, даже если содержимое не менялось. Пауза снимает список с карты, конфиг
            остаётся.
          </p>
          <p>
            Файл — CSV с колонками Network, List, Category. Форматы URL:{' '}
            {REPUTATION_FORMAT_OPTIONS.map((o) => o.label).join('; ')}.
          </p>
        </details>

        <div className="card reputation-card">
          <div className="reputation-card-head">
            <h2>Активные списки</h2>
            {selected.size > 0 ? (
              <div className="reputation-bulk" role="toolbar" aria-label="Действия с выбранными">
                <span className="hint">Выбрано: {selected.size}</span>
                <button
                  type="button"
                  className="btn sm"
                  disabled={bulkBusy || refreshBusy}
                  onClick={() => void bulkPause(false)}
                >
                  Пауза
                </button>
                <button
                  type="button"
                  className="btn sm"
                  disabled={bulkBusy || refreshBusy}
                  onClick={() => void bulkPause(true)}
                >
                  Включить
                </button>
                <button
                  type="button"
                  className="btn sm danger"
                  disabled={bulkBusy || refreshBusy}
                  onClick={() => setPendingBulkDelete(true)}
                >
                  Удалить
                </button>
                <button
                  type="button"
                  className="btn sm ghost"
                  disabled={bulkBusy}
                  onClick={() => setSelected(new Set())}
                >
                  Снять выбор
                </button>
              </div>
            ) : null}
          </div>
          <div className="table-wrap">
            <table className="reputation-table">
              <thead>
                <tr>
                  <th scope="col" className="rep-check">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      disabled={!activeRows.length || loading}
                      aria-label="Выбрать все списки"
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th scope="col">Имя</th>
                  <th scope="col">Категория</th>
                  <th scope="col">Адрес</th>
                  <th scope="col" className="num">
                    Диапазонов
                  </th>
                  <th
                    scope="col"
                    title="Когда список реально переписали. Если источник ответил без изменений, дата стоит."
                  >
                    Обновлено
                  </th>
                  {showErrorCol ? <th scope="col">Ошибка</th> : null}
                  <th scope="col" className="actions">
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
                    stuckAfterMs={REPUTATION_TABLE_STUCK_MS}
                    onRetry={() => void load()}
                  />
                ) : !activeRows.length ? (
                  <tr>
                    <td colSpan={activeColSpan} className="empty">
                      <EmptyState
                        compact
                        title="Нет активных списков"
                        description="Добавьте URL, выберите пресет из каталога или загрузите CSV."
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
                            Добавить список
                          </button>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  activeRows.map((r) => {
                    const formatShort = reputationFormatShort(r.format);
                    const rowStale = isOlderThan(r.updated_at, savedIntervalHours, Date.now());
                    const rowClass = [
                      r.last_error ? 'has-error' : '',
                      r.isFeed && !r.enabled ? 'is-disabled' : '',
                      rowStale ? 'is-stale-row' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    const moreOpen = menuOpen === r.name;
                    return (
                      <tr key={r.name} className={rowClass || undefined}>
                        <td className="rep-check">
                          <input
                            type="checkbox"
                            checked={selected.has(r.name)}
                            aria-label={`Выбрать ${r.name}`}
                            onChange={() => toggleSelect(r.name)}
                          />
                        </td>
                        <td className="rep-name">
                          <div className="rep-name-cell">
                            {r.isFeed ? (
                              <button
                                type="button"
                                className="rep-name-btn"
                                onClick={() => openEdit(r)}
                              >
                                {r.name}
                              </button>
                            ) : (
                              <span>{r.name}</span>
                            )}
                            {formatShort ? (
                              <span className="rep-format-sub">{formatShort}</span>
                            ) : null}
                            {r.isFeed && !r.enabled ? (
                              <span className="rep-format-sub">на паузе</span>
                            ) : null}
                          </div>
                        </td>
                        <td title={reputationCategoryLabel(r.category)}>
                          {reputationCategoryLabelShort(r.category)}
                        </td>
                        <td className="rep-url">
                          <SourceCell url={r.url} source={r.source} />
                        </td>
                        <td className="num">{fmtNumber(r.count)}</td>
                        <td title="Когда список реально переписали">
                          {fmtDate(r.updated_at)}
                        </td>
                        {showErrorCol ? (
                          <td className="rep-error" title={r.last_error || undefined}>
                            {r.last_error ? reputationErrorRu(r.last_error) : ''}
                          </td>
                        ) : null}
                        <td className="actions">
                          <div className="rep-row-actions">
                            {r.isFeed ? (
                              <button
                                type="button"
                                className="btn sm ghost"
                                disabled={toggleBusy === r.name || refreshBusy || bulkBusy}
                                title={
                                  r.enabled
                                    ? 'Снять с карты, конфиг сохранить'
                                    : 'Вернуть на карту и скачать'
                                }
                                onClick={() => void toggleFeedEnabled(r)}
                              >
                                {toggleBusy === r.name
                                  ? '…'
                                  : r.enabled
                                    ? 'Пауза'
                                    : 'Включить'}
                              </button>
                            ) : null}
                            <div
                              className={`rep-more${moreOpen ? ' is-open' : ''}`}
                              id={`rep-menu-${r.name}`}
                            >
                              <button
                                type="button"
                                className="btn sm ghost"
                                aria-haspopup="menu"
                                aria-expanded={moreOpen}
                                aria-label={`Ещё: ${r.name}`}
                                disabled={bulkBusy}
                                onClick={() => setMenuOpen(moreOpen ? null : r.name)}
                              >
                                Ещё
                              </button>
                              {moreOpen ? (
                                <div className="rep-more-panel" role="menu">
                                  {r.isFeed ? (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="btn sm ghost"
                                      disabled={editBusy || refreshBusy}
                                      onClick={() => {
                                        setMenuOpen(null);
                                        openEdit(r);
                                      }}
                                    >
                                      Изменить
                                    </button>
                                  ) : null}
                                  {r.url && r.enabled ? (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="btn sm ghost"
                                      disabled={refreshBusy}
                                      onClick={() => {
                                        setMenuOpen(null);
                                        void refreshOneFeed(r.name);
                                      }}
                                    >
                                      Скачать
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="btn sm danger"
                                    onClick={() => {
                                      setMenuOpen(null);
                                      setPendingDelete(r.name);
                                    }}
                                  >
                                    Удалить
                                  </button>
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className={`card reputation-card${catalogAvailable.length <= 1 ? ' is-compact' : ''}`}>
          <h2>Каталог</h2>
          <p className="hint">Готовые списки, которых ещё нет среди активных.</p>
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
                    stuckAfterMs={REPUTATION_TABLE_STUCK_MS}
                    onRetry={() => void load()}
                  />
                ) : !catalog.length ? (
                  <tr>
                    <td colSpan={5} className="empty">
                      <EmptyState
                        compact
                        title="Каталог пуст"
                        description="Готовые списки недоступны на этом сервере."
                      />
                    </td>
                  </tr>
                ) : !catalogAvailable.length ? (
                  <tr>
                    <td colSpan={5} className="empty">
                      <EmptyState
                        compact
                        title="Все готовые списки уже подключены"
                        description="Активные списки покрывают весь каталог: остаётся скачать их или добавить свой URL."
                      />
                    </td>
                  </tr>
                ) : (
                  catalogAvailable.map((c) => (
                    <tr key={c.name}>
                      <td className="rep-name">
                        <div className="rep-name-cell">
                          <span>{c.name}</span>
                          {reputationCatalogHint(c.name, activeNames) ? (
                            <span className="rep-format-sub">
                              {reputationCatalogHint(c.name, activeNames)}
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td title={reputationCategoryLabel(c.category)}>
                        {reputationCategoryLabelShort(c.category)}
                      </td>
                      <td>{reputationFormatLabel(c.format || 'netset')}</td>
                      <td className="rep-url">
                        <SourceCell url={c.url || ''} source="url" />
                      </td>
                      <td className="actions">
                        <div className="rep-row-actions">
                          <button
                            type="button"
                            className="btn sm"
                            disabled={catalogAdding === c.name || refreshBusy}
                            onClick={() => setPendingCatalog(c)}
                          >
                            {catalogAdding === c.name ? 'Добавление…' : 'Добавить'}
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
          pendingCsv={pendingCsv ? { name: pendingCsv.file.name, rows: pendingCsv.rows } : null}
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
          onPickFile={onPickCsv}
          onConfirmCsv={() => void onConfirmCsv()}
          onClearCsv={() => setPendingCsv(null)}
        />
      ) : null}

      {pendingDeleteNames.length ? (
        <DeleteListModal
          names={pendingDeleteNames}
          rangeCount={pendingDeleteRange}
          busy={deleteBusy || bulkBusy}
          onClose={() => {
            if (deleteBusy || bulkBusy) return;
            setPendingDelete(null);
            setPendingBulkDelete(false);
          }}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}

      {pendingCatalog ? (
        <CatalogAddModal
          feed={pendingCatalog}
          hint={reputationCatalogHint(pendingCatalog.name, activeNames)}
          busy={Boolean(catalogAdding)}
          onClose={() => {
            if (catalogAdding) return;
            setPendingCatalog(null);
          }}
          onConfirm={() => {
            const c = pendingCatalog;
            setPendingCatalog(null);
            void addFromCatalog(c);
          }}
        />
      ) : null}

      {editName ? (
        <EditFeedModal
          name={editName}
          url={editUrl}
          category={editCategory}
          format={editFormat}
          busy={editBusy}
          onClose={closeEditModal}
          onChangeUrl={setEditUrl}
          onChangeCategory={setEditCategory}
          onChangeFormat={setEditFormat}
          onSubmit={(e) => void onEditSubmit(e)}
        />
      ) : null}
    </AdminLayout>
  );
}
