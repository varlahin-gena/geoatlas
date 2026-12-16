import type {
  ParseDryRunResult,
  ParseDryRunRow,
  ParserItem,
  ParserKind,
  ParserSpec,
} from '@/api/parsers';
import { formatParseCell, parseRowStatus } from '../ParserTest/parserTestDisplay';

export const CREATE_PRIORITY = '250';

export const FIELD_DEFS = [
  { key: 'src', label: 'Источник', required: true },
  { key: 'dst', label: 'Назначение', required: true },
  { key: 'spt', label: 'Порт источника' },
  { key: 'dpt', label: 'Порт назначения' },
  { key: 'act', label: 'Действие' },
  { key: 'proto', label: 'Протокол' },
  { key: 'rule', label: 'Имя правила' },
  { key: 'src_zone', label: 'Зона источника' },
  { key: 'dst_zone', label: 'Зона назначения' },
  { key: 'src_country', label: 'Страна источника' },
  { key: 'dst_country', label: 'Страна назначения' },
  { key: 'bytes_sent', label: 'Байты исходящие' },
  { key: 'bytes_recv', label: 'Байты входящие' },
  { key: 'packets_sent', label: 'Пакеты исходящие' },
  { key: 'packets_recv', label: 'Пакеты входящие' },
  { key: 'time', label: 'Время' },
] as const;

export type FieldKey = (typeof FIELD_DEFS)[number]['key'];

type TimeUnit = '' | 'auto' | 's' | 'ms';

export type TransformsDraft = {
  timeUnit: TimeUnit;
  protoMapNumber: boolean;
  skipUndefinedZones: boolean;
  srcZoneFallback: string;
  dstZoneFallback: string;
  ruleJoinPrimary: string;
  ruleJoinPolicy: string;
};

export type Draft = {
  id: string;
  name: string;
  vendor: string;
  enabled: boolean;
  priorityText: string;
  kind: ParserKind | '';
  cefVendor: string;
  requiredKeys: string;
  fields: Record<FieldKey, string>;
  /** Raw advanced JSON. Null means the field rows are the source. */
  fieldsJSON: string | null;
  transforms: TransformsDraft;
  transformsJSON: string | null;
  samplesText: string;
};

export type FieldErrors = Partial<
  Record<
    'id' | 'name' | 'priority' | 'kind' | 'cefVendor' | 'requiredKeys' | 'fields' | 'transforms',
    string
  >
>;

const CEF_PRESET: Partial<Record<FieldKey, string>> = {
  src: 'src',
  dst: 'dst',
  spt: 'spt',
  dpt: 'dpt',
  act: 'act',
  proto: 'proto',
};

const KV_PRESET: Partial<Record<FieldKey, string>> = { ...CEF_PRESET, rule: 'rule' };

const BUILTIN_NOTES: Record<string, BuiltinNote> = {
  'cisco-asa': {
    match: '%ASA-',
    recognize:
      'Узнаёт строки syslog с меткой %ASA-. Служебные сообщения без двух IPv4 пропускаются и не считаются ошибкой разбора.',
    maps: [
      'Соединения TCP, UDP, GRE и ICMP (коды 302013–302021): IP, порты, протокол, действие разрешено (allow)',
      'Отказы и разрешения ACL (106023, 106100, 106001, 106015 и соседние): действие разрешено (allow) или запрещено (deny) и имя списка, если оно есть в строке',
      'Зоны — имена интерфейсов из текста (inside, outside)',
    ],
    orderNote: 'Порядок 310, его нельзя изменить.',
  },
  'cisco-ftd': {
    match: '%FTD-',
    recognize:
      'Узнаёт строки с меткой %FTD-: событие соединения (SrcIP, AccessControlRuleAction), отказ ICMP 313009 или те же коды Lina, что у ASA.',
    maps: [
      'IP источника и назначения (SrcIP, DstIP), порты',
      'Зоны входа и выхода',
      'Действие правила доступа и его имя',
      'Байты и пакеты, если они есть в строке',
    ],
    orderNote: 'Порядок 300, его нельзя изменить.',
  },
};

export type BuiltinNote = {
  match: string;
  recognize: string;
  maps: string[];
  orderNote: string;
};

function blankFields(): Record<FieldKey, string> {
  const fields = {} as Record<FieldKey, string>;
  for (const def of FIELD_DEFS) fields[def.key] = '';
  return fields;
}

function defaultFields(kind: ParserKind): Record<FieldKey, string> {
  const preset = kind === 'kv' ? KV_PRESET : CEF_PRESET;
  const fields = blankFields();
  for (const def of FIELD_DEFS) fields[def.key] = preset[def.key] ?? '';
  return fields;
}

function blankTransforms(): TransformsDraft {
  return {
    timeUnit: '',
    protoMapNumber: false,
    skipUndefinedZones: false,
    srcZoneFallback: '',
    dstZoneFallback: '',
    ruleJoinPrimary: '',
    ruleJoinPolicy: '',
  };
}

export function newDraft(): Draft {
  return {
    id: '',
    name: '',
    vendor: '',
    enabled: true,
    priorityText: CREATE_PRIORITY,
    kind: 'cef',
    cefVendor: '',
    requiredKeys: 'src,dst',
    fields: defaultFields('cef'),
    fieldsJSON: null,
    transforms: { ...blankTransforms(), timeUnit: 'auto' },
    transformsJSON: null,
    samplesText: '',
  };
}

function splitComma(raw: string): string[] {
  return raw
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function splitLines(raw: string): string[] {
  return raw
    .split('\n')
    .map((part) => part.trim())
    .filter(Boolean);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function fieldsToJSON(fields: Record<FieldKey, string>): string {
  const out: Record<string, string> = {};
  for (const def of FIELD_DEFS) {
    const value = fields[def.key].trim();
    if (value) out[def.key] = value;
  }
  return JSON.stringify(out, null, 2);
}

export function parseFieldsJSON(
  raw: string,
): { ok: true; fields: Record<FieldKey, string> } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(raw.trim() ? raw : '{}');
  } catch {
    return { ok: false, error: 'Не удалось прочитать JSON полей.' };
  }
  if (data == null || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'Поля должны быть объектом JSON.' };
  }
  const fields = blankFields();
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (!FIELD_DEFS.some((def) => def.key === key)) {
      return { ok: false, error: `Неизвестное поле «${key}». Сопоставление только для полей карты.` };
    }
    if (typeof value !== 'string') {
      return { ok: false, error: `Поле «${key}» должно быть строкой — ключом в логе.` };
    }
    fields[key as FieldKey] = value;
  }
  return { ok: true, fields };
}

export function applyFieldsJSON(draft: Draft, raw: string): { draft: Draft; error?: string } {
  const parsed = parseFieldsJSON(raw);
  if (!parsed.ok) return { draft: { ...draft, fieldsJSON: raw }, error: parsed.error };
  return { draft: { ...draft, fields: parsed.fields, fieldsJSON: raw } };
}

export function commitFieldsJSON(draft: Draft): Draft {
  if (draft.fieldsJSON == null) return draft;
  const parsed = parseFieldsJSON(draft.fieldsJSON);
  if (!parsed.ok) return draft;
  return { ...draft, fields: parsed.fields, fieldsJSON: null };
}

function parseTransformsJSON(
  raw: string,
): { ok: true; transforms: TransformsDraft } | { ok: false; error: string } {
  let data: unknown;
  try {
    data = JSON.parse(raw.trim() ? raw : '{}');
  } catch {
    return { ok: false, error: 'Не удалось прочитать JSON тонкой настройки.' };
  }
  if (data == null || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'Тонкая настройка должна быть объектом JSON.' };
  }
  const transforms = blankTransforms();
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    switch (key) {
      case 'proto_map_number':
        if (typeof value !== 'boolean') {
          return { ok: false, error: '«proto_map_number» должен быть логическим значением.' };
        }
        transforms.protoMapNumber = value;
        break;
      case 'skip_undefined_zones':
        if (typeof value !== 'boolean') {
          return { ok: false, error: '«skip_undefined_zones» должен быть логическим значением.' };
        }
        transforms.skipUndefinedZones = value;
        break;
      case 'time_unit':
        if (value !== 'auto' && value !== 's' && value !== 'ms') {
          return { ok: false, error: 'Единица времени: авто, секунды или миллисекунды.' };
        }
        transforms.timeUnit = value;
        break;
      case 'src_zone_fallback':
        if (!isStringArray(value)) {
          return { ok: false, error: 'Запасные зоны источника — список строк.' };
        }
        transforms.srcZoneFallback = value.join(', ');
        break;
      case 'dst_zone_fallback':
        if (!isStringArray(value)) {
          return { ok: false, error: 'Запасные зоны назначения — список строк.' };
        }
        transforms.dstZoneFallback = value.join(', ');
        break;
      case 'rule_join': {
        if (value == null || typeof value !== 'object' || Array.isArray(value)) {
          return { ok: false, error: 'Склейка имени правила должна быть объектом.' };
        }
        const join = value as Record<string, unknown>;
        for (const joinKey of Object.keys(join)) {
          if (joinKey !== 'primary' && joinKey !== 'policy') {
            return { ok: false, error: `Неизвестный параметр склейки «${joinKey}».` };
          }
        }
        if (join.primary != null && typeof join.primary !== 'string') {
          return { ok: false, error: 'Ключ имени правила должен быть строкой.' };
        }
        if (join.policy != null && typeof join.policy !== 'string') {
          return { ok: false, error: 'Ключ номера политики должен быть строкой.' };
        }
        transforms.ruleJoinPrimary = typeof join.primary === 'string' ? join.primary : '';
        transforms.ruleJoinPolicy = typeof join.policy === 'string' ? join.policy : '';
        break;
      }
      default:
        return { ok: false, error: `Неизвестный параметр «${key}».` };
    }
  }
  return { ok: true, transforms };
}

function transformsPayload(transforms: TransformsDraft): NonNullable<ParserSpec['transforms']> {
  const out: NonNullable<ParserSpec['transforms']> = {};
  if (transforms.timeUnit) out.time_unit = transforms.timeUnit;
  if (transforms.protoMapNumber) out.proto_map_number = true;
  if (transforms.skipUndefinedZones) out.skip_undefined_zones = true;
  const src = splitComma(transforms.srcZoneFallback);
  const dst = splitComma(transforms.dstZoneFallback);
  if (src.length) out.src_zone_fallback = src;
  if (dst.length) out.dst_zone_fallback = dst;
  const primary = transforms.ruleJoinPrimary.trim();
  const policy = transforms.ruleJoinPolicy.trim();
  if (primary || policy) {
    out.rule_join = {
      ...(primary ? { primary } : {}),
      ...(policy ? { policy } : {}),
    };
  }
  return out;
}

export function transformsToJSON(transforms: TransformsDraft): string {
  return JSON.stringify(transformsPayload(transforms), null, 2);
}

export function applyTransformsJSON(draft: Draft, raw: string): { draft: Draft; error?: string } {
  const parsed = parseTransformsJSON(raw);
  if (!parsed.ok) return { draft: { ...draft, transformsJSON: raw }, error: parsed.error };
  return { draft: { ...draft, transforms: parsed.transforms, transformsJSON: raw } };
}

export function commitTransformsJSON(draft: Draft): Draft {
  if (draft.transformsJSON == null) return draft;
  const parsed = parseTransformsJSON(draft.transformsJSON);
  if (!parsed.ok) return draft;
  return { ...draft, transforms: parsed.transforms, transformsJSON: null };
}

function fieldsFromSpec(raw: ParserSpec['fields'] | undefined): Record<FieldKey, string> {
  const fields = blankFields();
  if (!raw) return fields;
  for (const def of FIELD_DEFS) {
    const value = raw[def.key];
    if (typeof value === 'string') fields[def.key] = value;
  }
  return fields;
}

export function draftFromItem(item: ParserItem): Draft {
  const spec = item.spec;
  const kind: ParserKind | '' = spec?.kind === 'cef' || spec?.kind === 'kv' ? spec.kind : '';
  const parsedTransforms = parseTransformsJSON(JSON.stringify(spec?.transforms ?? {}));
  return {
    id: item.id,
    name: item.name,
    vendor: item.vendor,
    enabled: item.enabled,
    priorityText: Number.isFinite(item.priority) ? String(item.priority) : '',
    kind,
    cefVendor: spec?.match?.cef_vendor ?? '',
    requiredKeys: (spec?.match?.required_keys ?? []).join(','),
    fields: fieldsFromSpec(spec?.fields),
    fieldsJSON: null,
    transforms: parsedTransforms.ok ? parsedTransforms.transforms : blankTransforms(),
    transformsJSON: parsedTransforms.ok ? null : JSON.stringify(spec?.transforms ?? {}, null, 2),
    samplesText: (spec?.samples ?? []).join('\n'),
  };
}

export function duplicateDraft(item: ParserItem): Draft {
  const draft = draftFromItem(item);
  return {
    ...draft,
    id: item.id ? `${item.id}-copy` : '',
    name: item.name ? `${item.name} (копия)` : 'Копия',
  };
}

export function draftSignature(draft: Draft): string {
  return JSON.stringify({
    id: draft.id,
    name: draft.name,
    vendor: draft.vendor,
    enabled: draft.enabled,
    priorityText: draft.priorityText,
    kind: draft.kind,
    cefVendor: draft.cefVendor,
    requiredKeys: draft.requiredKeys,
    fields: draft.fields,
    fieldsJSON: draft.fieldsJSON,
    transforms: draft.transforms,
    transformsJSON: draft.transformsJSON,
    samplesText: draft.samplesText,
  });
}

export function fieldMapOccupied(draft: Pick<Draft, 'fields' | 'fieldsJSON'>): boolean {
  if (FIELD_DEFS.some((def) => draft.fields[def.key].trim() !== '')) return true;
  if (draft.fieldsJSON == null) return false;
  const text = draft.fieldsJSON.trim();
  if (!text || text === '{}') return false;
  const parsed = parseFieldsJSON(text);
  if (!parsed.ok) return true;
  return FIELD_DEFS.some((def) => parsed.fields[def.key].trim() !== '');
}

export function applyKind(draft: Draft, kind: ParserKind): Draft {
  return { ...draft, kind, fields: defaultFields(kind), fieldsJSON: null };
}

export function parserMatchesQuery(
  item: Pick<ParserItem, 'id' | 'name' | 'vendor' | 'source' | 'spec' | 'kind'>,
  query: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [item.name, item.id, item.vendor, matchSummary(item)].join('\n').toLowerCase().includes(q);
}

/** Russian count for the parse-error link. 100+ is shown as 99+, matching the nav badge cap. */
export function unparsedCountLabel(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  const capped = count >= 100;
  const n = capped ? 99 : Math.floor(count);
  const noun = ruNoun(n, 'строка', 'строки', 'строк');
  const tail = n % 10 === 1 && n % 100 !== 11 ? 'не разобрана' : 'не разобраны';
  return `${capped ? '99+' : String(n)} ${noun} ${tail}`;
}

function ruNoun(n: number, one: string, few: string, many: string): string {
  const n10 = Math.abs(n) % 10;
  const n100 = Math.abs(n) % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

export function isUserGateDraft(draft: { vendor: string; cefVendor: string }): boolean {
  return /usergate/i.test(draft.vendor) || /usergate/i.test(draft.cefVendor);
}

export const USERGATE_BYTE_HINT =
  'У UserGate ключ in — байты от источника к назначению, out — в обратную сторону. Подписи полей это уже учитывают.';

export function matchSummary(item: Pick<ParserItem, 'id' | 'source' | 'spec' | 'kind'>): string {
  if (item.id === 'cisco-ftd') return '%FTD-';
  if (item.id === 'cisco-asa') return '%ASA-';
  if (item.source === 'builtin') return 'встроенный разбор';
  const spec = item.spec;
  if (spec?.kind === 'cef' || item.kind === 'cef') {
    const vendor = spec?.match?.cef_vendor?.trim();
    return vendor ? `CEF: ${vendor}` : 'CEF: не задан';
  }
  if (spec?.kind === 'kv' || item.kind === 'kv') {
    const keys = (spec?.match?.required_keys ?? []).map((key) => key.trim()).filter(Boolean);
    return keys.length ? `ключи: ${keys.join(', ')}` : 'ключи не заданы';
  }
  return 'тип не задан';
}

export function kindLabel(item: Pick<ParserItem, 'source' | 'kind' | 'spec'>): string {
  if (item.source === 'builtin') return 'Встроенный';
  const kind = item.kind || item.spec?.kind;
  if (kind === 'cef') return 'CEF';
  if (kind === 'kv') return 'Ключ=значение';
  return 'Не задан';
}

export function sourceLabel(item: Pick<ParserItem, 'source' | 'seed'>): string {
  if (item.source === 'builtin') return 'встроенный';
  if (item.seed) return 'шаблон';
  return 'свой';
}

export function builtinNote(id: string): BuiltinNote | null {
  return BUILTIN_NOTES[id] ?? null;
}

export function dryRunSentence(row: ParseDryRunRow): string {
  const status = parseRowStatus(row);
  if (status === 'skipped') return 'Пропущено: строка не про трафик.';
  if (status !== 'parsed') {
    const reason = row.reason?.trim();
    return reason ? `Не разобрано: ${reason}` : 'Не разобрано: поля карты не извлечены.';
  }
  const parts = [
    `источник ${formatParseCell(row.src_ip)}`,
    `назначение ${formatParseCell(row.dst_ip)}`,
    `действие ${formatParseCell(row.action)}`,
  ];
  if (row.src_zone?.trim() || row.dst_zone?.trim()) {
    parts.push(`зоны ${formatParseCell(row.src_zone)} → ${formatParseCell(row.dst_zone)}`);
  }
  if (row.rule?.trim()) parts.push(`правило ${row.rule.trim()}`);
  return `Разобрано: ${parts.join(', ')}.`;
}

export function dryRunLead(result: ParseDryRunResult): string {
  const rows = result.results ?? [];
  if (rows.length === 0) return 'Нет строк для разбора.';
  if (rows.length === 1) return dryRunSentence(rows[0]);
  const parsed = result.parsed ?? rows.filter((row) => row.parsed).length;
  const received = result.received ?? rows.length;
  return `Разобрано ${parsed} из ${received}.`;
}

export function saveConsequence(enabled: boolean): string {
  if (!enabled) {
    return 'Парсер сохранится выключенным и не будет разбирать строки, пока его не включат. Перезапуск не нужен.';
  }
  return 'После сохранения парсер сразу участвует в приёме логов. Перезапуск не нужен.';
}

export function loadFailureText(message: string): string {
  if (message === 'internal server error') {
    return 'Не удалось загрузить парсеры. Убедитесь, что таблица parser_rules создана, затем обновите страницу.';
  }
  if (!message || message === 'Failed to fetch' || message === 'Load failed') {
    return 'Не удалось загрузить парсеры. Проверьте сеть и повторите.';
  }
  return message;
}

export function apiFieldErrors(message: string): FieldErrors | null {
  const text = message.toLowerCase();
  if (!text) return null;
  if (text.includes('cef_vendor')) return { cefVendor: 'Укажите имя из заголовка CEF.' };
  if (text.includes('required_keys')) return { requiredKeys: 'Укажите хотя бы один обязательный ключ.' };
  if (text.includes('fields.src') || text.includes('fields.dst')) {
    return { fields: 'Укажите ключи источника и назначения.' };
  }
  if (text.includes('unknown kind')) return { kind: 'Неизвестный тип. Доступны CEF и ключ=значение.' };
  if (text.includes('time_unit')) return { transforms: 'Единица времени: авто, секунды или миллисекунды.' };
  if (text.includes('already exists')) return { id: 'Парсер с таким идентификатором уже есть.' };
  if (text.includes('reserved for built-in') || text.includes('built-in')) {
    return { id: 'Этот идентификатор занят встроенным парсером.' };
  }
  if (text.includes('id must not') || text.includes('id is required')) {
    return {
      id: 'Укажите идентификатор: строчные латинские буквы, цифры, дефис или подчёркивание.',
    };
  }
  if (text.includes('name is required')) return { name: 'Укажите имя парсера.' };
  if (text.includes('json') || text.includes('invalid character') || text.includes('cannot unmarshal')) {
    return { fields: 'Не удалось прочитать JSON.' };
  }
  return null;
}

function userFacingError(message: string, fallback: string): string {
  const text = message.trim();
  if (!text) return fallback;
  if (/[А-Яа-яЁё]/.test(text)) return text;
  return fallback;
}

export function explainFailure(
  err: unknown,
  fallback: string,
): { fields: FieldErrors | null; toast: string } {
  const message = err instanceof Error ? err.message : '';
  const fields = apiFieldErrors(message);
  if (fields) return { fields, toast: 'Проверьте выделенные поля.' };
  return { fields: null, toast: userFacingError(message, fallback) };
}

function resolveFields(draft: Draft, errors: FieldErrors): Record<FieldKey, string> | null {
  if (draft.fieldsJSON == null) return draft.fields;
  const parsed = parseFieldsJSON(draft.fieldsJSON);
  if (!parsed.ok) {
    errors.fields = parsed.error;
    return null;
  }
  return parsed.fields;
}

function resolveTransforms(draft: Draft, errors: FieldErrors): TransformsDraft | null {
  if (draft.transformsJSON == null) return draft.transforms;
  const parsed = parseTransformsJSON(draft.transformsJSON);
  if (!parsed.ok) {
    errors.transforms = parsed.error;
    return null;
  }
  return parsed.transforms;
}

export function compileSpec(
  draft: Draft,
): { ok: true; spec: ParserSpec } | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  if (draft.kind !== 'cef' && draft.kind !== 'kv') {
    errors.kind = 'Неизвестный тип. Выберите CEF или ключ=значение.';
  }
  if (draft.kind === 'cef' && !draft.cefVendor.trim()) {
    errors.cefVendor = 'Укажите имя из заголовка CEF (после первой |).';
  }
  if (draft.kind === 'kv' && splitComma(draft.requiredKeys).length === 0) {
    errors.requiredKeys = 'Укажите хотя бы один обязательный ключ.';
  }
  const fields = resolveFields(draft, errors);
  const transforms = resolveTransforms(draft, errors);
  if (fields && (!fields.src.trim() || !fields.dst.trim())) {
    errors.fields = 'Укажите ключи источника и назначения.';
  }
  if (Object.keys(errors).length || !fields || !transforms) return { ok: false, errors };
  if (draft.kind !== 'cef' && draft.kind !== 'kv') return { ok: false, errors };
  const fieldMap: ParserSpec['fields'] = {};
  for (const def of FIELD_DEFS) {
    const value = fields[def.key].trim();
    if (value) fieldMap[def.key] = value;
  }
  const spec: ParserSpec = {
    kind: draft.kind,
    match:
      draft.kind === 'kv'
        ? { required_keys: splitComma(draft.requiredKeys) }
        : { cef_vendor: draft.cefVendor.trim() },
    fields: fieldMap,
    samples: splitLines(draft.samplesText),
  };
  const transformsBody = transformsPayload(transforms);
  if (Object.keys(transformsBody).length > 0) spec.transforms = transformsBody;
  return { ok: true, spec };
}

export function compileIdentity(draft: Draft, isCreate: boolean): { priority?: number; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = 'Укажите имя парсера.';
  if (isCreate) {
    const id = draft.id.trim();
    if (!id) errors.id = 'Укажите идентификатор.';
    else if (!/^[a-z0-9][a-z0-9_-]*$/.test(id)) {
      errors.id = 'Идентификатор: строчные латинские буквы, цифры, дефис или подчёркивание.';
    }
  }
  const raw = draft.priorityText.trim();
  let priority: number | undefined;
  if (!raw) {
    errors.priority = 'Укажите порядок. Пустое значение не заменяется нулём.';
  } else if (!/^-?\d+$/.test(raw)) {
    errors.priority = 'Порядок — целое число. Меньше значит раньше.';
  } else {
    priority = Number(raw);
    if (isCreate && priority === 0) {
      errors.priority = '0 при создании сохранится как 250. Укажите порядок явно или оставьте 250.';
      priority = undefined;
    }
  }
  return { priority, errors };
}
