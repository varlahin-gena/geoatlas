export type ParseRowStatus = 'parsed' | 'skipped' | 'error';

export interface ParseSample {
  line: string;
  desc: string;
}

export interface ParseTestRow {
  n?: number;
  line?: string;
  parsed?: boolean;
  skipped?: boolean;
  vendor?: string;
  parser_id?: string;
  parser_name?: string;
  reason?: string;
  device?: string;
  src_ip?: string;
  dst_ip?: string;
  src_port?: number;
  dst_port?: number;
  action?: string;
  proto?: string;
  rule?: string;
  src_zone?: string;
  dst_zone?: string;
  src_country?: string;
  dst_country?: string;
  bytes_sent?: number;
  bytes_recv?: number;
  packets_sent?: number;
  packets_recv?: number;
  bytes_sent_key?: string;
  bytes_recv_key?: string;
}

const PRESET_LABELS: Record<string, string> = {
  usergate: 'UserGate',
  fortigate: 'FortiGate',
  'cisco-asa': 'Cisco ASA',
  'cisco-ftd': 'Cisco FTD',
  generic: 'Ключ=значение',
};

const ALLOW = new Set(['allow', 'accept', 'permit', 'permitted', 'pass', 'passed']);
const BLOCK = new Set(['deny', 'denied', 'drop', 'dropped', 'block', 'blocked', 'reject', 'rejected']);
const IPV4_TOKEN = /\b\d{1,3}(?:\.\d{1,3}){3}\b/;
const IPV4_ALL = /\b\d{1,3}(?:\.\d{1,3}){3}\b/g;
const NO_IPV4_PAIR = 'нет пары IPv4';

export function parseRowStatus(row: {
  parsed?: boolean;
  skipped?: boolean;
}): ParseRowStatus {
  if (row.parsed) return 'parsed';
  if (row.skipped) return 'skipped';
  return 'error';
}

export function parseRowStatusLabel(status: ParseRowStatus): string {
  if (status === 'parsed') return 'Разобрано';
  if (status === 'skipped') return 'Пропущено';
  return 'Ошибка';
}

export function shortParseLine(raw?: string, max = 80): string {
  const text = (raw || '').replace(/\s+/g, ' ').trim();
  if (!text) return '—';
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

/** 0 stays 0. Empty and missing become an em dash. */
export function formatParseCell(value?: string | number | null): string {
  if (value === undefined || value === null) return '—';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return '—';
    return String(value);
  }
  const text = value.trim();
  return text || '—';
}

/** Parsed counters: omitted JSON zero (omitempty) is still 0. */
export function formatMeasure(value?: number | null): string {
  if (value === undefined || value === null || !Number.isFinite(value)) return '0';
  return String(value);
}

/** Bytes without a key in the line are absent, not measured zero. */
export function formatByteMeasure(value?: number | null, key?: string): string {
  if (!(key || '').trim()) return '—';
  return formatMeasure(value);
}

export function actionPresentation(raw?: string): { label: string; raw: string } {
  const rawText = (raw || '').trim();
  const key = rawText.toLowerCase();
  if (!key) return { label: 'Неизвестно', raw: '' };
  if (ALLOW.has(key)) return { label: 'Разрешено', raw: rawText };
  if (BLOCK.has(key)) return { label: 'Блок', raw: rawText };
  return { label: 'Неизвестно', raw: rawText };
}

/** Country from address lookup. Empty → short «нет» (label already says GeoIP/по адресу). */
export function geoField(value?: string): string {
  const text = (value || '').trim();
  return text || 'нет';
}

export function bytesTitle(key?: string): string | undefined {
  const text = (key || '').trim();
  return text ? `Ключ в строке: ${text}` : undefined;
}

export function ipv4CountInLine(line?: string): number {
  return (line || '').match(IPV4_ALL)?.length ?? 0;
}

export function skipMissingIpv4Pair(row: {
  skipped?: boolean;
  reason?: string;
  line?: string;
}): boolean {
  if (!row.skipped) return false;
  if ((row.reason || '').includes(NO_IPV4_PAIR)) return true;
  // Older ShouldSkip left Reason empty; infer from the line only then.
  if ((row.reason || '').trim()) return false;
  return ipv4CountInLine(row.line) < 2;
}

export function skipIsWarn(row: { skipped?: boolean; reason?: string; line?: string }): boolean {
  if (!row.skipped) return false;
  const n = ipv4CountInLine(row.line);
  if (skipMissingIpv4Pair(row)) return n > 0;
  return IPV4_TOKEN.test(row.line || '');
}

export function presetLabel(vendor: string): string {
  return PRESET_LABELS[vendor] || vendor;
}

export function sampleDescLine(items?: ParseSample[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items || []) {
    const desc = item.desc.trim();
    if (!desc || seen.has(desc)) continue;
    seen.add(desc);
    out.push(desc);
  }
  return out.join(' · ');
}

export function parserDisplayName(
  row: Pick<ParseTestRow, 'parser_id' | 'parser_name' | 'vendor'>,
  names?: ReadonlyMap<string, string>,
): string {
  const fromRow = row.parser_name?.trim();
  if (fromRow) return fromRow;
  const id = row.parser_id?.trim();
  const fromList = id ? names?.get(id)?.trim() : '';
  if (fromList) return fromList;
  const vendor = row.vendor?.trim() || '';
  if (vendor && PRESET_LABELS[vendor]) return PRESET_LABELS[vendor];
  return vendor;
}

export function parserLinkId(row: Pick<ParseTestRow, 'parser_id' | 'vendor'>): string {
  return row.parser_id?.trim() || row.vendor?.trim() || '';
}

export function vendorDisplayName(vendor?: string): string {
  const text = (vendor || '').trim();
  if (!text) return '—';
  return PRESET_LABELS[text] || text;
}

export function resultIsStale(ranText: string | null, text: string, hasResult: boolean): boolean {
  return hasResult && ranText !== null && ranText !== text;
}

export function errorsChipLabel(count: number): string {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return `${ruNoun(n, 'ошибка', 'ошибки', 'ошибок')}`;
}

function ruNoun(n: number, one: string, few: string, many: string): string {
  const n10 = Math.abs(n) % 10;
  const n100 = Math.abs(n) % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

export function humanizeSkipReason(
  reason: string | undefined,
  row: Pick<ParseTestRow, 'parser_id' | 'parser_name' | 'vendor'>,
  names?: ReadonlyMap<string, string>,
): string {
  const text = (reason || '').trim();
  if (!text) return '';
  const name = parserDisplayName(row, names);
  if (!name) return text;
  const ids = [row.parser_id, row.vendor]
    .map((v) => (v || '').trim())
    .filter(Boolean)
    .filter((id, i, arr) => arr.indexOf(id) === i);
  let out = text;
  for (const id of ids) {
    if (id === name) continue;
    out = out.split(`«${id}»`).join(`«${name}»`);
    out = out.split(`[${id}]`).join(`[${name}]`);
  }
  return out;
}

export function parseTestSentence(row: ParseTestRow): string {
  const status = parseRowStatus(row);
  if (status === 'skipped') {
    if (skipMissingIpv4Pair(row)) {
      return 'Пропущено: нет пары IPv4 (источник и назначение).';
    }
    return 'Пропущено.';
  }
  if (status !== 'parsed') return 'Не разобрано.';
  const act = actionPresentation(row.action);
  const parts = [
    `источник ${endpoint(row.src_ip, row.src_port)}`,
    `назначение ${endpoint(row.dst_ip, row.dst_port)}`,
    `действие ${act.label}`,
  ];
  if (row.src_zone?.trim() || row.dst_zone?.trim()) {
    parts.push(`зоны ${formatParseCell(row.src_zone)} → ${formatParseCell(row.dst_zone)}`);
  }
  if (row.rule?.trim()) parts.push(`правило ${row.rule.trim()}`);
  return `Разобрано: ${parts.join(', ')}.`;
}

function endpoint(ip?: string, port?: number): string {
  const host = formatParseCell(ip);
  if (typeof port !== 'number' || !Number.isFinite(port)) return host;
  return `${host}:${port}`;
}

export function normalizeParseSamples(data: unknown): Record<string, ParseSample[]> {
  if (!data || typeof data !== 'object') return {};
  const root = data as Record<string, unknown>;
  const nested = root.samples;
  const bag =
    nested && typeof nested === 'object' && !Array.isArray(nested) ? (nested as Record<string, unknown>) : root;
  const out: Record<string, ParseSample[]> = {};
  for (const [vendor, raw] of Object.entries(bag)) {
    if (vendor === 'samples' || !Array.isArray(raw)) continue;
    const items: ParseSample[] = [];
    for (const item of raw) {
      if (typeof item === 'string') {
        if (item) items.push({ line: item, desc: '' });
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const line = (item as { line?: unknown }).line;
      if (typeof line !== 'string' || !line) continue;
      const desc = (item as { desc?: unknown }).desc;
      items.push({ line, desc: typeof desc === 'string' ? desc : '' });
    }
    if (items.length) out[vendor] = items;
  }
  return out;
}

export const PREFILL_KEY = 'nm.parserTest.prefill';
export const DRAFT_KEY = 'nm.parserTest.draft';
export const PREFILL_ACK_KEY = 'nm.parserTest.prefillAck';

export const PRESET_REPLACE_CONFIRM =
  'Заменить текст в поле примером? Текущий текст можно будет вернуть кнопкой «Вернуть».';

export function readParserTestEditor(storage: Pick<Storage, 'getItem' | 'setItem'> | null): {
  text: string;
  fromErrors: boolean;
  bomStripped: boolean;
} {
  const empty = { text: '', fromErrors: false, bomStripped: false };
  if (!storage) return empty;
  try {
    const prefill = storage.getItem(PREFILL_KEY);
    const draft = storage.getItem(DRAFT_KEY);
    const ack = storage.getItem(PREFILL_ACK_KEY);
    const hasPrefill = prefill != null && prefill !== '';
    if (hasPrefill && prefill !== ack) {
      const bomStripped = prefill!.charCodeAt(0) === 0xfeff;
      const text = bomStripped ? prefill!.slice(1) : prefill!;
      storage.setItem(DRAFT_KEY, text);
      storage.setItem(PREFILL_ACK_KEY, prefill!);
      return { text, fromErrors: true, bomStripped };
    }
    if (draft != null) {
      return {
        text: draft,
        fromErrors: hasPrefill,
        bomStripped: hasPrefill && prefill!.charCodeAt(0) === 0xfeff,
      };
    }
    if (hasPrefill) {
      const bomStripped = prefill!.charCodeAt(0) === 0xfeff;
      const text = bomStripped ? prefill!.slice(1) : prefill!;
      return { text, fromErrors: true, bomStripped };
    }
  } catch {
    return empty;
  }
  return empty;
}
