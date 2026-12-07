export const PERIODS = [
  ['1h', '1 час'],
  ['3h', '3 часа'],
  ['6h', '6 часов'],
  ['12h', '12 часов'],
  ['1d', '1 день'],
  ['3d', '3 дня'],
  ['7d', '7 дней'],
  ['14d', '14 дней'],
  ['30d', '30 дней'],
  ['custom', 'Свой диапазон…'],
] as const;

/** Primary period choices in the map topbar (rest under «Ещё»). */
const PERIOD_PRESET_IDS = ['1h', '1d', '7d'] as const;

const PERIOD_BY_ID = new Map<string, string>(PERIODS.map(([id, label]) => [id, label]));

/** Topbar select: presets first, then «Ещё», then custom. */
export function periodSelectSections(): {
  presets: ReadonlyArray<readonly [string, string]>;
  more: ReadonlyArray<readonly [string, string]>;
  custom: readonly [string, string];
} {
  const presetSet = new Set<string>(PERIOD_PRESET_IDS);
  const presets = PERIOD_PRESET_IDS.map((id) => [id, PERIOD_BY_ID.get(id) || id] as const);
  const more = PERIODS.filter(([id]) => id !== 'custom' && !presetSet.has(id));
  return { presets, more, custom: ['custom', PERIOD_BY_ID.get('custom') || 'Свой диапазон…'] };
}

/** Legacy minute presets → minimum map window is 1h. */
export function normalizeMapPeriod(period: string): string {
  const p = (period || '').trim();
  if (!p) return '';
  const m = p.match(/^(\d+)m$/i);
  if (m) return '1h';
  return p;
}
