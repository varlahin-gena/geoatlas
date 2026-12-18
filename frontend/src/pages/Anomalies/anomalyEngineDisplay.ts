import type { AnomalyThresholds } from '@/api/anomalies';
import { DETECTOR_THRESHOLD_GROUPS } from './anomalyThresholdMeta';

function isAsciiMessage(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 127) return false;
  }
  return true;
}

/** Capacity install profiles (small/medium/large) → RU size labels. */
export function installProfileRu(profile: string | undefined | null): string {
  const p = (profile || 'medium').trim().toLowerCase();
  if (p === 'small' || p === 'малый' || p === 'малая') return 'малый';
  if (p === 'large' || p === 'большой' || p === 'большая') return 'большой';
  if (p === 'medium' || p === 'med' || p === 'средний' || p === 'средняя') return 'средний';
  // Legacy sensitivity aliases still seen in older fixtures
  if (p === 'low' || p === 'низкая') return 'малый';
  if (p === 'high' || p === 'высокая') return 'большой';
  return profile?.trim() || 'средний';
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

/** Relative to profile defaults: higher min/ratio thresholds → fewer alerts (softer). */
export function thresholdToneVsDefault(
  current: number,
  def: number,
): 'same' | 'softer' | 'stricter' {
  if (!Number.isFinite(current) || !Number.isFinite(def) || current === def) return 'same';
  return current > def ? 'softer' : 'stricter';
}

export function thresholdImpactSummary(
  current: Record<string, number>,
  defaults: Record<string, number> | null | undefined,
  keys: string[],
): string | null {
  if (!defaults) return null;
  let softer = 0;
  let stricter = 0;
  for (const key of keys) {
    const c = current[key];
    const d = defaults[key];
    if (c == null || d == null) continue;
    const tone = thresholdToneVsDefault(c, d);
    if (tone === 'softer') softer += 1;
    if (tone === 'stricter') stricter += 1;
  }
  if (!softer && !stricter) return null;
  const countryDead = keys.some((key) => {
    if (key !== 'new_country_min' && key !== 'new_country_baseline') return false;
    const c = current[key];
    const d = defaults[key];
    return c != null && d != null && c >= 1000 && c > d;
  });
  if (countryDead) return 'При таком числе «Новая страна» почти не сработает.';
  if (softer && !stricter) return 'Относительно профиля: мягче (меньше алертов).';
  if (stricter && !softer) return 'Относительно профиля: строже (больше алертов).';
  return 'Относительно профиля: смешанно (часть порогов строже, часть мягче).';
}

export type EngineChangeSnap = {
  enabled: boolean;
  scan_interval_min: number;
  learning_days: number;
  suppress_hours: number;
  exclusions?: Record<string, string>;
  fanout_exclude?: string[];
};

function thresholdFieldLabel(key: string): string | null {
  for (const group of DETECTOR_THRESHOLD_GROUPS) {
    for (const detector of group.detectors) {
      const field = detector.fields.find((item) => item.key === key);
      if (field) return `${detector.title}: ${field.label}`;
    }
  }
  return null;
}

/** Concrete unsaved edits: «Интервал 5 → 6 мин», not the basket name. */
export function engineChangeLines(
  cur: EngineChangeSnap,
  base: EngineChangeSnap,
  thresholds: Record<string, number>,
  baseThresholds: Record<string, number>,
  thresholdsChanged: boolean,
): string[] {
  const lines: string[] = [];
  if (cur.enabled !== base.enabled) {
    lines.push(`Поиск: ${cur.enabled ? 'включён' : 'выключен'}`);
  }
  if (cur.scan_interval_min !== base.scan_interval_min) {
    lines.push(`Интервал ${base.scan_interval_min} → ${cur.scan_interval_min} мин`);
  }
  if (cur.learning_days !== base.learning_days) {
    lines.push(`Привыкание ${base.learning_days} → ${cur.learning_days} дн`);
  }
  if (cur.suppress_hours !== base.suppress_hours) {
    lines.push(`Повтор алерта ${base.suppress_hours} → ${cur.suppress_hours} ч`);
  }
  if (thresholdsChanged) {
    const keys = new Set([...Object.keys(thresholds), ...Object.keys(baseThresholds)]);
    for (const key of keys) {
      const label = thresholdFieldLabel(key);
      if (!label) continue;
      const next = thresholds[key];
      const prev = baseThresholds[key];
      if (next == null || prev == null || next === prev) continue;
      lines.push(`${label} ${prev} → ${next}`);
    }
  }
  const exCur = cur.exclusions ?? {};
  const exBase = base.exclusions ?? {};
  const codes = new Set([...Object.keys(exCur), ...Object.keys(exBase)]);
  for (const code of codes) {
    if ((exCur[code] || '') === (exBase[code] || '')) continue;
    lines.push(`Исключение «${detectorTitle(code)}»`);
  }
  const fanCur = [...(cur.fanout_exclude ?? [])].slice().sort().join(',');
  const fanBase = [...(base.fanout_exclude ?? [])].slice().sort().join(',');
  if (fanCur !== fanBase) lines.push('Источники без обхода хостов');
  return lines;
}

function detectorTitle(code: string): string {
  for (const group of DETECTOR_THRESHOLD_GROUPS) {
    const hit = group.detectors.find((detector) => detector.code === code);
    if (hit) return hit.title;
  }
  return code;
}

export type EngineDirtyParts = {
  engine: boolean;
  schedule: boolean;
  thresholds: boolean;
  exclusions: boolean;
};

export function engineDirtyParts(
  cur: {
    enabled: boolean;
    scan_interval_min: number;
    learning_days: number;
    suppress_hours: number;
    include_private?: boolean;
    exclusions?: Record<string, string>;
    fanout_exclude?: string[];
  },
  base: {
    enabled: boolean;
    scan_interval_min: number;
    learning_days: number;
    suppress_hours: number;
    include_private?: boolean;
    exclusions?: Record<string, string>;
    fanout_exclude?: string[];
  },
  thresholdsDirty: boolean,
): EngineDirtyParts {
  const exCur = JSON.stringify(cur.exclusions ?? {});
  const exBase = JSON.stringify(base.exclusions ?? {});
  const fanCur = JSON.stringify([...(cur.fanout_exclude ?? [])].slice().sort());
  const fanBase = JSON.stringify([...(base.fanout_exclude ?? [])].slice().sort());
  return {
    engine: cur.enabled !== base.enabled,
    schedule:
      cur.scan_interval_min !== base.scan_interval_min ||
      cur.learning_days !== base.learning_days ||
      cur.suppress_hours !== base.suppress_hours ||
      Boolean(cur.include_private) !== Boolean(base.include_private),
    thresholds: thresholdsDirty,
    exclusions: exCur !== exBase || fanCur !== fanBase,
  };
}

export function engineDirtySummaryRu(parts: EngineDirtyParts): string {
  const bits: string[] = [];
  if (parts.engine) bits.push('движок');
  if (parts.schedule) bits.push('расписание');
  if (parts.thresholds) bits.push('пороги');
  if (parts.exclusions) bits.push('исключения');
  if (!bits.length) return 'Есть несохранённые правки';
  return `Не сохранено: ${bits.join(', ')}`;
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
