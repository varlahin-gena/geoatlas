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
  { value: 'spamhaus_json', label: FORMAT_LABELS.spamhaus_json },
  { value: 'csv_ip', label: FORMAT_LABELS.csv_ip },
] as const;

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

export function reputationSourceLabel(raw?: string): string {
  const key = (raw || '').trim().toLowerCase();
  if (!key) return 'н/д';
  if (key === 'url') return 'URL';
  if (key === 'upload' || key === 'file' || key === 'csv') return 'Файл';
  return raw!.trim();
}

/** Short label for table cells: filename (or host); full URL via title. */
export function shortReputationUrl(raw?: string): string {
  const url = (raw || '').trim();
  if (!url) return 'н/д';
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/').filter(Boolean);
    const file = parts[parts.length - 1] || '';
    if (file) return decodeURIComponent(file);
    return u.host.replace(/^www\./, '') || url;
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
  return msg;
}
