/** Triage kind for a parse-error reason string. */
export type ParseErrorKind = 'unknown' | 'unparsed' | 'skipped' | 'other';

const PARSER_LIST_RE = /парсером\(ами\)\s*\[([^\]]+)\]/i;

const PARSER_LABELS: Record<string, string> = {
  usergate: 'UserGate',
  fortigate: 'FortiGate',
  'cisco-asa': 'Cisco ASA',
  'cisco-ftd': 'Cisco FTD',
  generic: 'Ключ=значение',
};

/** Parser ids mentioned in a backend reason, e.g. `[generic, usergate]`. */
export function parseErrorParsers(raw?: string): string[] {
  const match = PARSER_LIST_RE.exec((raw || '').trim());
  if (!match?.[1]) return [];
  return match[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parserDisplayName(
  id?: string,
  names?: ReadonlyMap<string, string>,
): string {
  const key = (id || '').trim();
  if (!key) return '';
  const fromList = names?.get(key)?.trim();
  if (fromList) return fromList;
  return PARSER_LABELS[key] || key;
}

export function formatParserList(
  parsers: string[],
  names?: ReadonlyMap<string, string>,
): string {
  return parsers.map((id) => parserDisplayName(id, names)).filter(Boolean).join(', ');
}

export function parseErrorKind(raw?: string): ParseErrorKind {
  const text = (raw || '').trim();
  if (!text) return 'other';
  const lower = text.toLowerCase();
  if (
    lower.includes('ни один парсер') ||
    lower.includes('неизвестный формат') ||
    lower.includes('unknown format') ||
    lower.includes('no parser') ||
    (lower.includes('не распознан') && !lower.includes('распознан парсер'))
  ) {
    return 'unknown';
  }
  if (
    lower.includes('не удалось разобрать') ||
    lower.includes('не разобр') ||
    lower.includes('формат распознан')
  ) {
    return 'unparsed';
  }
  if (lower.includes('skip') || lower.includes('пропущ') || lower.includes('нет пары ipv4')) {
    return 'skipped';
  }
  return 'other';
}

/** Short human label for parse-error reason; full text stays available via title. */
export function parseErrorReasonLabel(
  raw?: string,
  names?: ReadonlyMap<string, string>,
): string {
  const text = (raw || '').trim();
  if (!text) return 'н/д';

  const kind = parseErrorKind(text);
  const parsers = parseErrorParsers(text);
  const parserList = formatParserList(parsers, names);

  if (kind === 'unknown') return 'Формат не распознан';
  if (kind === 'unparsed') return parserList ? `Не разобрано · ${parserList}` : 'Не разобрано';
  if (kind === 'skipped') {
    if (text.toLowerCase().includes('ipv4')) return 'Пропущено · нет IPv4';
    return 'Пропущено';
  }
  if (text.length <= 56) return text;
  return `${text.slice(0, 53)}…`;
}

/** Search query that isolates this reason cluster on the list API. */
export function parseErrorFilterQuery(raw?: string): string {
  const text = (raw || '').trim();
  if (!text) return '';
  const kind = parseErrorKind(text);
  const parsers = parseErrorParsers(text);
  if (kind === 'unknown') return 'неизвестный формат';
  if (kind === 'unparsed' && parsers[0]) return parsers[0];
  if (kind === 'unparsed') return 'не удалось разобрать';
  if (kind === 'skipped' && text.toLowerCase().includes('ipv4')) return 'нет пары IPv4';
  if (kind === 'skipped') return 'пропущ';
  return parseErrorReasonLabel(text);
}

/** One-line triage hint under the chips / lead. */
export function parseErrorTriageHint(
  kind: ParseErrorKind,
  parsers: string[],
  names?: ReadonlyMap<string, string>,
): string {
  if (kind === 'unknown') {
    return 'Формат не распознан — строку можно удалить как шум или добавить парсер в «Парсеры».';
  }
  if (kind === 'unparsed') {
    const who = parsers[0] ? `«${parserDisplayName(parsers[0], names)}»` : 'парсер';
    return `Формат узнал ${who}, но поля карты не собрались — откройте парсер и проверьте сопоставление / проверочный разбор.`;
  }
  if (kind === 'skipped') {
    return 'Строка осознанно пропущена (например, нет пары IPv4) — обычно не чинят парсер.';
  }
  return '';
}

/** One-line preview of a raw syslog line for table cells. */
export function shortParseErrorRaw(raw?: string, max = 72): string {
  const text = stripBom(raw).replace(/\s+/g, ' ').trim();
  if (!text) return 'н/д';
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

export function stripBom(raw?: string): string {
  const text = raw || '';
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Mark invisible leaders so an admin can see why a sample fails oddly. */
export function invisibleRawNotes(raw?: string): string[] {
  const notes: string[] = [];
  const text = raw || '';
  if (!text) return notes;
  if (text.charCodeAt(0) === 0xfeff) {
    notes.push('BOM в начале строки — служебный маркер, часто ломает разбор');
  }
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c <= 0x1f && c !== 0x09 && c !== 0x0a && c !== 0x0d) {
      notes.push('управляющие символы');
      break;
    }
  }
  return notes;
}

export type ParseErrorCluster = {
  label: string;
  count: number;
  kind: ParseErrorKind;
  filter: string;
  parsers: string[];
  sampleReason: string;
};

export function parseErrorReasonCounts(
  rows: { reason?: string }[],
  names?: ReadonlyMap<string, string>,
): ParseErrorCluster[] {
  const map = new Map<string, ParseErrorCluster>();
  for (const row of rows) {
    const label = parseErrorReasonLabel(row.reason, names);
    const prev = map.get(label);
    if (prev) {
      prev.count += 1;
      continue;
    }
    map.set(label, {
      label,
      count: 1,
      kind: parseErrorKind(row.reason),
      filter: parseErrorFilterQuery(row.reason),
      parsers: parseErrorParsers(row.reason),
      sampleReason: (row.reason || '').trim(),
    });
  }
  return [...map.values()].sort((a, b) => {
    const rank = (k: ParseErrorKind) => (k === 'unparsed' ? 0 : k === 'unknown' ? 1 : 2);
    return rank(a.kind) - rank(b.kind) || b.count - a.count || a.label.localeCompare(b.label, 'ru');
  });
}

/** Pin recognized-but-failed rows above unknown-format noise. */
export function sortParseErrorRows<T extends { reason?: string; timestamp?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const ra = parseErrorKind(a.reason) === 'unparsed' ? 0 : 1;
    const rb = parseErrorKind(b.reason) === 'unparsed' ? 0 : 1;
    if (ra !== rb) return ra - rb;
    return String(b.timestamp || '').localeCompare(String(a.timestamp || ''));
  });
}
