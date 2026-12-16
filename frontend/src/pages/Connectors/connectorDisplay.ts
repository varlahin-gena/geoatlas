export type ConnectorLiveKind = 'on' | 'idle' | 'off';

/** Fresh last_event_at window for health. */
export const CONNECTOR_LIVE_WINDOW_MS = 5 * 60 * 1000;

export const CONNECTOR_ID_RE = /^[a-z][a-z0-9_-]{0,31}$/;

/** Shown under the ID field and reused when the value does not match. */
export const CONNECTOR_ID_HINT =
  'Строчная латинская буква, затем цифры, _ или -. До 32 символов.';

export const CONNECTOR_ID_ERROR = `ID не подходит. ${CONNECTOR_ID_HINT}`;

export const CONNECTOR_OFFLINE = 'Нет связи с сервисом. Повторите запрос.';

export const CONNECTOR_RESTART_LABEL = 'Перезапустить порт';

export const CONNECTOR_RESTART_TITLE =
  'Сработает после «Применить»: порт выключится и снова включится.';

/** Stage toasts stay short — the dirty bar carries the Apply reminder. */
export const CONNECTOR_STAGE_TOAST = 'Сохранено в конфиге. Примените, чтобы открыть порты.';

const CYR_TO_LAT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'i',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

/** Builtin English API name → RU Operate label (id stays `default`). */
export function connectorDisplayName(row: { id: string; name: string; builtin?: boolean }): string {
  const name = (row.name || '').trim();
  if (row.builtin && (row.id === 'default' || /^default\s+syslog$/i.test(name))) {
    return 'Syslog по умолчанию';
  }
  return name || row.id;
}

/** Suggest a free CONNECTOR_ID_RE id from a human name. */
export function suggestConnectorId(name: string, usedIds: Iterable<string>): string {
  const used = new Set([...usedIds].map((id) => id.toLowerCase()));
  let slug = '';
  for (const ch of name.trim().toLowerCase()) {
    if (/[a-z0-9]/.test(ch)) slug += ch;
    else if (CYR_TO_LAT[ch]) slug += CYR_TO_LAT[ch];
    else if (/[\s_-]/.test(ch)) slug += '-';
  }
  slug = slug.replace(/-+/g, '-').replace(/^-+|-+$/g, '');
  if (!slug || !/^[a-z]/.test(slug)) slug = `c-${slug || 'conn'}`.replace(/[^a-z0-9_-]/g, '');
  slug = slug.slice(0, 32);
  if (!CONNECTOR_ID_RE.test(slug)) slug = 'conn';
  if (!used.has(slug)) return slug;
  for (let i = 2; i < 100; i++) {
    const suffix = String(i);
    const base = slug.slice(0, Math.max(1, 32 - suffix.length - 1));
    const candidate = `${base}-${suffix}`;
    if (CONNECTOR_ID_RE.test(candidate) && !used.has(candidate)) return candidate;
  }
  return `c${Date.now().toString(36).slice(-6)}`;
}

/** Next free port in the published extra range, else empty string. */
export function suggestConnectorPort(
  usedPorts: Iterable<number>,
  min: number,
  max: number,
): string {
  if (!(min > 0 && max >= min)) return '';
  const used = new Set([...usedPorts].map((p) => Number(p)).filter((p) => Number.isFinite(p)));
  for (let p = min; p <= max; p++) {
    if (!used.has(p)) return String(p);
  }
  return '';
}

/**
 * Last document that Apply actually reloaded.
 * The API has no pending/applied copy, so the page keeps this in sessionStorage
 * and replays it on «Отменить неприменённое».
 */
export const CONNECTOR_APPLIED_STORAGE_KEY = 'ga.connectors.applied.v1';

export type ConnectorDraft = {
  id: string;
  name: string;
  port: number;
  protocols: string;
  enabled: boolean;
  builtin?: boolean;
};

export type ConnectorAppliedState = {
  dirty: boolean;
  reloadBlocked: boolean;
  rows: ConnectorDraft[];
};

export type ConnectorRevertOp =
  | { op: 'delete'; id: string }
  | { op: 'create'; draft: ConnectorDraft }
  | {
      op: 'patch';
      id: string;
      patch: Partial<Pick<ConnectorDraft, 'name' | 'port' | 'protocols' | 'enabled'>>;
    };

export type ConnectorApplyPayload = {
  ok?: boolean;
  apply?: {
    ok?: boolean;
    reloaded?: boolean;
    reload_error?: string;
  };
};

export type ConnectorApplyView = {
  tone: 'success' | 'error';
  clearDirty: boolean;
  reloadBlocked: boolean;
  message: string;
};

function ruWord(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n));
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export function connectorCountLabel(count: number): string {
  return `${count} ${ruWord(count, 'коннектор', 'коннектора', 'коннекторов')}`;
}

/** Two sentences. Plural follows count. The limit number appears once. */
export function connectorSummaryText(
  count: number,
  max: number,
  extraMin = 0,
  extraMax = 0,
): string {
  const head = `${connectorCountLabel(count)}.`;
  if (extraMin > 0 && extraMax >= extraMin) {
    return `${head} Лимит ${max}, дополнительные порты ${extraMin}…${extraMax}.`;
  }
  return `${head} Лимит ${max}: доступен только порт 514.`;
}

export function connectorCapMessage(max: number): string {
  const word = ruWord(max, 'коннектор', 'коннектора', 'коннекторов');
  return `Достигнут лимит ${max} ${word}. Удалите один или расширьте диапазон портов.`;
}

export function connectorLiveKind(
  enabled: boolean,
  lastEventAt: string | undefined,
  now = Date.now(),
): ConnectorLiveKind {
  if (!enabled) return 'off';
  if (!lastEventAt) return 'idle';
  const t = Date.parse(lastEventAt);
  if (!Number.isFinite(t)) return 'idle';
  return now - t <= CONNECTOR_LIVE_WINDOW_MS ? 'on' : 'idle';
}

export function connectorLiveLabel(kind: ConnectorLiveKind): string {
  if (kind === 'on') return 'Есть события';
  if (kind === 'idle') return 'Нет событий 5 мин';
  return 'Приём выключен';
}

/** Border-not-dot modifier. Not a solid status button. */
export function connectorLiveClass(kind: ConnectorLiveKind): string {
  if (kind === 'on') return 'is-on';
  if (kind === 'idle') return 'is-idle';
  return 'is-off';
}

function connectorLiveTitle(kind: ConnectorLiveKind): string {
  if (kind === 'on') return 'За последние 5 минут были события. Показан уже применённый приём.';
  if (kind === 'idle') return 'Приём включён, но за 5 минут событий не было.';
  return 'В применённом конфиге приём выключен, порт не слушает.';
}

export function connectorEventTitle(kind: ConnectorLiveKind, eventLabel?: string): string {
  const base = connectorLiveTitle(kind);
  if (!eventLabel) return base;
  return `${base} Последнее событие: ${eventLabel}.`;
}

export function connectorProtocolsLabel(raw?: string): string {
  const key = (raw || '').trim().toLowerCase();
  if (key === 'both') return 'UDP+TCP';
  if (key === 'udp') return 'UDP';
  if (key === 'tcp') return 'TCP';
  return raw?.trim() || 'н/д';
}

export function connectorErrorRu(raw?: string): string {
  const msg = (raw || '').trim();
  if (!msg) return '';
  const lower = msg.toLowerCase();
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed') ||
    lower.includes('load failed') ||
    lower.includes('timeout') ||
    lower.includes('timed out')
  ) {
    return CONNECTOR_OFFLINE;
  }
  if (lower.includes('must use port 514') || lower.includes('порт всегда 514')) {
    return 'У встроенного коннектора порт всегда 514.';
  }
  if (lower.includes('cannot be deleted')) {
    return 'Встроенный коннектор удалить нельзя.';
  }
  if (lower.includes('is reserved')) {
    return 'Этот ID зарезервирован. Выберите другой.';
  }
  if (lower.includes('already exists')) {
    return 'Такой ID уже есть. Выберите другой.';
  }
  if (lower.includes('port already used') || lower.includes('used by')) {
    return 'Этот порт уже занят другим коннектором. Укажите свободный из диапазона.';
  }
  if (lower.includes('outside published') || lower.includes('port outside')) {
    return 'Порт вне опубликованного диапазона. Возьмите порт из подсказки под полем.';
  }
  if (lower.includes('privileged')) {
    return 'Кроме 514 можно использовать только порты от 1024. Укажите порт из диапазона.';
  }
  if (lower.includes('port out of range')) {
    return 'Порт должен быть от 1 до 65535.';
  }
  if (lower.includes('protocols must')) {
    return 'Протокол: UDP, TCP или оба.';
  }
  if (lower.includes('id must match')) {
    return CONNECTOR_ID_ERROR;
  }
  if (lower.includes('name is required')) {
    return 'Укажите имя коннектора.';
  }
  if (lower.includes('name too long')) {
    return 'Имя длиннее 128 символов. Сократите его.';
  }
  if (lower.includes('limit reached')) {
    return 'Достигнут лимит коннекторов. Удалите один или расширьте диапазон портов.';
  }
  if (lower.includes('reloader not configured')) {
    return 'Перезагрузка приёма не настроена. Проверьте сервис syslog-ng.';
  }
  if (lower.includes('conf writer not configured') || lower.includes('connectors not configured')) {
    return 'Сервис коннекторов не настроен. Проверьте конфигурацию backend.';
  }
  if (lower.includes('permission denied') || lower.includes('operation not permitted')) {
    return 'Нет прав на запись конфига приёма. Проверьте каталог syslog-ng и повторите.';
  }
  if (lower.includes('apply failed')) {
    return 'Не удалось записать конфиг приёма. Проверьте каталог syslog-ng и повторите.';
  }
  return msg;
}

export function connectorErrorMessage(err: unknown, fallback: string): string {
  const name = err instanceof Error ? err.name : '';
  const raw = err instanceof Error ? err.message : '';
  if (
    name === 'TypeError' ||
    name === 'TimeoutError' ||
    /failed to fetch|networkerror|load failed|network request failed|timeout|timed out/i.test(raw)
  ) {
    return CONNECTOR_OFFLINE;
  }
  return connectorErrorRu(raw) || fallback;
}

export function connectorApplyView(payload: ConnectorApplyPayload | null | undefined): ConnectorApplyView {
  const apply = payload?.apply;
  if (apply?.reloaded && (payload?.ok || apply.ok)) {
    return {
      tone: 'success',
      clearDirty: true,
      reloadBlocked: false,
      message: 'Конфиг применён, приём слушает порты.',
    };
  }
  if (apply) {
    const why = connectorErrorRu(apply.reload_error) || 'Слушатель не подтвердил перезагрузку.';
    return {
      tone: 'error',
      clearDirty: false,
      reloadBlocked: true,
      message: `Конфиг записан, но приём не перезагружен. ${why} Нажмите «Применить» ещё раз.`,
    };
  }
  return {
    tone: 'error',
    clearDirty: false,
    reloadBlocked: false,
    message: 'Не удалось применить конфиг. Повторите запрос.',
  };
}

export function connectorApplyFailure(err: unknown): ConnectorApplyView {
  const reason = connectorErrorMessage(err, 'Повторите запрос.');
  const message = reason.startsWith('Не удалось') ? reason : `Не удалось применить конфиг. ${reason}`;
  return {
    tone: 'error',
    clearDirty: false,
    reloadBlocked: false,
    message,
  };
}

export function toConnectorDrafts(
  rows: Array<Pick<ConnectorDraft, 'id' | 'name' | 'port' | 'protocols' | 'enabled' | 'builtin'>>,
): ConnectorDraft[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    port: row.port,
    protocols: row.protocols,
    enabled: !!row.enabled,
    builtin: !!row.builtin,
  }));
}

export function parseConnectorAppliedState(raw: string | null): ConnectorAppliedState | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<ConnectorAppliedState>;
    if (!data || !Array.isArray(data.rows)) return null;
    return {
      dirty: !!data.dirty,
      reloadBlocked: !!data.reloadBlocked,
      rows: toConnectorDrafts(data.rows),
    };
  } catch {
    return null;
  }
}

/** Ops that put the saved document back to the last reloaded snapshot. Builtin rows are not created or deleted. */
export function connectorRevertPlan(
  baseline: ConnectorDraft[],
  server: ConnectorDraft[],
): ConnectorRevertOp[] {
  const base = new Map(baseline.map((row) => [row.id, row]));
  const have = new Map(server.map((row) => [row.id, row]));
  const ops: ConnectorRevertOp[] = [];
  for (const row of server) {
    if (!base.has(row.id) && !row.builtin) ops.push({ op: 'delete', id: row.id });
  }
  for (const row of baseline) {
    if (!have.has(row.id) && !row.builtin) ops.push({ op: 'create', draft: row });
  }
  for (const row of baseline) {
    const cur = have.get(row.id);
    if (!cur) continue;
    const patch: Partial<Pick<ConnectorDraft, 'name' | 'port' | 'protocols' | 'enabled'>> = {};
    if (cur.name !== row.name) patch.name = row.name;
    if (!cur.builtin && !row.builtin && cur.port !== row.port) patch.port = row.port;
    if (cur.protocols !== row.protocols) patch.protocols = row.protocols;
    if (cur.enabled !== row.enabled) patch.enabled = row.enabled;
    if (Object.keys(patch).length) ops.push({ op: 'patch', id: row.id, patch });
  }
  return ops;
}
