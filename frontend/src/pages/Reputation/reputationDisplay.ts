const CATEGORY_LABELS: Record<string, string> = {
  attacks: 'Атаки',
  block: 'Репутационный блоклист',
  c2: 'Командные серверы (C2)',
  drop: 'Spamhaus DROP',
  malware: 'Вредоносное',
  botnet: 'Ботнет',
  spam: 'Спам',
  unknown: 'Неизвестно',
};

const FORMAT_LABELS: Record<string, string> = {
  netset: 'Список IP (netset)',
  plain: 'Список IP (plain)',
  spamhaus_json: 'Spamhaus JSON',
  csv_ip: 'CSV с IP (колонка ip/network/cidr)',
};

/** Server feed name: letters, digits, _-; max 64; must start with alnum. */
export const REPUTATION_FEED_NAME_PATTERN = '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$';
export const REPUTATION_FEED_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/;

export const REPUTATION_CATEGORY_OPTIONS = [
  { value: 'attacks', label: CATEGORY_LABELS.attacks },
  { value: 'block', label: CATEGORY_LABELS.block },
  { value: 'c2', label: CATEGORY_LABELS.c2 },
  { value: 'drop', label: CATEGORY_LABELS.drop },
  { value: 'malware', label: CATEGORY_LABELS.malware },
  { value: 'botnet', label: CATEGORY_LABELS.botnet },
  { value: 'spam', label: CATEGORY_LABELS.spam },
  { value: 'unknown', label: CATEGORY_LABELS.unknown },
] as const;

export const REPUTATION_FORMAT_OPTIONS = [
  { value: 'netset', label: FORMAT_LABELS.netset },
  { value: 'plain', label: FORMAT_LABELS.plain },
  { value: 'spamhaus_json', label: FORMAT_LABELS.spamhaus_json },
  { value: 'csv_ip', label: FORMAT_LABELS.csv_ip },
] as const;

/** Same threat family from different mirrors — both active is usually redundant. */
const OVERLAP_GROUPS: { label: string; names: string[] }[] = [
  { label: 'Spamhaus DROP', names: ['spamhaus_drop', 'spamhaus_drop_official'] },
  { label: 'Feodo C2', names: ['feodo', 'feodo_abusech', 'feodo_badips'] },
];

/** Notes when several alternate sources for one family are active together. */
export function reputationOverlapNotes(activeNames: Iterable<string>): string[] {
  const set = new Set(activeNames);
  const notes: string[] = [];
  for (const g of OVERLAP_GROUPS) {
    const hit = g.names.filter((n) => set.has(n));
    if (hit.length >= 2) {
      notes.push(
        `Активны ${hit.length} списка «${g.label}» (${hit.join(', ')}). Обычно достаточно одного источника.`,
      );
    }
  }
  return notes;
}

export function reputationCategoryLabel(raw?: string): string {
  const key = (raw || '').trim().toLowerCase();
  if (!key) return 'н/д';
  return CATEGORY_LABELS[key] || raw!.trim();
}

export function reputationFormatLabel(raw?: string): string {
  const key = (raw || '').trim().toLowerCase();
  if (!key) return 'н/д';
  return FORMAT_LABELS[key] || raw!.trim();
}

/** Compact format for dense tables (under name / tight cells). */
export function reputationFormatShort(raw?: string): string {
  const key = (raw || '').trim().toLowerCase();
  if (!key || key === 'netset') return '';
  if (key === 'spamhaus_json') return 'Spamhaus JSON';
  if (key === 'csv_ip') return 'CSV';
  if (key === 'plain') return 'plain';
  return reputationFormatLabel(raw);
}

/**
 * Soft guidance when category×format is unusual (does not block submit).
 * Most pairs are fine — only call out known mismatches.
 */
export function reputationCategoryFormatHint(
  category?: string,
  format?: string,
): string | null {
  const cat = (category || '').trim().toLowerCase();
  const fmt = (format || '').trim().toLowerCase();
  if (!cat || !fmt) return null;
  if (fmt === 'spamhaus_json' && cat !== 'drop') {
    return 'Spamhaus JSON обычно идёт с категорией «Spamhaus DROP» — так список проще найти на карте.';
  }
  return null;
}

export function reputationSourceLabel(raw?: string): string {
  const key = (raw || '').trim().toLowerCase();
  if (!key) return 'н/д';
  if (key === 'url') return 'URL';
  if (key === 'upload' || key === 'file' || key === 'csv') return 'Файл';
  return raw!.trim();
}

/** Short label for table cells: `host / file` (or host); full URL via title. */
export function shortReputationUrl(raw?: string): string {
  const url = (raw || '').trim();
  if (!url) return 'н/д';
  try {
    const u = new URL(url);
    const host = u.host.replace(/^www\./, '') || '';
    const parts = u.pathname.split('/').filter(Boolean);
    const file = parts.length ? decodeURIComponent(parts[parts.length - 1]) : '';
    if (host && file) return `${host} / ${file}`;
    if (host) return host;
    if (file) return file;
    return url;
  } catch {
    if (url.length <= 48) return url;
    return `${url.slice(0, 22)}…${url.slice(-18)}`;
  }
}

/** Map known English API errors to Russian operator copy. */
export function reputationErrorRu(raw?: string): string {
  const msg = (raw || '').trim();
  if (!msg) return 'Не удалось выполнить операцию';
  const lower = msg.toLowerCase();
  if (lower.includes('invalid feed name')) {
    return 'Имя: латиница, цифры, _ и -, до 64 символов, начинается с буквы или цифры';
  }
  if (lower.includes('url is required')) {
    return 'Укажите URL фида';
  }
  if (/feed .+ already exists/.test(lower) || lower.includes('already exists')) {
    const m = msg.match(/feed ["']?([^"']+)["']?/i);
    return m ? `Фид «${m[1]}» уже есть среди активных` : 'Такой фид уже есть среди активных';
  }
  if (lower.includes('missing required columns')) {
    return 'В CSV нужны колонки Network, List и Category';
  }
  if (lower.includes('no valid reputation rows')) {
    return 'В файле нет допустимых строк репутации';
  }
  if (lower.includes('fetch_interval') || lower.includes('out of range')) {
    return 'Интервал: от 1 до 168 часов';
  }
  // Keep operator-visible detail, but always lead with RU so English API leaks don't feel raw.
  if (/[A-Za-z]{4,}/.test(msg) && !/[А-Яа-яЁё]/.test(msg)) {
    return `Не удалось выполнить операцию (${msg})`;
  }
  return msg;
}
