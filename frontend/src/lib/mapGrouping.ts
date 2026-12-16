/** Shared map arc grouping keys / RU labels (filters panel, profile, query). */

export const MAP_GROUP_BY_KEYS = [
  'ip',
  'subnet',
  'city',
  'country',
  'continent',
  'city_country',
] as const;

export type MapGroupBy = (typeof MAP_GROUP_BY_KEYS)[number];

export const MAP_GROUP_BY_DEFAULT: MapGroupBy = 'city';

export const MAP_GROUP_BY_LABELS: Record<MapGroupBy, string> = {
  ip: 'IP',
  subnet: 'Подсеть',
  city: 'Город',
  country: 'Страна',
  continent: 'Континент',
  city_country: 'Город / страна',
};

/** Prefix length for group_by=subnet (SIEM-style dynamic mask). */
export const MAP_SUBNET_MASK_DEFAULT = 24;
export const MAP_SUBNET_MASK_OPTIONS = [8, 16, 20, 24, 28, 32] as const;

export function normalizeSubnetMask(raw: string | number | null | undefined): number {
  const n = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? '').trim(), 10);
  if (!Number.isFinite(n) || n < 8 || n > 32) return MAP_SUBNET_MASK_DEFAULT;
  return Math.trunc(n);
}

const GROUP_SET = new Set<string>(MAP_GROUP_BY_KEYS);

export function isMapGroupBy(v: string | null | undefined): v is MapGroupBy {
  return !!v && GROUP_SET.has(v);
}

export function normalizeMapGroupBy(
  raw: string | null | undefined,
  fallback: MapGroupBy = MAP_GROUP_BY_DEFAULT,
): MapGroupBy {
  const v = (raw || '').trim().toLowerCase();
  return isMapGroupBy(v) ? v : fallback;
}
