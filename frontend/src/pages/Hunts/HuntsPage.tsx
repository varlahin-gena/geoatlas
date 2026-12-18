import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  deleteHunt,
  listMyHunts,
  runHunt,
  updateHunt,
  type SavedHunt,
} from '@/api/hunts';
import { huntMapHref } from '@/pages/Hunts/huntMapState';
import {
  compareHunts,
  huntCardSubtitle,
  huntCardTitle,
  huntCountAccusative,
  huntLastRunLabel,
  huntMatchesQuery,
  huntOperatorError,
  huntQueryLabel,
  huntScheduleSummary,
  huntSkipReasonRu,
  type HuntSortKey,
} from '@/pages/Hunts/huntDisplay';
import { AdminLayout } from '@/components/AdminLayout';
import { EmptyState, ContentSkeleton } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { COPY } from '@/lib/glossary';
import { fmtNumber } from '@/lib/format';
import './hunts.css';

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function clampFloat(raw: string, min: number, max: number, fallback: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const DEFAULT_SCHEDULE = {
  enabled: false,
  interval_min: 60,
  edge_threshold: 0,
  edge_ratio: 3,
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function useDialogA11y<T extends HTMLElement>(open: boolean, onDismiss: () => void) {
  const dialogRef = useRef<T | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!open) return;
    const root = dialogRef.current;
    if (!root) return;
    const panel = root;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const nodes = () => Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    const preferred = panel.querySelector<HTMLElement>('input, button');
    (preferred ?? nodes()[0] ?? panel).focus();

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
        panel.focus();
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
      prev?.focus();
    };
  }, [open]);

  return dialogRef;
}

function HuntEditModal({
  hunt,
  busy,
  onClose,
  onSave,
}: {
  hunt: SavedHunt;
  busy: boolean;
  onClose: () => void;
  onSave: (next: SavedHunt) => void;
}) {
  const titleId = useId();
  const [draft, setDraft] = useState<SavedHunt>(() => ({
    ...hunt,
    schedule: { ...DEFAULT_SCHEDULE, ...hunt.schedule },
  }));
  const dialogRef = useDialogA11y<HTMLFormElement>(true, onClose);

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const t = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(t);
  }, [busy]);

  const [intervalText, setIntervalText] = useState(() =>
    String(hunt.schedule?.interval_min ?? DEFAULT_SCHEDULE.interval_min),
  );
  const [ratioText, setRatioText] = useState(() =>
    String(hunt.schedule?.edge_ratio ?? DEFAULT_SCHEDULE.edge_ratio),
  );
  const [thresholdText, setThresholdText] = useState(() => {
    const t = hunt.schedule?.edge_threshold ?? 0;
    return t >= 1 ? String(t) : '';
  });
  const [thresholdTouched, setThresholdTouched] = useState(false);

  const scheduleEnabled = Boolean(draft.schedule?.enabled);
  const pendingThreshold = (() => {
    const raw = thresholdText.trim();
    if (!raw) return 0;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  })();
  const thresholdOk = !scheduleEnabled || pendingThreshold >= 1;
  const showThresholdError = scheduleEnabled && thresholdTouched && !thresholdOk;
  const canSave = Boolean(draft.name.trim()) && thresholdOk && !busy;

  function commitSchedule(base: SavedHunt['schedule']) {
    const interval = clampInt(intervalText, 15, 1440, 60);
    const ratio = clampFloat(ratioText, 1, 100, 3);
    const raw = thresholdText.trim();
    const threshold = raw === '' ? 0 : clampInt(raw, 1, 1_000_000, 0);
    setIntervalText(String(interval));
    setRatioText(String(ratio));
    setThresholdText(threshold >= 1 ? String(threshold) : '');
    return {
      ...DEFAULT_SCHEDULE,
      ...base,
      interval_min: interval,
      edge_ratio: ratio,
      edge_threshold: threshold,
    };
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const schedule = commitSchedule(draft.schedule);
    const next = { ...draft, schedule };
    setDraft(next);
    const ok =
      Boolean(next.name.trim()) &&
      (!schedule.enabled || schedule.edge_threshold >= 1) &&
      !busy;
    if (!ok) {
      if (schedule.enabled && schedule.edge_threshold < 1) setThresholdTouched(true);
      return;
    }
    onSave({
      ...next,
      name: next.name.trim(),
      notes: (next.notes || '').trim() || undefined,
    });
  }

  return (
    <div
      className="modal-backdrop show save-hunt-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        ref={dialogRef}
        className="modal save-hunt-modal hunt-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onSubmit={onSubmit}
      >
        <h3 id={titleId}>Настройки охоты</h3>
        <p className="save-hunt-lead">
          Имя и заметки. Расписание — когда проверять вид карты и когда писать алерт в Аномалии.
        </p>

        <div className="field">
          <label htmlFor="hunt-edit-name">Название</label>
          <input
            id="hunt-edit-name"
            type="text"
            autoComplete="off"
            required
            maxLength={120}
            value={draft.name}
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </div>

        <div className="field">
          <label htmlFor="hunt-edit-notes">Заметки</label>
          <input
            id="hunt-edit-notes"
            type="text"
            autoComplete="off"
            maxLength={240}
            value={draft.notes || ''}
            disabled={busy}
            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
          />
        </div>

        <label className="hunt-check">
          <input
            type="checkbox"
            checked={scheduleEnabled}
            disabled={busy}
            onChange={(e) =>
              setDraft({
                ...draft,
                schedule: { ...DEFAULT_SCHEDULE, ...draft.schedule, enabled: e.target.checked },
              })
            }
          />
          Проверять по расписанию
        </label>

        {scheduleEnabled ? (
          <fieldset className="hunt-schedule-fields">
            <legend className="visually-hidden">Параметры расписания</legend>
            <div className="hunt-edit-row">
              <div className="field">
                <label htmlFor="hunt-edit-interval">Как часто проверять (мин)</label>
                <input
                  id="hunt-edit-interval"
                  type="number"
                  min={15}
                  max={1440}
                  required
                  disabled={busy}
                  value={intervalText}
                  onChange={(e) => setIntervalText(e.target.value)}
                  onBlur={() => {
                    const n = clampInt(intervalText, 15, 1440, 60);
                    setIntervalText(String(n));
                    setDraft((d) => ({
                      ...d,
                      schedule: { ...DEFAULT_SCHEDULE, ...d.schedule, interval_min: n },
                    }));
                  }}
                />
                <span className="field-hint">Не чаще чем раз в 15 минут.</span>
              </div>
              <div className="field">
                <label htmlFor="hunt-edit-threshold">Алерт, если связей на карте ≥</label>
                <input
                  id="hunt-edit-threshold"
                  type="number"
                  min={1}
                  required
                  disabled={busy}
                  placeholder="напр. 50"
                  aria-invalid={showThresholdError}
                  aria-describedby="hunt-edit-threshold-hint"
                  value={thresholdText}
                  onChange={(e) => setThresholdText(e.target.value)}
                  onBlur={() => {
                    setThresholdTouched(true);
                    const raw = thresholdText.trim();
                    const n = raw === '' ? 0 : clampInt(raw, 1, 1_000_000, 0);
                    setThresholdText(n >= 1 ? String(n) : '');
                    setDraft((d) => ({
                      ...d,
                      schedule: { ...DEFAULT_SCHEDULE, ...d.schedule, edge_threshold: n },
                    }));
                  }}
                />
                <span
                  id="hunt-edit-threshold-hint"
                  className={`field-hint${showThresholdError ? ' is-error' : ''}`}
                  role={showThresholdError ? 'alert' : undefined}
                >
                  {showThresholdError ? COPY.huntThresholdRequired : COPY.huntEdgeHint}
                </span>
              </div>
              <div className="field">
                <label htmlFor="hunt-edit-ratio">Дополнительно: рост к прошлому запуску ≥</label>
                <input
                  id="hunt-edit-ratio"
                  type="number"
                  min={1}
                  max={100}
                  step={0.1}
                  required
                  disabled={busy}
                  value={ratioText}
                  onChange={(e) => setRatioText(e.target.value)}
                  onBlur={() => {
                    const n = clampFloat(ratioText, 1, 100, 3);
                    setRatioText(String(n));
                    setDraft((d) => ({
                      ...d,
                      schedule: { ...DEFAULT_SCHEDULE, ...d.schedule, edge_ratio: n },
                    }));
                  }}
                />
                <span className="field-hint">Не вместо порога. {COPY.huntRatioHint}</span>
              </div>
            </div>
          </fieldset>
        ) : (
          <p className="hint">Расписание выключено — запуск только кнопкой «Запустить».</p>
        )}

        {slow ? (
          <p className="hint" role="status">
            Долго нет ответа — проверьте сеть; можно закрыть и повторить позже.
          </p>
        ) : null}

        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn primary" disabled={!canSave}>
            {busy ? 'Сохранение…' : 'Сохранить'}
          </button>
        </div>
      </form>
    </div>
  );
}

function HuntDeleteModal({
  hunt,
  busy,
  onClose,
  onConfirm,
}: {
  hunt: SavedHunt;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y<HTMLDivElement>(true, onClose);
  const name = (hunt.name || '').trim() || huntCardTitle(hunt);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!busy) {
      setSlow(false);
      return;
    }
    const t = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(t);
  }, [busy]);

  return (
    <div
      className="modal-backdrop show save-hunt-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal save-hunt-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId}>{COPY.huntDeleteConfirm}</h3>
        <p className="save-hunt-lead">
          Охота «{name}» будет удалена. Это действие нельзя отменить.
        </p>
        {slow ? (
          <p className="hint" role="status">
            Долго нет ответа — проверьте сеть; можно закрыть и повторить позже.
          </p>
        ) : null}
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

type HuntConfirmState =
  | { kind: 'run'; hunt: SavedHunt }
  | { kind: 'bulk-run'; names: string[] }
  | { kind: 'bulk-delete'; names: string[] };

function quotedNames(names: string[]): string {
  return names.map((name) => `«${name}»`).join(', ');
}

function HuntConfirmModal({
  state,
  busy,
  onClose,
  onConfirm,
}: {
  state: HuntConfirmState;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y<HTMLDivElement>(true, onClose);
  const danger = state.kind === 'bulk-delete';

  let title: string = COPY.huntRunConfirm;
  let lead = '';
  let confirmLabel = 'Запустить';
  if (state.kind === 'run') {
    const name = huntCardTitle(state.hunt);
    const view = huntCardSubtitle(state.hunt.map);
    lead = `«${name}»\n${view}\nПосчитает связи на карте. Если порог превышен — появится алерт в Аномалиях.\nМожет занять несколько секунд.`;
  } else if (state.kind === 'bulk-run') {
    const n = state.names.length;
    title = `Запустить ${huntCountAccusative(n)}?`;
    lead =
      n === 1
        ? `${quotedNames(state.names)}. Посчитает связи. Если у охоты включено расписание и порог превышен — появится алерт в Аномалиях.\nМожет занять несколько секунд.`
        : `${quotedNames(state.names)}.\nПосчитает связи по каждой. Если у охоты включено расписание и порог превышен — появится алерт в Аномалиях.\nМожет занять несколько секунд на каждую.`;
    confirmLabel = 'Запустить выбранные';
  } else {
    const n = state.names.length;
    title = `Удалить ${huntCountAccusative(n)}?`;
    lead = `${quotedNames(state.names)}. Это действие нельзя отменить.`;
    confirmLabel = 'Удалить выбранные';
  }

  return (
    <div
      className="modal-backdrop show save-hunt-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal save-hunt-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId}>{title}</h3>
        <p className="save-hunt-lead hunt-confirm-lead">{lead}</p>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            className={`btn${danger ? ' danger' : ' primary'}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? '…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function HuntsPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const [rows, setRows] = useState<SavedHunt[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [running, setRunning] = useState<string | null>(null);
  const [editing, setEditing] = useState<SavedHunt | null>(null);
  const [deleting, setDeleting] = useState<SavedHunt | null>(null);
  const [confirm, setConfirm] = useState<HuntConfirmState | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<HuntSortKey>('name');
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [focusIdx, setFocusIdx] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const searchRef = useRef<HTMLInputElement | null>(null);
  const shelfRef = useRef<HTMLUListElement | null>(null);
  const modalOpen = Boolean(editing || deleting || confirm);

  const visible = useMemo(() => {
    const filtered = rows.filter((h) => huntMatchesQuery(h, query));
    return [...filtered].sort((a, b) => compareHunts(a, b, sort));
  }, [rows, query, sort]);

  const load = useCallback(async () => {
    const soft = rowsRef.current.length > 0;
    if (soft) setRefreshing(true);
    else setLoading(true);
    setLoadError(false);
    try {
      const data = await listMyHunts();
      const next = data.hunts || [];
      setRows(next);
      setSelected((prev) => {
        const ids = new Set(next.map((h) => h.id));
        const keep = new Set<string>();
        prev.forEach((id) => {
          if (ids.has(id)) keep.add(id);
        });
        return keep;
      });
      setStatusMsg(
        soft ? `Обновлено: ${next.length}` : next.length ? `Загружено: ${next.length}` : 'Список пуст',
      );
    } catch (e) {
      setLoadError(true);
      toast(huntOperatorError(e, COPY.huntsLoadFailed), 'error');
      setStatusMsg(COPY.huntsLoadFailed);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    document.title = 'ГеоАтлас: Охоты';
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      const open = document.querySelectorAll('details.hunt-more[open]');
      open.forEach((node) => {
        if (!node.contains(e.target as Node)) {
          (node as HTMLDetailsElement).open = false;
        }
      });
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  useEffect(() => {
    setFocusIdx((i) => (visible.length ? Math.min(i, visible.length - 1) : 0));
  }, [visible.length]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (modalOpen || bulkBusy || running) return;
      const t = e.target as HTMLElement | null;
      const typing =
        t &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable);
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (typing) return;
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        void load();
        return;
      }
      if (!visible.length) return;
      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusIdx((i) => Math.min(visible.length - 1, i + 1));
        return;
      }
      if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusIdx((i) => Math.max(0, i - 1));
        return;
      }
      const focused = visible[focusIdx];
      if (!focused) return;
      if (e.key === 'x' || e.key === 'X') {
        e.preventDefault();
        setSelected((prev) => {
          const next = new Set(prev);
          if (next.has(focused.id)) next.delete(focused.id);
          else next.add(focused.id);
          return next;
        });
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        navigate(huntMapHref(focused));
        return;
      }
      if (e.key === 'Escape' && selected.size) {
        e.preventDefault();
        setSelected(new Set());
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [modalOpen, bulkBusy, running, visible, focusIdx, selected.size, load, navigate]);

  useEffect(() => {
    const card = shelfRef.current?.querySelector<HTMLElement>(
      `[data-hunt-id="${visible[focusIdx]?.id || ''}"]`,
    );
    card?.scrollIntoView({ block: 'nearest' });
  }, [focusIdx, visible]);

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function executeRun(hunt: SavedHunt) {
    if (running || bulkBusy) return;
    const id = hunt.id;
    setRunning(id);
    setStatusMsg(`Запуск «${huntCardTitle(hunt)}»…`);
    try {
      const data = await runHunt(id);
      if (data.hunt) {
        setRows((prev) => prev.map((h) => (h.id === id ? data.hunt! : h)));
      }
      const run = data.run;
      if (run?.skipped) {
        const msg = `Пропуск: ${huntSkipReasonRu(String(run.skipped))}`;
        toast(msg, 'warn');
        setStatusMsg(msg);
      } else if (run?.breach) {
        const msg = `Порог превышен: ${fmtNumber(run.edge_count)} связей — смотрите Аномалии`;
        toast(msg, 'warn');
        setStatusMsg(msg);
      } else {
        const msg = `Готово: ${fmtNumber(run?.edge_count ?? 0)} связей`;
        toast(msg, 'success');
        setStatusMsg(msg);
      }
    } catch (e) {
      const msg = huntOperatorError(e, 'Не удалось запустить охоту');
      toast(msg, 'error');
      setStatusMsg(msg);
    } finally {
      setRunning(null);
    }
  }

  function requestRun(hunt: SavedHunt) {
    if (running || bulkBusy) return;
    if (!hunt.schedule?.enabled) {
      void executeRun(hunt);
      return;
    }
    setConfirm({ kind: 'run', hunt });
  }

  async function executeBulkRun() {
    if (!selected.size || running || bulkBusy) return;
    const targets = visible.filter((h) => selected.has(h.id));
    if (!targets.length) return;
    setBulkBusy(true);
    let ok = 0;
    const failed: string[] = [];
    for (const hunt of targets) {
      setRunning(hunt.id);
      setStatusMsg(`Запуск «${huntCardTitle(hunt)}»…`);
      try {
        const data = await runHunt(hunt.id);
        if (data.hunt) {
          setRows((prev) => prev.map((h) => (h.id === hunt.id ? data.hunt! : h)));
        }
        ok += 1;
      } catch (e) {
        const title = huntCardTitle(hunt);
        failed.push(title);
        toast(huntOperatorError(e, `Не удалось запустить «${title}»`), 'error');
      }
    }
    setRunning(null);
    setBulkBusy(false);
    const summary =
      failed.length === 0
        ? `Запущено: ${ok} из ${targets.length}`
        : `Запущено: ${ok} из ${targets.length}. Ошибки: ${failed.join(', ')}`;
    setStatusMsg(summary);
    toast(summary, ok === targets.length ? 'success' : 'warn');
  }

  function requestBulkRun() {
    if (!selected.size || running || bulkBusy) return;
    const names = visible.filter((h) => selected.has(h.id)).map(huntCardTitle);
    if (!names.length) return;
    setConfirm({ kind: 'bulk-run', names });
  }

  async function executeBulkDelete() {
    if (!selected.size || running || bulkBusy) return;
    const targets = rows.filter((h) => selected.has(h.id));
    if (!targets.length) return;
    setBulkBusy(true);
    const deleted = new Set<string>();
    for (const hunt of targets) {
      try {
        await deleteHunt(hunt.id);
        deleted.add(hunt.id);
      } catch (e) {
        toast(huntOperatorError(e, `Не удалось удалить «${huntCardTitle(hunt)}»`), 'error');
      }
    }
    setRows((prev) => prev.filter((h) => !deleted.has(h.id)));
    setSelected(new Set());
    setBulkBusy(false);
    const ok = deleted.size;
    setStatusMsg(`Удалено: ${ok} из ${targets.length}`);
    toast(`Удалено: ${ok} из ${targets.length}`, ok === targets.length ? 'success' : 'warn');
  }

  function requestBulkDelete() {
    if (!selected.size || running || bulkBusy) return;
    const names = rows.filter((h) => selected.has(h.id)).map(huntCardTitle);
    if (!names.length) return;
    setConfirm({ kind: 'bulk-delete', names });
  }

  function onConfirmAction() {
    if (!confirm) return;
    const next = confirm;
    setConfirm(null);
    if (next.kind === 'run') {
      void executeRun(next.hunt);
    } else if (next.kind === 'bulk-run') {
      void executeBulkRun();
    } else {
      void executeBulkDelete();
    }
  }

  async function onConfirmDelete() {
    if (!deleting || removing) return;
    setRemoving(true);
    try {
      await deleteHunt(deleting.id);
      setRows((prev) => prev.filter((h) => h.id !== deleting.id));
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(deleting.id);
        return next;
      });
      setDeleting(null);
      toast('Удалено', 'success');
      setStatusMsg('Охота удалена');
    } catch (e) {
      toast(huntOperatorError(e, 'Не удалось удалить охоту'), 'error');
    } finally {
      setRemoving(false);
    }
  }

  async function onSaveEdit(next: SavedHunt) {
    if (saving) return;
    setSaving(true);
    try {
      const data = await updateHunt(next.id, next);
      if (data.hunt) {
        setRows((prev) => prev.map((h) => (h.id === next.id ? data.hunt! : h)));
      }
      setEditing(null);
      toast('Сохранено', 'success');
      setStatusMsg('Настройки сохранены');
    } catch (err) {
      toast(huntOperatorError(err, 'Не удалось сохранить настройки'), 'error');
    } finally {
      setSaving(false);
    }
  }

  const showShelf = !loading && !loadError && rows.length > 0;
  const busyAny = Boolean(running) || bulkBusy;

  return (
    <AdminLayout title="Охоты">
      <div className="page-content-inner wide">
        <p className="page-lead">
          Сохранённые виды карты: здесь имя, расписание и запуск. Создать — на{' '}
          <Link to="/">карте</Link> в «Действия» → «Сохранить охоту». Срабатывание порога →{' '}
          <Link to="/anomalies">Аномалии</Link>.
        </p>
        {showShelf ? (
          <p className="hunts-shortcuts hint" id="hunts-shortcuts">
            Клавиши: <kbd>/</kbd> поиск · <kbd>r</kbd> обновить · <kbd>j</kbd>/<kbd>k</kbd> карточка ·{' '}
            <kbd>x</kbd> выбрать · <kbd>Enter</kbd> на карте
          </p>
        ) : null}
        <div className="visually-hidden" aria-live="polite" aria-atomic="true">
          {statusMsg}
        </div>

        {showShelf ? (
          <div className="hunts-toolbar">
            <Link className="btn primary" to="/?newHunt=1">
              Новая с карты
            </Link>
            <label className="hunts-search">
              <span className="visually-hidden">Поиск охот</span>
              <input
                ref={searchRef}
                type="search"
                value={query}
                placeholder="Поиск по имени, заметкам…"
                aria-describedby={showShelf ? 'hunts-shortcuts' : undefined}
                disabled={busyAny}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <label className="hunts-sort">
              <span className="visually-hidden">Сортировка</span>
              <select
                value={sort}
                disabled={busyAny}
                onChange={(e) => setSort(e.target.value as HuntSortKey)}
              >
                <option value="name">По имени</option>
                <option value="last_run">По последнему запуску</option>
                <option value="schedule">Сначала по расписанию</option>
              </select>
            </label>
            <button
              type="button"
              className="btn"
              disabled={busyAny || refreshing}
              aria-busy={refreshing}
              onClick={() => void load()}
            >
              {refreshing ? COPY.huntsRefreshing : 'Обновить'}
            </button>
          </div>
        ) : null}

        {showShelf && selected.size ? (
          <div className="hunts-bulk" role="region" aria-label="Массовые действия">
            <span className="hunts-bulk-count">Выбрано: {selected.size}</span>
            {selected.size < visible.length ? (
              <button
                type="button"
                className="btn sm ghost"
                disabled={busyAny}
                onClick={() => setSelected(new Set(visible.map((h) => h.id)))}
              >
                Выбрать все видимые
              </button>
            ) : null}
            <button type="button" className="btn sm" disabled={busyAny} onClick={requestBulkRun}>
              Запустить выбранные
            </button>
            <button
              type="button"
              className="btn sm danger"
              disabled={busyAny}
              onClick={requestBulkDelete}
            >
              Удалить выбранные
            </button>
            <button
              type="button"
              className="btn sm ghost"
              disabled={busyAny}
              onClick={() => setSelected(new Set())}
            >
              Снять выбор
            </button>
          </div>
        ) : null}

        {loading ? <ContentSkeleton label={COPY.huntsLoading} /> : null}

        {!loading && loadError ? (
          <EmptyState
            title="Не удалось загрузить охоты"
            description="Список не обновлён. Проверьте сеть и попробуйте снова — это не «пустой» каталог."
            action={
              <button type="button" className="btn primary" onClick={() => void load()}>
                Повторить
              </button>
            }
          />
        ) : null}

        {showShelf ? (
          visible.length ? (
            <ul
              className={`hunt-shelf${refreshing ? ' is-refreshing' : ''}`}
              aria-label="Список охот"
              aria-busy={refreshing}
              ref={shelfRef}
            >
              {visible.map((h, idx) => {
                const last = huntLastRunLabel(h);
                const title = huntCardTitle(h);
                const subtitle = huntCardSubtitle(h.map);
                const breached = last.breached;
                const queryLabel = huntQueryLabel(h.map);
                const hasFilter = queryLabel !== 'н/д';
                const isFocused = idx === focusIdx;
                const isSelected = selected.has(h.id);
                const selectionActive = selected.size > 0;
                const runDisabled = busyAny;
                const scheduled = Boolean(h.schedule?.enabled);
                return (
                  <li
                    key={h.id}
                    data-hunt-id={h.id}
                    className={`hunt-card${breached ? ' is-breach' : ''}${
                      scheduled ? ' is-scheduled' : ''
                    }${isFocused ? ' is-focused' : ''}${isSelected ? ' is-selected' : ''}${
                      running === h.id ? ' is-running' : ''
                    }`}
                    onClick={() => setFocusIdx(idx)}
                  >
                    <div className="hunt-card-head">
                      <label className="hunt-select">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          disabled={busyAny}
                          aria-label={`Выбрать «${title}»`}
                          onChange={() => toggleSelect(h.id)}
                        />
                      </label>
                      <h2 className="hunt-title" title={title}>
                        {title}
                      </h2>
                      {scheduled ? (
                        <span className="hunt-status is-scheduled">По расписанию</span>
                      ) : (
                        <span className="hunt-status is-manual">Вручную</span>
                      )}
                    </div>

                    <p className="hunt-card-view" title={subtitle}>
                      <span className="hunt-card-view-label">Вид</span>
                      {subtitle}
                    </p>
                    <p className="hunt-card-lastrun" title={last.title}>
                      <span className="hunt-card-view-label">Запуск</span>
                      {last.label}
                    </p>
                    {hasFilter ? (
                      <p className="hunt-card-query" title={queryLabel}>
                        <span className="hunt-card-view-label">Фильтр</span>
                        {queryLabel}
                      </p>
                    ) : null}
                    {h.notes ? (
                      <p className="hint hunt-notes" title={h.notes}>
                        {h.notes}
                      </p>
                    ) : null}

                    {scheduled ? (
                      <p className="hunt-card-schedule" title={huntScheduleSummary(h)}>
                        {huntScheduleSummary(h)}
                      </p>
                    ) : null}
                    {breached ? (
                      <Link className="hunt-breach-link" to="/anomalies">
                        Открыть в Аномалиях
                      </Link>
                    ) : null}

                    <div className="hunt-actions">
                      <Link to={huntMapHref(h)} className="btn sm">
                        На карте
                      </Link>
                      {!selectionActive ? (
                        <button
                          type="button"
                          className="btn sm"
                          disabled={runDisabled}
                          aria-busy={running === h.id}
                          onClick={() => requestRun(h)}
                        >
                          {running === h.id ? 'Запуск…' : 'Запустить'}
                        </button>
                      ) : null}
                      <details className="hunt-more">
                        <summary className="btn sm ghost" aria-label={`Ещё действия: ${title}`}>
                          Ещё
                        </summary>
                        <div className="hunt-more-menu">
                          <button
                            type="button"
                            className="hunt-more-item"
                            disabled={busyAny}
                            onClick={(e) => {
                              const root = e.currentTarget.closest(
                                'details',
                              ) as HTMLDetailsElement | null;
                              if (root) root.open = false;
                              setEditing({
                                ...h,
                                schedule: { ...DEFAULT_SCHEDULE, ...h.schedule },
                              });
                            }}
                          >
                            Настройки…
                          </button>
                          <button
                            type="button"
                            className="hunt-more-item danger"
                            disabled={busyAny}
                            onClick={(e) => {
                              const root = e.currentTarget.closest(
                                'details',
                              ) as HTMLDetailsElement | null;
                              if (root) root.open = false;
                              setDeleting(h);
                            }}
                          >
                            Удалить
                          </button>
                        </div>
                      </details>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState
              title="Ничего не найдено"
              description="Измените поисковый запрос или сбросьте фильтр."
              action={
                <button type="button" className="btn" onClick={() => setQuery('')}>
                  Сбросить поиск
                </button>
              }
            />
          )
        ) : null}

        {!loading && !loadError && !rows.length ? (
          <EmptyState
            title={COPY.huntsEmptyTitle}
            description={COPY.huntsEmptyDesc}
            action={
              <Link className="btn primary" to="/">
                Открыть карту
              </Link>
            }
          />
        ) : null}
      </div>

      {editing ? (
        <HuntEditModal
          hunt={editing}
          busy={saving}
          onClose={() => setEditing(null)}
          onSave={(next) => void onSaveEdit(next)}
        />
      ) : null}

      {deleting ? (
        <HuntDeleteModal
          hunt={deleting}
          busy={removing}
          onClose={() => setDeleting(null)}
          onConfirm={() => void onConfirmDelete()}
        />
      ) : null}

      {confirm ? (
        <HuntConfirmModal
          state={confirm}
          busy={busyAny}
          onClose={() => setConfirm(null)}
          onConfirm={onConfirmAction}
        />
      ) : null}
    </AdminLayout>
  );
}
