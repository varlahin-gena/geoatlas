import type { AnomalyThresholds } from '@/api/anomalies';

function isAsciiMessage(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 127) return false;
  }
  return true;
}

export function installProfileRu(profile: string | undefined | null): string {
  const p = (profile || 'medium').trim().toLowerCase();
  if (p === 'low' || p === 'низкая') return 'низкая';
  if (p === 'high' || p === 'высокая') return 'высокая';
  if (p === 'medium' || p === 'med' || p === 'средняя') return 'средняя';
  return profile?.trim() || 'средняя';
}

export function anomalyOperatorError(e: unknown, fallback: string): string {
  if (!(e instanceof Error) || !e.message.trim()) return fallback;
  const msg = e.message.trim();
  if (/failed to fetch|networkerror|load failed|econnrefused/i.test(msg)) {
    return 'Нет связи с сервером';
  }
  if (/401|unauthorized|unauthenticated/i.test(msg)) {
    return 'Сессия истекла — войдите снова';
  }
  if (/403|forbidden/i.test(msg)) {
    return 'Недостаточно прав';
  }
  if (isAsciiMessage(msg) && /error|exception|timeout|internal/i.test(msg)) {
    return fallback;
  }
  return msg;
}

export function anomalySkipRu(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  const low = s.toLowerCase();
  if (/learning|baseline/.test(low)) return 'Привыкание к трафику ещё идёт';
  if (/enterprise|no.?nets|empty.?nets/.test(low)) return 'Нет сетей предприятия в GeoIP';
  if (/disabled|not.?enabled/.test(low)) return 'Поиск аномалий выключен';
  if (/cooldown|too.?soon|interval/.test(low)) return 'Слишком рано после прошлого прохода';
  if (/no.?data|empty/.test(low)) return 'Нет данных за окно проверки';
  if (isAsciiMessage(s) && /error|exception|fail/i.test(s)) {
    return 'Пропуск на сервере — смотрите журнал сервиса';
  }
  return s;
}

export function anomalyErrorRu(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  if (/failed to fetch|timeout|econnrefused/i.test(s)) return 'Нет связи с хранилищем или сервисом';
  if (/clickhouse|query/i.test(s)) return 'Ошибка запроса к хранилищу';
  if (isAsciiMessage(s) && /error|exception|panic/i.test(s)) {
    return 'Сбой прохода — повторите позже или смотрите журнал сервиса';
  }
  return s;
}

/** Drop retired detector keys from customized payload. */
export function thresholdsForSave(t: Required<AnomalyThresholds>): AnomalyThresholds {
  const {
    horizontal_hosts: _h,
    horizontal_events: _e,
    ...rest
  } = t;
  return rest;
}

export function humanizeExclusionQuery(query: string): string {
  const q = query.trim();
  if (!q) return '';
  return q
    .replace(/\bcity:([^\s)]+)/gi, 'город $1')
    .replace(/\bcountry:([^\s)]+)/gi, 'страна $1')
    .replace(/\bsrc_ip\s*=\s*/gi, 'источник ')
    .replace(/\bdst_ip\s*=\s*/gi, 'назначение ')
    .replace(/\baction\s*=\s*/gi, 'действие ')
    .replace(/\bAND\b/g, 'и')
    .replace(/\bOR\b/g, 'или')
    .replace(/\bNOT\b/g, 'не');
}

export function clampNumber(
  raw: string,
  min: number,
  max: number | undefined,
  fallback: number,
  step?: number,
): number {
  if (!raw.trim()) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  let v = n;
  if (max != null) v = Math.min(max, v);
  v = Math.max(min, v);
  if (step && step > 0 && step < 1) {
    const decimals = String(step).includes('.') ? String(step).split('.')[1].length : 0;
    v = Number(v.toFixed(decimals));
  } else if (step && step >= 1) {
    v = Math.round(v / step) * step;
  }
  return v;
}
