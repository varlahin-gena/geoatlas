import { FormEvent, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { listParseErrors } from '@/api/parseErrors';
import {
  createParser,
  deleteParser,
  dryRunParser,
  listParsers,
  updateParser,
  type ParserItem,
  type ParserKind,
  type ParseDryRunResult,
} from '@/api/parsers';
import { SettingsLayout } from '@/components/SettingsLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { useDirtyNavigationGuard } from '@/hooks/useDirtyNavigationGuard';
import { formatParseCell, parseRowStatus, parseRowStatusLabel } from '../ParserTest/parserTestDisplay';
import {
  applyFieldsJSON,
  applyKind,
  applyTransformsJSON,
  builtinNote,
  commitFieldsJSON,
  commitTransformsJSON,
  compileIdentity,
  compileSpec,
  draftFromItem,
  draftSignature,
  dryRunLead,
  duplicateDraft,
  explainFailure,
  FIELD_DEFS,
  fieldMapOccupied,
  fieldsToJSON,
  isUserGateDraft,
  kindLabel,
  loadFailureText,
  matchSummary,
  newDraft,
  parserMatchesQuery,
  saveConsequence,
  sourceLabel,
  unparsedCountLabel,
  USERGATE_BYTE_HINT,
  transformsToJSON,
  type Draft,
  type FieldErrors,
  type FieldKey,
} from './parsersDisplay';
import './parsers.css';

const DIRTY_LEAVE = 'Есть несохранённые изменения парсера. Уйти без сохранения?';
const KIND_REPLACE = 'Смена типа заменит заполненное сопоставление полей. Продолжить?';
const TABLE_COLS = 7;
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const DRY_COLUMNS = [
  { key: 'src_ip', label: 'Источник' },
  { key: 'dst_ip', label: 'Назначение' },
  { key: 'action', label: 'Действие' },
  { key: 'proto', label: 'Протокол' },
  { key: 'rule', label: 'Правило' },
  { key: 'src_zone', label: 'Зона источника' },
  { key: 'dst_zone', label: 'Зона назначения' },
  { key: 'reason', label: 'Причина' },
] as const;

/** True once parsers.css has painted `.parsers-name` as a block. */
function parsersStylesApplied(): boolean {
  if (typeof document === 'undefined') return true;
  // Imported CSS is not applied in jsdom. The race this guards is a real browser stylesheet.
  if (typeof navigator !== 'undefined' && navigator.userAgent.includes('jsdom')) return true;
  const probe = document.createElement('span');
  probe.className = 'parsers-name';
  document.body.appendChild(probe);
  const applied = getComputedStyle(probe).display === 'block';
  probe.remove();
  return applied;
}

function useParsersStyles(): 'ready' | 'pending' | 'missing' {
  const [state, setState] = useState<'ready' | 'pending' | 'missing'>('pending');
  useLayoutEffect(() => {
    if (parsersStylesApplied()) {
      setState('ready');
      return;
    }
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      if (parsersStylesApplied()) {
        setState('ready');
        window.clearInterval(timer);
      } else if (tries >= 30) {
        setState('missing');
        window.clearInterval(timer);
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, []);
  return state;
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

function FieldError({ children }: { children?: string }) {
  if (!children) return null;
  return (
    <span className="field-error" role="alert">
      {children}
    </span>
  );
}

function DeleteParserDialog({
  item,
  busyAction,
  onClose,
  onDelete,
  onDisable,
}: {
  item: ParserItem;
  busyAction: 'delete' | 'disable' | null;
  onClose: () => void;
  onDelete: () => void;
  onDisable: () => void;
}) {
  const titleId = useId();
  const canDisable = Boolean(item.seed && item.enabled);
  const busy = busyAction != null;
  const dialogRef = useDialogA11y<HTMLDivElement>(
    true,
    () => {
      if (!busy) onClose();
    },
    canDisable ? '#parser-prefer-disable' : '#parser-delete-cancel',
  );
  const lead = item.seed
    ? item.enabled
      ? `Шаблон «${item.name}» после удаления вернётся при перезапуске службы. Чтобы он не разбирал строки, отключите его — это сохраняется.`
      : `Шаблон «${item.name}» уже выключен. Удаление не окончательное: перезапуск службы вернёт заводской парсер.`
    : `Свой парсер «${item.name}» (${item.id}) будет удалён и не вернётся после перезапуска.`;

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
        className="modal parsers-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h3 id={titleId}>Удалить парсер?</h3>
        <p className="parsers-dialog-lead">{lead}</p>
        <div className="modal-actions">
          <button id="parser-delete-cancel" type="button" className="btn" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button type="button" className="btn danger" disabled={busy} onClick={onDelete}>
            {busyAction === 'delete' ? 'Удаление…' : 'Удалить'}
          </button>
          {canDisable ? (
            <button
              id="parser-prefer-disable"
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={onDisable}
            >
              {busyAction === 'disable' ? 'Отключение…' : 'Отключить'}
            </button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function DisableParserDialog({
  item,
  busy,
  onClose,
  onConfirm,
}: {
  item: ParserItem;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const dialogRef = useDialogA11y<HTMLDivElement>(
    true,
    () => {
      if (!busy) onClose();
    },
    '#parser-disable-confirm',
  );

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
        className="modal parsers-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <h3 id={titleId}>Отключить парсер?</h3>
        <p className="parsers-dialog-lead">«{item.name}» перестанет разбирать строки.</p>
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onClose}>
            Отмена
          </button>
          <button
            id="parser-disable-confirm"
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? 'Отключение…' : 'Отключить'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export default function ParsersPage() {
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<ParserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [baseline, setBaseline] = useState('');
  const [isCreate, setIsCreate] = useState(false);
  const [builtinId, setBuiltinId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ParserItem | null>(null);
  const [pendingOff, setPendingOff] = useState<ParserItem | null>(null);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [unparsedCount, setUnparsedCount] = useState<number | null>(null);
  const [listOverflows, setListOverflows] = useState(false);
  const styles = useParsersStyles();
  const tableWrapRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [rowBusy, setRowBusy] = useState<{
    id: string;
    action: 'toggle' | 'delete' | 'disable';
  } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [dryResult, setDryResult] = useState<ParseDryRunResult | null>(null);
  const [dryStamp, setDryStamp] = useState('');
  const checkSeq = useRef(0);
  const loadSeq = useRef(0);
  const deepLinkDone = useRef(false);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await listParsers();
      if (seq !== loadSeq.current) return;
      setItems(res.parsers || []);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      const message = e instanceof Error ? e.message : '';
      setLoadError(loadFailureText(message));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'ГеоАтлас: Парсеры';
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let cancel = false;
    listParseErrors({ limit: 100 })
      .then((res) => {
        if (!cancel) setUnparsedCount((res.errors || []).length);
      })
      .catch(() => {
        if (!cancel) setUnparsedCount(null);
      });
    return () => {
      cancel = true;
    };
  }, [items]);

  useEffect(() => {
    if (!menuId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuId(null);
    };
    const onPointer = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      const root = document.getElementById(`parser-menu-${menuId}`);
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
    const el = tableWrapRef.current;
    if (!el || loading || styles !== 'ready') return;
    const scroller = el.closest('.page-content');
    const measure = () => {
      if (!(scroller instanceof HTMLElement)) {
        const rect = el.getBoundingClientRect();
        setListOverflows(rect.height > 0 && rect.bottom > window.innerHeight + 1);
        return;
      }
      const tableTop =
        el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
      setListOverflows(tableTop + el.offsetHeight > scroller.clientHeight + 1);
    };
    measure();
    window.addEventListener('resize', measure);
    if (typeof ResizeObserver === 'undefined') {
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (scroller instanceof HTMLElement) observer.observe(scroller);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [loading, styles, items, editing, builtinId]);

  const sorted = [...items].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
  const visible = sorted.filter((item) => parserMatchesQuery(item, query));
  const showQuery = listOverflows || query.trim().length > 0;
  const unparsedLabel = unparsedCount == null ? null : unparsedCountLabel(unparsedCount);
  const dirty = editing != null && draftSignature(editing) !== baseline;
  useDirtyNavigationGuard(dirty, DIRTY_LEAVE);
  const editorOpen = editing != null;
  const builtin = builtinId ? sorted.find((item) => item.id === builtinId) : undefined;
  const note = builtin ? builtinNote(builtin.id) : null;

  function leaveOk() {
    return !dirty || window.confirm(DIRTY_LEAVE);
  }

  function openDraft(next: Draft, create: boolean) {
    if (!leaveOk()) return;
    setBuiltinId(null);
    setIsCreate(create);
    setEditing(next);
    setBaseline(draftSignature(next));
    setDryResult(null);
    setDryStamp('');
    setErrors({});
  }

  function openBuiltin(id: string) {
    if (!leaveOk()) return;
    setEditing(null);
    setIsCreate(false);
    setBaseline('');
    setDryResult(null);
    setErrors({});
    setBuiltinId(id);
  }

  useEffect(() => {
    if (loading || deepLinkDone.current) return;
    const want = (searchParams.get('parser') || '').trim();
    if (!want) return;
    deepLinkDone.current = true;
    const item = items.find((p) => p.id === want || p.vendor === want);
    if (!item) {
      toast(`Парсер «${want}» не найден`, 'error');
    } else if (item.editable) {
      setBuiltinId(null);
      setIsCreate(false);
      const next = draftFromItem(item);
      setEditing(next);
      setBaseline(draftSignature(next));
      setDryResult(null);
      setDryStamp('');
      setErrors({});
    } else {
      setEditing(null);
      setIsCreate(false);
      setBaseline('');
      setDryResult(null);
      setErrors({});
      setBuiltinId(item.id);
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('parser');
    setSearchParams(nextParams, { replace: true });
  }, [loading, items, searchParams, setSearchParams, toast]);

  function closeEditor() {
    if (!leaveOk()) return;
    setEditing(null);
    setIsCreate(false);
    setBaseline('');
    setDryResult(null);
    setErrors({});
  }

  function fail(err: unknown, fallback: string) {
    const explained = explainFailure(err, fallback);
    if (explained.fields) setErrors((prev) => ({ ...prev, ...explained.fields }));
    toast(explained.toast, 'error');
  }

  async function setEnabled(item: ParserItem, enabled: boolean) {
    if (!item.editable || rowBusy || item.enabled === enabled) return;
    setRowBusy({ action: 'toggle', id: item.id });
    try {
      await updateParser(item.id, { enabled });
      toast(enabled ? 'Парсер включён' : 'Парсер отключён', 'success');
      setPendingOff(null);
      await load();
    } catch (e) {
      fail(e, 'Не удалось обновить парсер.');
    } finally {
      setRowBusy(null);
    }
  }

  function onToggle(item: ParserItem) {
    if (!item.editable || rowBusy) return;
    if (item.enabled) {
      setPendingOff(item);
      return;
    }
    void setEnabled(item, true);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setRowBusy({ action: 'delete', id: target.id });
    try {
      await deleteParser(target.id);
      toast('Парсер удалён', 'success');
      if (editing?.id === target.id) {
        setEditing(null);
        setBaseline('');
      }
      setPendingDelete(null);
      await load();
    } catch (e) {
      fail(e, 'Не удалось удалить парсер.');
    } finally {
      setRowBusy(null);
    }
  }

  async function confirmDisable() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setRowBusy({ action: 'disable', id: target.id });
    try {
      await updateParser(target.id, { enabled: false });
      toast('Парсер отключён', 'success');
      setPendingDelete(null);
      await load();
    } catch (e) {
      fail(e, 'Не удалось обновить парсер.');
    } finally {
      setRowBusy(null);
    }
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!editing || saving) return;
    const specResult = compileSpec(editing);
    const identity = compileIdentity(editing, isCreate);
    if (!specResult.ok) {
      setErrors({ ...specResult.errors, ...identity.errors });
      toast('Проверьте выделенные поля.', 'error');
      return;
    }
    if (identity.priority == null || Object.keys(identity.errors).length) {
      setErrors(identity.errors);
      toast('Проверьте выделенные поля.', 'error');
      return;
    }
    const id = isCreate ? editing.id.trim() : editing.id;
    const name = editing.name.trim();
    const vendor = editing.vendor.trim() || id;
    setSaving(true);
    setErrors({});
    try {
      if (isCreate) {
        await createParser({
          id,
          name,
          vendor,
          enabled: editing.enabled,
          priority: identity.priority,
          spec: specResult.spec,
        });
        toast('Парсер создан', 'success');
      } else {
        await updateParser(id, {
          name,
          vendor,
          enabled: editing.enabled,
          priority: identity.priority,
          spec: specResult.spec,
        });
        toast('Парсер сохранён', 'success');
      }
      const cleaned = commitTransformsJSON(commitFieldsJSON({ ...editing, id, name, vendor }));
      setEditing(cleaned);
      setBaseline(draftSignature(cleaned));
      setIsCreate(false);
      await load();
    } catch (err) {
      fail(err, 'Не удалось сохранить парсер.');
    } finally {
      setSaving(false);
    }
  }

  async function onDryRun() {
    if (!editing || checking || saving) return;
    const specResult = compileSpec(editing);
    if (!specResult.ok) {
      setErrors(specResult.errors);
      toast('Проверьте выделенные поля.', 'error');
      return;
    }
    const stamp = draftSignature(editing);
    const seq = ++checkSeq.current;
    setChecking(true);
    try {
      const res = await dryRunParser({
        text: editing.samplesText,
        spec: specResult.spec,
        vendor: editing.vendor.trim() || editing.id.trim() || 'dry-run',
        name: editing.name.trim() || 'dry-run',
      });
      if (seq !== checkSeq.current) return;
      setDryResult(res);
      setDryStamp(stamp);
      setErrors({});
    } catch (err) {
      if (seq !== checkSeq.current) return;
      fail(err, 'Не удалось проверить строку.');
    } finally {
      if (seq === checkSeq.current) setChecking(false);
    }
  }

  function onKind(kind: ParserKind) {
    if (!editing || kind === editing.kind) return;
    if (fieldMapOccupied(editing) && !window.confirm(KIND_REPLACE)) return;
    setEditing(applyKind(editing, kind));
    setErrors((prev) => ({ ...prev, kind: undefined, fields: undefined }));
  }

  const toolbar = (
    <>
      <button
        type="button"
        className={editorOpen ? 'btn' : 'btn primary'}
        onClick={() => openDraft(newDraft(), true)}
      >
        Добавить парсер
      </button>
      <button type="button" className="btn" onClick={() => void load()}>
        {loading ? 'Обновление…' : 'Обновить'}
      </button>
    </>
  );

  return (
    <SettingsLayout title="Парсеры" actions={toolbar}>
      <p className="page-lead parsers-lead">
        Какой парсер пробуется раньше, какая строка его включает и что из неё попадёт на карту.
      </p>
      {unparsedLabel ? (
        <p className="parsers-unparsed">
          <Link to="/parse-errors">{unparsedLabel}</Link>
        </p>
      ) : null}

      <details className="hint-more parsers-details">
        <summary>Подробнее</summary>
        <p>
          Меньше число в колонке «Порядок» — раньше парсер пробуется. «Совпадение» показывает, какая
          строка его включает. В редакторе видно, какие ключи лога станут полями карты.
        </p>
        <p>Как добавить свой парсер:</p>
        <ol>
          <li>
            Возьмите одну реальную строку из{' '}
            <Link to="/parse-errors">ошибок парсинга</Link> или с устройства.
          </li>
          <li>
            Нажмите «Добавить парсер». Для CEF укажите имя из заголовка (
            <code>CEF:0|Vendor|…</code>). Для ключ=значение — ключи, которые обязаны быть в строке.
          </li>
          <li>Сопоставьте поля карты с ключами в логе. Источник и назначение обязательны.</li>
          <li>Нажмите «Проверить». Если в итоге есть IP и действие, сохраните.</li>
        </ol>
        <p>
          Cisco ASA и FTD встроены в код: их можно открыть и прочитать, но не изменить. Шаблон после
          удаления вернётся при перезапуске; чтобы он не работал, отключите его. Живой поток смотрите
          в <Link to="/parser-test">тесте парсеров</Link>.
        </p>
      </details>

      {loadError ? (
        <div className="parsers-banner" role="alert">
          <div>
            <strong>Не удалось загрузить список</strong>
            <p>{loadError}</p>
          </div>
          <button type="button" className="btn" disabled={loading} onClick={() => void load()}>
            Повторить
          </button>
        </div>
      ) : null}

      {styles === 'missing' ? (
        <div className="parsers-banner" role="alert">
          <div>
            <strong>Стили страницы не применились</strong>
            <p>Список нельзя читать без оформления. Перезагрузите страницу.</p>
          </div>
          <button type="button" className="btn" onClick={() => window.location.reload()}>
            Перезагрузить
          </button>
        </div>
      ) : null}

      {showQuery ? (
        <label className="parsers-query">
          Имя или совпадение
          <input
            value={query}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      ) : null}

      <div className="card">
        <div ref={tableWrapRef} className="table-wrap table-wrap--dense table-wrap--sticky-col">
          <table className="parsers-table" aria-busy={loading || styles === 'pending' || undefined}>
            <thead>
              <tr>
                <th className="sticky-col" scope="col">
                  Имя
                </th>
                <th scope="col">
                  Порядок
                  <span className="parsers-col-hint">меньше — раньше</span>
                </th>
                <th className="parsers-match" scope="col">
                  Совпадение
                </th>
                <th scope="col">Тип</th>
                <th scope="col">Источник</th>
                <th scope="col">Вкл.</th>
                <th scope="col">
                  <span className="visually-hidden">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {styles === 'missing' ? (
                <tr>
                  <td colSpan={TABLE_COLS} className="empty">
                    <EmptyState
                      compact
                      title="Стили страницы не применились"
                      description="Перезагрузите страницу, чтобы увидеть имена отдельно от идентификаторов."
                    />
                  </td>
                </tr>
              ) : loading || styles === 'pending' ? (
                <TableLoadRows cols={TABLE_COLS} rows={5} loading onRetry={() => void load()} />
              ) : loadError ? (
                <tr>
                  <td colSpan={TABLE_COLS} className="empty">
                    <EmptyState
                      compact
                      title="Список недоступен"
                      description="Исправьте ошибку загрузки и нажмите «Повторить»."
                    />
                  </td>
                </tr>
              ) : sorted.length === 0 ? (
                <tr>
                  <td colSpan={TABLE_COLS} className="empty">
                    <EmptyState
                      compact
                      title="Нет парсеров"
                      description="Нажмите «Добавить парсер» и пройдите шаги из подсказки выше."
                    />
                  </td>
                </tr>
              ) : visible.length === 0 ? (
                <tr>
                  <td colSpan={TABLE_COLS} className="empty">
                    <EmptyState
                      compact
                      title="Ничего не найдено"
                      description="Нет парсера с таким именем или совпадением."
                      action={
                        <button type="button" className="btn" onClick={() => setQuery('')}>
                          Сбросить
                        </button>
                      }
                    />
                  </td>
                </tr>
              ) : (
                visible.map((item) => {
                  const locked = rowBusy?.id === item.id || saving;
                  const open = editorOpen && !isCreate && editing?.id === item.id;
                  return (
                    <tr key={item.id} className={open || builtinId === item.id ? 'is-open' : undefined}>
                      <td className="sticky-col">
                        <span className="parsers-name">{item.name}</span>
                        <span className="parsers-meta">
                          {item.vendor && item.vendor !== item.id ? <span>{item.vendor}</span> : null}
                          <code>{item.id}</code>
                        </span>
                      </td>
                      <td className="mono">{item.priority}</td>
                      <td className="parsers-match">{matchSummary(item)}</td>
                      <td>{kindLabel(item)}</td>
                      <td>
                        <span className="parsers-badge">{sourceLabel(item)}</span>
                      </td>
                      <td>
                        <label className="parsers-receive">
                          <input
                            type="checkbox"
                            className="parsers-check"
                            checked={item.enabled}
                            disabled={!item.editable || locked || rowBusy != null}
                            aria-label={
                              item.editable
                                ? `${item.enabled ? 'В приёме' : 'Выключен'}: ${item.name}`
                                : `Всегда включён: ${item.name}`
                            }
                            onChange={() => onToggle(item)}
                          />
                          <span aria-hidden="true">
                            {item.editable ? (item.enabled ? 'в приёме' : 'выключен') : 'всегда включён'}
                          </span>
                        </label>
                      </td>
                      <td>
                        <div className="parsers-actions">
                          {item.editable ? (
                            <>
                              <button
                                type="button"
                                className="btn"
                                disabled={locked}
                                onClick={() => openDraft(draftFromItem(item), false)}
                              >
                                Редактировать
                              </button>
                              <div
                                className={`parsers-more${menuId === item.id ? ' is-open' : ''}`}
                                id={`parser-menu-${item.id}`}
                              >
                                <button
                                  type="button"
                                  className="btn"
                                  aria-haspopup="menu"
                                  aria-expanded={menuId === item.id}
                                  aria-label={`Ещё: ${item.name}`}
                                  disabled={locked}
                                  onClick={() => setMenuId(menuId === item.id ? null : item.id)}
                                >
                                  Ещё
                                </button>
                                {menuId === item.id ? (
                                  <div className="parsers-more-menu" role="menu">
                                    {item.seed ? (
                                      <button
                                        type="button"
                                        role="menuitem"
                                        className="parsers-more-item"
                                        disabled={locked}
                                        onClick={() => {
                                          setMenuId(null);
                                          openDraft(duplicateDraft(item), true);
                                        }}
                                      >
                                        Дублировать
                                      </button>
                                    ) : null}
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="parsers-more-item is-danger"
                                      disabled={locked}
                                      onClick={() => {
                                        setMenuId(null);
                                        setPendingDelete(item);
                                      }}
                                    >
                                      Удалить
                                    </button>
                                  </div>
                                ) : null}
                              </div>
                            </>
                          ) : (
                            <button type="button" className="btn" onClick={() => openBuiltin(item.id)}>
                              Как разбирает
                            </button>
                          )}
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

      {builtin && note ? (
        <section className="card parsers-editor" aria-labelledby="parser-builtin-title">
          <h2 id="parser-builtin-title">{builtin.name}</h2>
          <p className="parsers-editor-lead">
            Встроенный разбор. Сопоставление задано в коде, здесь его нельзя менять.
          </p>
          <p>{note.recognize}</p>
          <ul>
            {note.maps.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="field-hint">
            Совпадение: {note.match}. {note.orderNote}
          </p>
          <div className="parsers-actions">
            <button type="button" className="btn" onClick={() => setBuiltinId(null)}>
              Закрыть
            </button>
          </div>
        </section>
      ) : null}

      {editing ? (
        <section className="card parsers-editor" aria-labelledby="parser-editor-title">
          <h2 id="parser-editor-title">
            {editing.name.trim() || (isCreate ? 'Новый парсер' : 'Парсер')}
          </h2>
          <p className="parsers-editor-lead">
            Порядок — когда парсер пробуется. Поля — что из строки попадёт на карту.
          </p>
          <form onSubmit={(e) => void onSave(e)}>
            <div className="parsers-identity">
              <fieldset className="parsers-group" disabled={saving}>
                <legend>Какой парсер</legend>
                <div className="parsers-form-grid">
                  <label className="parsers-label">
                    Идентификатор
                    <input
                      value={editing.id}
                      disabled={!isCreate || saving}
                      placeholder="moy-mse"
                      spellCheck={false}
                      autoComplete="off"
                      aria-invalid={errors.id ? true : undefined}
                      onChange={(e) => setEditing({ ...editing, id: e.target.value })}
                    />
                    <span className="field-hint">
                      Строчные латинские буквы, без пробелов. После создания не меняется.
                    </span>
                    <FieldError>{errors.id}</FieldError>
                  </label>
                  <label className="parsers-label">
                    Имя
                    <input
                      value={editing.name}
                      disabled={saving}
                      placeholder="Мой МСЭ"
                      aria-invalid={errors.name ? true : undefined}
                      onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    />
                    <span className="field-hint">Как парсер виден в списке.</span>
                    <FieldError>{errors.name}</FieldError>
                  </label>
                  <label className="parsers-label">
                    Ярлык
                    <input
                      value={editing.vendor}
                      disabled={saving}
                      placeholder="moy-vendor"
                      spellCheck={false}
                      onChange={(e) => setEditing({ ...editing, vendor: e.target.value })}
                    />
                    <span className="field-hint">Короткий код устройства. Это не имя из заголовка CEF.</span>
                  </label>
                </div>
              </fieldset>

              <fieldset className="parsers-group" disabled={saving}>
                <legend>Как пробуется</legend>
                <div className="parsers-form-grid">
                  <label className="parsers-label">
                    Порядок
                    <input
                      inputMode="numeric"
                      value={editing.priorityText}
                      disabled={saving}
                      aria-invalid={errors.priority ? true : undefined}
                      onChange={(e) => setEditing({ ...editing, priorityText: e.target.value })}
                    />
                    <span className="field-hint">
                      Меньше — раньше.
                      {isCreate ? ' Для нового парсера по умолчанию 250.' : ''}
                    </span>
                    <FieldError>{errors.priority}</FieldError>
                  </label>
                  <label className="parsers-label">
                    Тип
                    <select
                      value={editing.kind}
                      disabled={saving}
                      aria-invalid={errors.kind ? true : undefined}
                      onChange={(e) => {
                        const kind = e.target.value;
                        if (kind === 'cef' || kind === 'kv') onKind(kind);
                      }}
                    >
                      {editing.kind === '' ? <option value="">Выберите тип</option> : null}
                      <option value="cef">CEF</option>
                      <option value="kv">Ключ=значение</option>
                    </select>
                    <span className="field-hint">CEF — заголовок CEF:0|…. Ключ=значение — пары вида ключ=значение.</span>
                    <FieldError>{errors.kind}</FieldError>
                  </label>
                  <label className="parsers-check-label">
                    <input
                      type="checkbox"
                      className="parsers-check"
                      checked={editing.enabled}
                      disabled={saving}
                      onChange={(e) => setEditing({ ...editing, enabled: e.target.checked })}
                    />
                    Включён
                  </label>
                </div>
              </fieldset>
            </div>

            <div className="parsers-form-grid">
              {editing.kind === 'kv' ? (
                <label className="parsers-label">
                  Обязательные ключи
                  <input
                    value={editing.requiredKeys}
                    disabled={saving}
                    placeholder="src, dst"
                    spellCheck={false}
                    aria-invalid={errors.requiredKeys ? true : undefined}
                    onChange={(e) => setEditing({ ...editing, requiredKeys: e.target.value })}
                  />
                  <span className="field-hint">Парсер сработает, только если все эти ключи есть в строке.</span>
                  <FieldError>{errors.requiredKeys}</FieldError>
                </label>
              ) : (
                <label className="parsers-label">
                  Имя в заголовке CEF
                  <input
                    value={editing.cefVendor}
                    disabled={saving}
                    placeholder="Usergate"
                    spellCheck={false}
                    aria-invalid={errors.cefVendor ? true : undefined}
                    onChange={(e) => setEditing({ ...editing, cefVendor: e.target.value })}
                  />
                  <span className="field-hint">
                    Точное имя после первой «|». В строке это{' '}
                    <code>CEF:0|{editing.cefVendor.trim() || 'Usergate'}|</code>.
                  </span>
                  <FieldError>{errors.cefVendor}</FieldError>
                </label>
              )}

              <label className="parsers-label">
                Образец строки
                <textarea
                  rows={4}
                  value={editing.samplesText}
                  disabled={saving}
                  spellCheck={false}
                  placeholder="CEF:0|Vendor|Product|… src=… dst=… act=…"
                  onChange={(e) => setEditing({ ...editing, samplesText: e.target.value })}
                />
                <span className="field-hint">
                  По одной строке. Эти же строки сохраняются с парсером и уходят в проверку.
                </span>
              </label>

              <div>
                <div className="parsers-fields">
                  {FIELD_DEFS.map((def) => (
                    <MapField
                      key={def.key}
                      fieldKey={def.key}
                      label={def.label}
                      required={def.key === 'src' || def.key === 'dst'}
                      value={editing.fields[def.key]}
                      disabled={saving}
                      invalid={Boolean(errors.fields) && (def.key === 'src' || def.key === 'dst')}
                      onChange={(value) =>
                        setEditing({
                          ...editing,
                          fields: { ...editing.fields, [def.key]: value },
                          fieldsJSON: null,
                        })
                      }
                    />
                  ))}
                </div>
                <FieldError>{errors.fields}</FieldError>
                {isUserGateDraft(editing) ? <p className="field-hint">{USERGATE_BYTE_HINT}</p> : null}
                <details className="parsers-advanced">
                  <summary>JSON полей</summary>
                  <textarea
                    rows={8}
                    value={editing.fieldsJSON ?? fieldsToJSON(editing.fields)}
                    disabled={saving}
                    spellCheck={false}
                    aria-label="JSON полей"
                    onChange={(e) => {
                      const next = applyFieldsJSON(editing, e.target.value);
                      setEditing(next.draft);
                      setErrors((prev) => ({ ...prev, fields: next.error }));
                    }}
                    onBlur={() => setEditing((cur) => (cur ? commitFieldsJSON(cur) : cur))}
                  />
                </details>
              </div>

              <label className="parsers-label">
                Единица времени
                <select
                  value={editing.transforms.timeUnit}
                  disabled={saving || editing.transformsJSON != null}
                  onChange={(e) => {
                    const timeUnit = e.target.value;
                    if (timeUnit !== '' && timeUnit !== 'auto' && timeUnit !== 's' && timeUnit !== 'ms') return;
                    setEditing({
                      ...editing,
                      transforms: { ...editing.transforms, timeUnit },
                      transformsJSON: null,
                    });
                  }}
                >
                  <option value="">не задана</option>
                  <option value="auto">авто</option>
                  <option value="s">секунды</option>
                  <option value="ms">миллисекунды</option>
                </select>
                <span className="field-hint">Как читать метку времени в строке.</span>
              </label>

              <details className="parsers-advanced">
                <summary>Тонкая настройка</summary>
                <div className="parsers-thin">
                  <label className="parsers-check-label">
                    <input
                      type="checkbox"
                      className="parsers-check"
                      checked={editing.transforms.protoMapNumber}
                      disabled={saving || editing.transformsJSON != null}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          transforms: { ...editing.transforms, protoMapNumber: e.target.checked },
                          transformsJSON: null,
                        })
                      }
                    />
                    Номер протокола переводить в имя
                  </label>
                  <label className="parsers-check-label">
                    <input
                      type="checkbox"
                      className="parsers-check"
                      checked={editing.transforms.skipUndefinedZones}
                      disabled={saving || editing.transformsJSON != null}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          transforms: { ...editing.transforms, skipUndefinedZones: e.target.checked },
                          transformsJSON: null,
                        })
                      }
                    />
                    Не брать зону Undefined
                  </label>
                  <label className="parsers-label">
                    Запасные ключи зоны источника
                    <input
                      value={editing.transforms.srcZoneFallback}
                      disabled={saving || editing.transformsJSON != null}
                      spellCheck={false}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          transforms: { ...editing.transforms, srcZoneFallback: e.target.value },
                          transformsJSON: null,
                        })
                      }
                    />
                    <span className="field-hint">Через запятую, если основного поля зоны нет.</span>
                  </label>
                  <label className="parsers-label">
                    Запасные ключи зоны назначения
                    <input
                      value={editing.transforms.dstZoneFallback}
                      disabled={saving || editing.transformsJSON != null}
                      spellCheck={false}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          transforms: { ...editing.transforms, dstZoneFallback: e.target.value },
                          transformsJSON: null,
                        })
                      }
                    />
                  </label>
                  <label className="parsers-label">
                    Ключ имени правила
                    <input
                      value={editing.transforms.ruleJoinPrimary}
                      disabled={saving || editing.transformsJSON != null}
                      spellCheck={false}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          transforms: { ...editing.transforms, ruleJoinPrimary: e.target.value },
                          transformsJSON: null,
                        })
                      }
                    />
                  </label>
                  <label className="parsers-label">
                    Ключ номера политики
                    <input
                      value={editing.transforms.ruleJoinPolicy}
                      disabled={saving || editing.transformsJSON != null}
                      spellCheck={false}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          transforms: { ...editing.transforms, ruleJoinPolicy: e.target.value },
                          transformsJSON: null,
                        })
                      }
                    />
                  </label>
                  <FieldError>{errors.transforms}</FieldError>
                  <details className="parsers-advanced">
                    <summary>JSON тонкой настройки</summary>
                    <textarea
                      rows={6}
                      value={editing.transformsJSON ?? transformsToJSON(editing.transforms)}
                      disabled={saving}
                      spellCheck={false}
                      aria-label="JSON тонкой настройки"
                      onChange={(e) => {
                        const next = applyTransformsJSON(editing, e.target.value);
                        setEditing(next.draft);
                        setErrors((prev) => ({ ...prev, transforms: next.error }));
                      }}
                      onBlur={() => setEditing((cur) => (cur ? commitTransformsJSON(cur) : cur))}
                    />
                  </details>
                </div>
              </details>

              <div className="parsers-dry-run">
                <h3>Проверка</h3>
                <button
                  type="button"
                  className="btn parsers-check-btn"
                  disabled={saving || checking || !editing.samplesText.trim()}
                  onClick={() => void onDryRun()}
                >
                  {checking ? 'Проверка…' : 'Проверить'}
                </button>
                {dryResult ? (
                  <>
                    <p className="parsers-outcome" role="status">
                      {dryRunLead(dryResult)}
                    </p>
                    {dryStamp !== draftSignature(editing) ? (
                      <p className="field-hint">Проверка была до последних правок.</p>
                    ) : null}
                    <div className="table-wrap">
                      <table className="parsers-table">
                        <thead>
                          <tr>
                            <th scope="col">Статус</th>
                            {DRY_COLUMNS.map((col) => (
                              <th key={col.key} scope="col">
                                {col.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {(dryResult.results ?? []).length === 0 ? (
                            <tr>
                              <td colSpan={DRY_COLUMNS.length + 1} className="empty">
                                Нет строк
                              </td>
                            </tr>
                          ) : (
                            (dryResult.results ?? []).map((row) => {
                              const status = parseRowStatus(row);
                              return (
                                <tr key={row.n}>
                                  <td>
                                    <span className={`parsers-status is-${status}`}>
                                      {parseRowStatusLabel(status)}
                                    </span>
                                  </td>
                                  {DRY_COLUMNS.map((col) => (
                                    <td key={col.key} className={col.key.endsWith('ip') ? 'mono' : undefined}>
                                      {formatParseCell(row[col.key])}
                                    </td>
                                  ))}
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                    <details className="parsers-advanced">
                      <summary>Ответ JSON</summary>
                      <pre>{JSON.stringify(dryResult, null, 2)}</pre>
                    </details>
                  </>
                ) : null}
              </div>

              <div className="parsers-savebar">
                <p className="parsers-save-note">{saveConsequence(editing.enabled)}</p>
                <button type="submit" className="btn primary" disabled={saving}>
                  {saving ? 'Сохранение…' : 'Сохранить'}
                </button>
                <button type="button" className="btn" disabled={saving} onClick={closeEditor}>
                  Закрыть
                </button>
              </div>
            </div>
          </form>
        </section>
      ) : null}

      {pendingDelete ? (
        <DeleteParserDialog
          item={pendingDelete}
          busyAction={
            rowBusy?.id === pendingDelete.id &&
            (rowBusy.action === 'delete' || rowBusy.action === 'disable')
              ? rowBusy.action
              : null
          }
          onClose={() => {
            if (rowBusy?.id === pendingDelete.id) return;
            setPendingDelete(null);
          }}
          onDelete={() => void confirmDelete()}
          onDisable={() => void confirmDisable()}
        />
      ) : null}

      {pendingOff ? (
        <DisableParserDialog
          item={pendingOff}
          busy={rowBusy?.id === pendingOff.id && rowBusy.action === 'toggle'}
          onClose={() => {
            if (rowBusy?.id === pendingOff.id) return;
            setPendingOff(null);
          }}
          onConfirm={() => void setEnabled(pendingOff, false)}
        />
      ) : null}
    </SettingsLayout>
  );
}

function MapField({
  fieldKey,
  label,
  required,
  value,
  disabled,
  invalid,
  onChange,
}: {
  fieldKey: FieldKey;
  label: string;
  required?: boolean;
  value: string;
  disabled: boolean;
  invalid: boolean;
  onChange: (value: string) => void;
}) {
  const id = `parser-field-${fieldKey}`;
  return (
    <div className="parsers-field-row">
      <label htmlFor={id}>
        {label}
        {required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <input
        id={id}
        value={value}
        disabled={disabled}
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
