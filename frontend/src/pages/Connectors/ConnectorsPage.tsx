import {
  FormEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  applyConnectors,
  createConnector,
  deleteConnector,
  listConnectors,
  updateConnector,
  type Connector,
  type ConnectorProtocols,
} from '@/api/connectors';
import { ApiError, isAbortError } from '@/api/client';
import { fetchSystemStats } from '@/api/system';
import { SettingsLayout } from '@/components/SettingsLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { fmtDate } from '@/lib/format';
import {
  CONNECTOR_APPLIED_STORAGE_KEY,
  CONNECTOR_ID_ERROR,
  CONNECTOR_ID_HINT,
  CONNECTOR_ID_RE,
  CONNECTOR_OFFLINE,
  CONNECTOR_RESTART_LABEL,
  CONNECTOR_RESTART_TITLE,
  CONNECTOR_STAGE_TOAST,
  connectorApplyFailure,
  connectorApplyView,
  connectorCapMessage,
  connectorDisplayName,
  connectorErrorMessage,
  connectorEventTitle,
  connectorLiveClass,
  connectorLiveKind,
  connectorLiveLabel,
  connectorProtocolsLabel,
  connectorRevertPlan,
  connectorSummaryText,
  parseConnectorAppliedState,
  suggestConnectorId,
  suggestConnectorPort,
  toConnectorDrafts,
  type ConnectorAppliedState,
  type ConnectorApplyPayload,
  type ConnectorApplyView,
  type ConnectorDraft,
} from './connectorDisplay';
import './connectors.css';

const LIVE_POLL_MS = 15_000;
const LIST_TIMEOUT_MS = 15_000;
const TABLE_COLS = 7;
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function readStored(): ConnectorAppliedState | null {
  try {
    return parseConnectorAppliedState(sessionStorage.getItem(CONNECTOR_APPLIED_STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeStored(state: ConnectorAppliedState) {
  try {
    sessionStorage.setItem(CONNECTOR_APPLIED_STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* private mode keeps the in-memory copy */
  }
}

function asProtocols(raw: string): ConnectorProtocols {
  if (raw === 'udp' || raw === 'tcp' || raw === 'both') return raw;
  return 'both';
}

function applyPayloadFromError(err: unknown): ConnectorApplyPayload | null {
  if (!(err instanceof ApiError) || !err.body || typeof err.body !== 'object') return null;
  const body = err.body as ConnectorApplyPayload;
  return body.apply ? body : null;
}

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

function DialogFrame({
  titleId,
  title,
  lead,
  busy,
  onClose,
  children,
  initialFocusSelector,
}: {
  titleId: string;
  title: string;
  lead: string;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
  initialFocusSelector?: string;
}) {
  const dialogRef = useDialogA11y<HTMLDivElement>(true, onClose, initialFocusSelector);
  return createPortal(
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
        <p className="hint connectors-modal-lead">{lead}</p>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function DeleteConnectorModal({
  connector,
  busy,
  onClose,
  onConfirm,
}: {
  connector: Connector;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  return (
    <DialogFrame
      titleId={titleId}
      title="Удалить коннектор?"
      lead={`«${connectorDisplayName(connector)}» (${connector.id}) будет удалён из сохранённого списка. Чтобы закрыть порт, нажмите «Применить».`}
      busy={busy}
      onClose={onClose}
    >
      <div className="modal-actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          Отмена
        </button>
        <button type="button" className="btn danger" disabled={busy} onClick={onConfirm}>
          {busy ? 'Удаление…' : 'Удалить'}
        </button>
      </div>
    </DialogFrame>
  );
}

function DisableReceptionModal({
  connector,
  busy,
  onClose,
  onConfirm,
}: {
  connector: Connector;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  return (
    <DialogFrame
      titleId={titleId}
      title="Выключить приём?"
      lead={`«${connectorDisplayName(connector)}» перестанет слушать порт после «Применить». Сейчас меняется только сохранённый список.`}
      busy={busy}
      onClose={onClose}
      initialFocusSelector=".modal-actions .btn:not(.danger)"
    >
      <div className="modal-actions">
        <button type="button" className="btn" disabled={busy} onClick={onClose}>
          Отмена
        </button>
        <button type="button" className="btn danger" disabled={busy} onClick={onConfirm}>
          {busy ? 'Выключение…' : 'Выключить приём'}
        </button>
      </div>
    </DialogFrame>
  );
}

function EditConnectorModal({
  connector,
  busy,
  portMin,
  portMax,
  onClose,
  onSave,
}: {
  connector: Connector;
  busy: boolean;
  portMin: number;
  portMax: number;
  onClose: () => void;
  onSave: (patch: { name: string; port: number; protocols: ConnectorProtocols }) => void;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y<HTMLFormElement>(true, onClose, '#connector-edit-name');
  const [name, setName] = useState(connectorDisplayName(connector));
  const [port, setPort] = useState(String(connector.port));
  const [protocols, setProtocols] = useState<ConnectorProtocols>(asProtocols(connector.protocols));

  return createPortal(
    <div
      className="modal-backdrop show"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        ref={dialogRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          onSave({ name: name.trim(), port: Number(port), protocols });
        }}
      >
        <h3 id={titleId}>Изменить коннектор</h3>
        <p className="hint connectors-modal-lead">
          ID <code>{connector.id}</code> нельзя сменить. После сохранения нажмите «Применить», чтобы
          обновить приём.
        </p>
        <div className="field">
          <label htmlFor="connector-edit-name">Имя</label>
          <input
            id="connector-edit-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={128}
            disabled={busy}
          />
        </div>
        <div className="field">
          <label htmlFor="connector-edit-port">Порт</label>
          <input
            id="connector-edit-port"
            value={port}
            onChange={(e) => setPort(e.target.value)}
            type="number"
            min={connector.builtin ? 514 : portMin > 0 ? portMin : 1024}
            max={connector.builtin ? 514 : portMax > 0 ? portMax : 65535}
            required
            disabled={busy || !!connector.builtin}
            title={connector.builtin ? 'У встроенного коннектора порт всегда 514' : undefined}
          />
          {connector.builtin ? (
            <span className="field-hint">У встроенного порт всегда 514 (UDP+TCP по умолчанию).</span>
          ) : portMin > 0 ? (
            <span className="field-hint">
              {portMin}…{portMax}
            </span>
          ) : null}
        </div>
        <div className="field">
          <label htmlFor="connector-edit-protocols">Протоколы</label>
          <select
            id="connector-edit-protocols"
            value={protocols}
            onChange={(e) => setProtocols(asProtocols(e.target.value))}
            disabled={busy}
          >
            <option value="both">UDP+TCP</option>
            <option value="udp">UDP</option>
            <option value="tcp">TCP</option>
          </select>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {busy ? 'Сохранение…' : 'Сохранить'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

export default function ConnectorsPage() {
  const { toast } = useToast();
  const idHintId = useId();
  const idErrId = useId();
  const [initialApplied] = useState(readStored);
  const initialRows =
    initialApplied?.dirty && initialApplied.rows.length > 0 ? initialApplied.rows : [];
  const baselineRef = useRef<ConnectorDraft[]>(initialRows);
  const dirtyRef = useRef(initialRows.length > 0);
  const reloadBlockedRef = useRef(initialRows.length > 0 && !!initialApplied?.reloadBlocked);
  const rowsRef = useRef<Connector[]>([]);
  const loadAbortRef = useRef<AbortController | null>(null);
  const liveAbortRef = useRef<AbortController | null>(null);
  const applyBusyRef = useRef(false);
  const dialogOpenRef = useRef(false);
  const applyRef = useRef<() => void>(() => {});

  const [rows, setRows] = useState<Connector[]>([]);
  const [loading, setLoading] = useState(true);
  const [listReady, setListReady] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [maxConnectors, setMaxConnectors] = useState(1);
  const [extraPorts, setExtraPorts] = useState({ min: 0, max: 0 });
  const [applyBusy, setApplyBusy] = useState(false);
  const [discardBusy, setDiscardBusy] = useState(false);
  const [dirty, setDirty] = useState(dirtyRef.current);
  const [baseline, setBaseline] = useState<ConnectorDraft[]>(baselineRef.current);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [lastEventById, setLastEventById] = useState<Record<string, string>>({});
  const [liveStale, setLiveStale] = useState(false);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Connector | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [pendingEdit, setPendingEdit] = useState<Connector | null>(null);
  const [editBusy, setEditBusy] = useState(false);
  const [pendingOff, setPendingOff] = useState<Connector | null>(null);
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [idError, setIdError] = useState('');
  const [name, setName] = useState('');
  const [port, setPort] = useState('');
  const [portError, setPortError] = useState('');
  const [protocols, setProtocols] = useState<ConnectorProtocols>('both');
  const applyBtnRef = useRef<HTMLButtonElement | null>(null);

  rowsRef.current = rows;
  dialogOpenRef.current = !!(pendingDelete || pendingEdit || pendingOff);

  const persistApplied = useCallback((next: ConnectorAppliedState) => {
    baselineRef.current = next.rows;
    dirtyRef.current = next.dirty;
    reloadBlockedRef.current = next.reloadBlocked;
    setBaseline(next.rows);
    setDirty(next.dirty);
    writeStored(next);
  }, []);

  const adoptServer = useCallback(
    (serverRows: Connector[]) => {
      const saved = readStored();
      if (saved?.dirty && saved.rows.length > 0) {
        baselineRef.current = saved.rows;
        dirtyRef.current = true;
        reloadBlockedRef.current = saved.reloadBlocked;
        setBaseline(saved.rows);
        setDirty(true);
        return;
      }
      persistApplied({
        dirty: false,
        reloadBlocked: false,
        rows: toConnectorDrafts(serverRows),
      });
    },
    [persistApplied],
  );

  const markDirty = useCallback(() => {
    persistApplied({
      dirty: true,
      reloadBlocked: reloadBlockedRef.current,
      rows: baselineRef.current,
    });
  }, [persistApplied]);

  const refreshLive = useCallback(async () => {
    liveAbortRef.current?.abort();
    const ac = new AbortController();
    liveAbortRef.current = ac;
    try {
      const stats = await fetchSystemStats({ signal: ac.signal });
      if (liveAbortRef.current !== ac) return;
      const map: Record<string, string> = {};
      for (const row of stats.connectors || []) {
        if (row.id && row.last_event_at) map[row.id] = row.last_event_at;
      }
      setLastEventById(map);
      setLiveStale(false);
    } catch (e) {
      if (liveAbortRef.current !== ac || isAbortError(e)) return;
      setLiveStale(true);
    }
  }, []);

  const load = useCallback(async () => {
    loadAbortRef.current?.abort();
    const ac = new AbortController();
    loadAbortRef.current = ac;
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      ac.abort();
    }, LIST_TIMEOUT_MS);
    setLoading(true);
    try {
      const data = await listConnectors({ signal: ac.signal });
      if (loadAbortRef.current !== ac) return;
      const next = data.connectors || [];
      setRows(next);
      setMaxConnectors(data.max_connectors || 1);
      setExtraPorts(data.extra_ports || { min: 0, max: 0 });
      setLoadError('');
      setListReady(true);
      adoptServer(next);
      await refreshLive();
    } catch (e) {
      if (loadAbortRef.current !== ac) return;
      if (isAbortError(e) && !timedOut) return;
      const msg = timedOut
        ? CONNECTOR_OFFLINE
        : connectorErrorMessage(e, 'Не удалось загрузить коннекторы');
      setLoadError(msg);
      setListReady(false);
      toast(msg, 'error');
    } finally {
      window.clearTimeout(timer);
      if (loadAbortRef.current === ac) {
        loadAbortRef.current = null;
        setLoading(false);
      }
    }
  }, [adoptServer, refreshLive, toast]);

  useEffect(() => {
    document.title = 'ГеоАтлас: Коннекторы';
    void load();
    return () => {
      loadAbortRef.current?.abort();
      loadAbortRef.current = null;
      liveAbortRef.current?.abort();
      liveAbortRef.current = null;
    };
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshLive();
    }, LIVE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [refreshLive]);

  useEffect(() => {
    if (!menuId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuId(null);
    };
    const onPointer = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      const root = document.getElementById(`conn-menu-${menuId}`);
      if (root && !root.contains(target)) setMenuId(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onPointer);
    };
  }, [menuId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
      if (!dirtyRef.current || applyBusyRef.current || dialogOpenRef.current) return;
      e.preventDefault();
      applyRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!listReady || idTouched) return;
    setId(suggestConnectorId(name, rows.map((r) => r.id)));
  }, [name, rows, listReady, idTouched]);

  useEffect(() => {
    if (!listReady || port) return;
    setPort(suggestConnectorPort(rows.map((r) => r.port), extraPorts.min, extraPorts.max));
  }, [listReady, rows, extraPorts.min, extraPorts.max, port]);

  const appliedById = useMemo(() => {
    const map = new Map<string, ConnectorDraft>();
    for (const row of baseline) map.set(row.id, row);
    return map;
  }, [baseline]);

  function focusApplySoon() {
    window.setTimeout(() => applyBtnRef.current?.focus(), 0);
  }

  function resetAddForm() {
    setIdTouched(false);
    setIdError('');
    setPortError('');
    setName('');
    setProtocols('both');
    setPort('');
    setId('');
  }

  async function stageEnabled(connector: Connector, enabled: boolean) {
    setRowBusy(connector.id);
    setRows((prev) => prev.map((row) => (row.id === connector.id ? { ...row, enabled } : row)));
    try {
      await updateConnector(connector.id, { enabled });
      markDirty();
      toast(CONNECTOR_STAGE_TOAST, 'success');
      focusApplySoon();
    } catch (err) {
      setRows((prev) =>
        prev.map((row) => (row.id === connector.id ? { ...row, enabled: connector.enabled } : row)),
      );
      toast(connectorErrorMessage(err, 'Не удалось изменить приём'), 'error');
    } finally {
      setRowBusy(null);
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!listReady || rows.length >= maxConnectors) return;
    const nextId = (id.trim() || suggestConnectorId(name, rows.map((r) => r.id))).trim();
    if (!CONNECTOR_ID_RE.test(nextId)) {
      setIdError(CONNECTOR_ID_ERROR);
      return;
    }
    const portNum = Number(port);
    if (!Number.isFinite(portNum) || portNum <= 0) {
      setPortError('Укажите порт из диапазона.');
      return;
    }
    setIdError('');
    setPortError('');
    try {
      await createConnector({
        id: nextId,
        name: name.trim(),
        port: portNum,
        protocols,
      });
      markDirty();
      toast(CONNECTOR_STAGE_TOAST, 'success');
      resetAddForm();
      focusApplySoon();
      await load();
    } catch (err) {
      const msg = connectorErrorMessage(err, 'Не удалось добавить коннектор');
      if (/порт уже занят|диапазон|привилег|1 до 65535/i.test(msg)) setPortError(msg);
      else if (/ID /i.test(msg) || /зарезервирован/i.test(msg)) setIdError(msg);
      toast(msg, 'error');
    }
  }

  async function onRestart(connector: Connector) {
    setMenuId(null);
    setRowBusy(connector.id);
    try {
      setRows((prev) => prev.map((row) => (row.id === connector.id ? { ...row, enabled: false } : row)));
      await updateConnector(connector.id, { enabled: false });
      setRows((prev) => prev.map((row) => (row.id === connector.id ? { ...row, enabled: true } : row)));
      await updateConnector(connector.id, { enabled: true });
      markDirty();
      toast(CONNECTOR_STAGE_TOAST, 'success');
      focusApplySoon();
    } catch (err) {
      toast(connectorErrorMessage(err, 'Не удалось записать перезапуск'), 'error');
      await load();
    } finally {
      setRowBusy(null);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleteBusy) return;
    setDeleteBusy(true);
    setRowBusy(pendingDelete.id);
    try {
      await deleteConnector(pendingDelete.id);
      markDirty();
      toast(CONNECTOR_STAGE_TOAST, 'success');
      setPendingDelete(null);
      focusApplySoon();
      await load();
    } catch (err) {
      toast(connectorErrorMessage(err, 'Не удалось удалить коннектор'), 'error');
    } finally {
      setDeleteBusy(false);
      setRowBusy(null);
    }
  }

  async function confirmEdit(patch: { name: string; port: number; protocols: ConnectorProtocols }) {
    if (!pendingEdit || editBusy) return;
    setEditBusy(true);
    setRowBusy(pendingEdit.id);
    try {
      const body: Parameters<typeof updateConnector>[1] = {
        name: patch.name,
        protocols: patch.protocols,
      };
      if (!pendingEdit.builtin) body.port = patch.port;
      await updateConnector(pendingEdit.id, body);
      markDirty();
      toast(CONNECTOR_STAGE_TOAST, 'success');
      setPendingEdit(null);
      focusApplySoon();
      await load();
    } catch (err) {
      toast(connectorErrorMessage(err, 'Не удалось изменить коннектор'), 'error');
    } finally {
      setEditBusy(false);
      setRowBusy(null);
    }
  }

  async function onDiscard() {
    if (discardBusy || applyBusyRef.current) return;
    setDiscardBusy(true);
    setMenuId(null);
    try {
      const current = await listConnectors({ signal: AbortSignal.timeout(LIST_TIMEOUT_MS) });
      const server = toConnectorDrafts(current.connectors || []);
      for (const op of connectorRevertPlan(baselineRef.current, server)) {
        if (op.op === 'delete') {
          await deleteConnector(op.id);
        } else if (op.op === 'create') {
          await createConnector({
            id: op.draft.id,
            name: op.draft.name,
            port: op.draft.port,
            protocols: asProtocols(op.draft.protocols),
            enabled: op.draft.enabled,
          });
        } else if (op.patch.name != null || op.patch.port != null || op.patch.protocols != null || op.patch.enabled != null) {
          await updateConnector(op.id, {
            ...(op.patch.name != null ? { name: op.patch.name } : {}),
            ...(op.patch.port != null ? { port: op.patch.port } : {}),
            ...(op.patch.protocols != null ? { protocols: asProtocols(op.patch.protocols) } : {}),
            ...(op.patch.enabled != null ? { enabled: op.patch.enabled } : {}),
          });
        }
      }
      const again = await listConnectors({ signal: AbortSignal.timeout(LIST_TIMEOUT_MS) });
      const next = again.connectors || [];
      setRows(next);
      setMaxConnectors(again.max_connectors || maxConnectors);
      setExtraPorts(again.extra_ports || extraPorts);
      setLoadError('');
      setListReady(true);
      if (reloadBlockedRef.current) {
        persistApplied({
          dirty: true,
          reloadBlocked: true,
          rows: baselineRef.current,
        });
        toast(
          'Список возвращён к последнему применению. Конфиг приёма мог уже быть записан — нажмите «Применить», чтобы синхронизировать порты.',
          'info',
        );
      } else {
        persistApplied({
          dirty: false,
          reloadBlocked: false,
          rows: baselineRef.current,
        });
        toast('Неприменённые изменения отменены', 'success');
      }
    } catch (err) {
      toast(connectorErrorMessage(err, 'Не удалось отменить изменения'), 'error');
    } finally {
      setDiscardBusy(false);
    }
  }

  async function onApply() {
    if (!dirtyRef.current || applyBusyRef.current) return;
    applyBusyRef.current = true;
    setApplyBusy(true);
    try {
      let view: ConnectorApplyView;
      try {
        view = connectorApplyView(await applyConnectors());
      } catch (err) {
        const payload = applyPayloadFromError(err);
        view = payload ? connectorApplyView(payload) : connectorApplyFailure(err);
        if (!payload && reloadBlockedRef.current) {
          view = { ...view, reloadBlocked: true };
        }
      }
      toast(view.message, view.tone === 'success' ? 'success' : 'error');
      if (view.clearDirty) {
        const snap =
          rowsRef.current.length > 0 ? toConnectorDrafts(rowsRef.current) : baselineRef.current;
        persistApplied({ dirty: false, reloadBlocked: false, rows: snap });
        if (rowsRef.current.length === 0) await load();
      } else {
        persistApplied({
          dirty: true,
          reloadBlocked: view.reloadBlocked,
          rows: baselineRef.current,
        });
      }
      await refreshLive();
    } finally {
      applyBusyRef.current = false;
      setApplyBusy(false);
    }
  }

  applyRef.current = () => {
    void onApply();
  };

  const atCap = listReady && rows.length >= maxConnectors;
  const summary = loadError
    ? loadError
    : !listReady
      ? 'Загрузка списка…'
      : connectorSummaryText(rows.length, maxConnectors, extraPorts.min, extraPorts.max);

  return (
    <SettingsLayout title="Коннекторы" plainTitle>
      <div className="page-content-inner narrow">
        <p className="page-lead">
          Порты приёма логов МСЭ. «На приёме» — уже слушает; «В конфиге» — сохранённый список, на
          приём попадает после «Применить». Встроенный порт — 514, UDP+TCP.
        </p>

        <p className="connectors-summary" role="status">
          {summary}
        </p>

        <p className="hint connectors-model-callout" role="note">
          Переключатель «В конфиге» не открывает порт сам — нужен «Применить». События:{' '}
          <Link to="/system?tab=pipeline">Мониторинг → Конвейер</Link>.
        </p>

        <details className="hint-more connectors-help">
          <summary>Как это устроено</summary>
          <ol>
            <li>Добавьте коннектор или измените имя, порт и протоколы.</li>
            <li>Включите приём в конфиге. Выключение спрашивает подтверждение.</li>
            <li>Нажмите «Применить», чтобы открыть или закрыть порты на syslog-ng.</li>
          </ol>
        </details>
        <details className="hint-more connectors-help">
          <summary>Порты в Docker и firewall</summary>
          <p>
            Дополнительные порты задаёт <code>GA_CONNECTOR_EXTRA_PORTS</code>. Диапазон нужно заранее
            опубликовать в Docker Compose. Для firewall: <code>scripts/sync-syslog-firewall.sh</code>{' '}
            или <code>GA_SYSLOG_ALLOW_FROM</code>.
          </p>
        </details>

        {dirty ? (
          <div className="connectors-dirty" role="status">
            <span>Есть неприменённые изменения. Ctrl+Enter или ⌘+Enter применяет их.</span>
            <button
              type="button"
              className="btn"
              disabled={applyBusy || discardBusy}
              onClick={() => void onDiscard()}
            >
              {discardBusy ? 'Возвращаем…' : 'Отменить неприменённое'}
            </button>
            <button
              ref={applyBtnRef}
              type="button"
              className="btn primary"
              disabled={applyBusy || discardBusy}
              title="Записать конфиг приёма и перезагрузить."
              onClick={() => void onApply()}
            >
              {applyBusy ? 'Применение…' : 'Применить'}
            </button>
          </div>
        ) : (
          <p className="connectors-clean" role="status">
            Приём совпадает с сохранённым конфигом.
          </p>
        )}

        {listReady && liveStale ? (
          <p className="connectors-stale" role="status">
            Данные статуса устарели.{' '}
            <button type="button" className="btn ghost sm" onClick={() => void refreshLive()}>
              Обновить
            </button>
          </p>
        ) : null}

        <div className="card connectors-card">
          <div className="table-wrap">
            <table className="connectors-table">
              <thead>
                <tr>
                  <th scope="col">Имя</th>
                  <th scope="col">ID</th>
                  <th scope="col">Порт</th>
                  <th scope="col">Протоколы</th>
                  <th scope="col" title="Уже применённый приём на syslog-ng">
                    На приёме
                  </th>
                  <th scope="col" title="Сохранённый список; действует после «Применить»">
                    В конфиге
                  </th>
                  <th scope="col">
                    <span className="visually-hidden">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading || loadError ? (
                  <TableLoadRows
                    cols={TABLE_COLS}
                    rows={4}
                    loading={loading}
                    error={loadError || undefined}
                    onRetry={() => void load()}
                  />
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={TABLE_COLS} className="empty">
                      <EmptyState
                        compact
                        title="Нет коннекторов"
                        description="Добавьте порт приёма в форме ниже."
                      />
                    </td>
                  </tr>
                ) : (
                  rows.map((connector) => {
                    const busy = rowBusy === connector.id || discardBusy;
                    const applied = appliedById.get(connector.id);
                    const appliedOn = applied?.enabled === true;
                    const eventLabel = lastEventById[connector.id]
                      ? fmtDate(lastEventById[connector.id])
                      : '';
                    const knownEvent = eventLabel && eventLabel !== 'н/д' ? eventLabel : '';
                    const kind = connectorLiveKind(appliedOn, lastEventById[connector.id]);
                    const staged = connector.enabled !== appliedOn;
                    const menuOpen = menuId === connector.id;
                    return (
                      <tr key={connector.id}>
                        <td>
                          <div className="conn-name">
                            <span title={connectorDisplayName(connector)}>
                              {connectorDisplayName(connector)}
                            </span>
                            {connector.builtin ? (
                              <span className="connectors-builtin">Встроенный</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="mono" title={connector.id}>
                          {connector.id}
                        </td>
                        <td className="mono">{connector.port}</td>
                        <td>{connectorProtocolsLabel(connector.protocols)}</td>
                        <td>
                          <span
                            className={`conn-health ${connectorLiveClass(kind)}${liveStale ? ' is-stale' : ''}`}
                            title={connectorEventTitle(kind, knownEvent || undefined)}
                          >
                            <span>{connectorLiveLabel(kind)}</span>
                            {knownEvent ? <span className="conn-health-time">{knownEvent}</span> : null}
                          </span>
                        </td>
                        <td>
                          <label className="conn-receive">
                            <input
                              type="checkbox"
                              checked={connector.enabled}
                              disabled={busy}
                              aria-label={`В конфиге: ${connectorDisplayName(connector)}`}
                              onChange={(e) => {
                                if (e.target.checked) void stageEnabled(connector, true);
                                else setPendingOff(connector);
                              }}
                            />
                            <span>{connector.enabled ? 'вкл' : 'выкл'}</span>
                            {staged ? <span className="conn-receive-pending">не применено</span> : null}
                          </label>
                        </td>
                        <td className="actions">
                          <div
                            className={`connectors-more${menuOpen ? ' is-open' : ''}`}
                            id={`conn-menu-${connector.id}`}
                          >
                            <button
                              type="button"
                              className="btn sm ghost connectors-more-trigger"
                              aria-haspopup="menu"
                              aria-expanded={menuOpen}
                                  aria-label={`Ещё: ${connectorDisplayName(connector)}`}
                              onClick={() => setMenuId(menuOpen ? null : connector.id)}
                            >
                              Ещё
                            </button>
                            {menuOpen ? (
                              <div className="connectors-more-menu" role="menu">
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="connectors-more-item"
                                  disabled={busy}
                                  onClick={() => {
                                    setMenuId(null);
                                    setPendingEdit(connector);
                                  }}
                                >
                                  Изменить…
                                </button>
                                {appliedOn && connector.enabled ? (
                                  <button
                                    type="button"
                                    role="menuitem"
                                    className="connectors-more-item"
                                    disabled={busy}
                                    title={CONNECTOR_RESTART_TITLE}
                                    onClick={() => void onRestart(connector)}
                                  >
                                    {CONNECTOR_RESTART_LABEL}
                                  </button>
                                ) : null}
                                {!connector.builtin ? (
                                  <>
                                    <div className="connectors-more-sep" role="separator" />
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="connectors-more-item is-danger"
                                      disabled={busy}
                                      onClick={() => {
                                        setMenuId(null);
                                        setPendingDelete(connector);
                                      }}
                                    >
                                      Удалить
                                    </button>
                                  </>
                                ) : null}
                              </div>
                            ) : null}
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

        <section className="card connectors-form" aria-labelledby="connector-add-title">
          <h2 id="connector-add-title">Добавить коннектор</h2>
          <form onSubmit={(e) => void onCreate(e)}>
            <fieldset className="connectors-fieldset" disabled={!listReady || atCap}>
              <div className="form-row">
                <div className="field field-name">
                  <label htmlFor="connector-name">Имя</label>
                  <input
                    id="connector-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="МСЭ офис"
                    required
                  />
                </div>
                <div className="field field-port">
                  <label htmlFor="connector-port">Порт</label>
                  <input
                    id="connector-port"
                    value={port}
                    onChange={(e) => {
                      setPort(e.target.value);
                      if (portError) setPortError('');
                    }}
                    type="number"
                    min={extraPorts.min > 0 ? extraPorts.min : 1024}
                    max={extraPorts.max > 0 ? extraPorts.max : 65535}
                    required
                    aria-invalid={portError ? true : undefined}
                  />
                  {extraPorts.min > 0 ? (
                    <span className="field-hint">
                      {extraPorts.min}…{extraPorts.max}
                    </span>
                  ) : (
                    <span className="field-hint">514 занят встроенным; нужен диапазон extra ports</span>
                  )}
                  {portError ? (
                    <span className="field-error" role="alert">
                      {portError}
                    </span>
                  ) : null}
                </div>
                <div className="field field-protocols">
                  <label htmlFor="connector-protocols">Протоколы</label>
                  <select
                    id="connector-protocols"
                    value={protocols}
                    onChange={(e) => setProtocols(asProtocols(e.target.value))}
                  >
                    <option value="both">UDP+TCP</option>
                    <option value="udp">UDP</option>
                    <option value="tcp">TCP</option>
                  </select>
                </div>
                <div className="field field-id">
                  <label htmlFor="connector-id">ID</label>
                  <input
                    id="connector-id"
                    value={id}
                    onChange={(e) => {
                      setIdTouched(true);
                      setId(e.target.value);
                      if (idError) setIdError('');
                    }}
                    placeholder="авто"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={idError ? true : undefined}
                    aria-describedby={idError ? `${idHintId} ${idErrId}` : idHintId}
                  />
                  <span id={idHintId} className="field-hint">
                    {idTouched ? CONNECTOR_ID_HINT : 'Подставляется из имени; можно поправить'}
                  </span>
                  {idError ? (
                    <span id={idErrId} className="field-error" role="alert">
                      {idError}
                    </span>
                  ) : null}
                </div>
                <div className="field field-submit">
                  <span className="field-submit-label" aria-hidden="true">
                    &nbsp;
                  </span>
                  <button type="submit" className="btn" disabled={!listReady || atCap}>
                    Добавить
                  </button>
                </div>
              </div>
            </fieldset>
            {atCap ? <p className="connectors-cap">{connectorCapMessage(maxConnectors)}</p> : null}
          </form>
        </section>
      </div>

      {pendingEdit ? (
        <EditConnectorModal
          connector={pendingEdit}
          busy={editBusy}
          portMin={extraPorts.min}
          portMax={extraPorts.max}
          onClose={() => {
            if (!editBusy) setPendingEdit(null);
          }}
          onSave={(patch) => void confirmEdit(patch)}
        />
      ) : null}

      {pendingDelete ? (
        <DeleteConnectorModal
          connector={pendingDelete}
          busy={deleteBusy}
          onClose={() => {
            if (!deleteBusy) setPendingDelete(null);
          }}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}

      {pendingOff ? (
        <DisableReceptionModal
          connector={pendingOff}
          busy={rowBusy === pendingOff.id}
          onClose={() => {
            if (rowBusy !== pendingOff.id) setPendingOff(null);
          }}
          onConfirm={() => {
            const target = pendingOff;
            setPendingOff(null);
            void stageEnabled(target, false);
          }}
        />
      ) : null}
    </SettingsLayout>
  );
}
