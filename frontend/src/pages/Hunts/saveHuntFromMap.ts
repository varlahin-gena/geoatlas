import { createHunt, type HuntMapState } from '@/api/hunts';
import {
  extractHuntPlace,
  huntFilterLabel,
  huntGroupLabel,
  huntOperatorError,
  huntPeriodLabel,
  huntQueryLabel,
} from './huntDisplay';

const DEFAULT_SCHEDULE = {
  enabled: false,
  interval_min: 60,
  edge_threshold: 0,
  edge_ratio: 3,
};

/** One-line default name from the current map snapshot. */
export function suggestHuntName(map: HuntMapState): string {
  const place = extractHuntPlace(map);
  const period = huntPeriodLabel(map.period || '1d');
  const parts: string[] = [];
  if (place) {
    parts.push(place);
  } else {
    parts.push(huntGroupLabel(map.group_by));
  }
  parts.push(period);
  if (map.filter && map.filter !== 'all') {
    parts.push(huntFilterLabel(map.filter));
  } else if (!place && map.query?.trim()) {
    parts.push('поиск');
  }
  return parts.join(' · ');
}

/** Short facts shown under the name field. */
export function huntSnapshotLines(map: HuntMapState): string[] {
  const lines: string[] = [];
  if (map.period === 'custom' && (map.period_from || map.period_to)) {
    lines.push(`Период: ${map.period_from || '…'} до ${map.period_to || '…'}`);
  } else {
    lines.push(`Период: ${huntPeriodLabel(map.period || '1d')}`);
  }
  lines.push(`Группировка: ${huntGroupLabel(map.group_by)}`);
  if (map.filter && map.filter !== 'all') {
    lines.push(`Фильтр: ${huntFilterLabel(map.filter)}`);
  }
  if (map.query?.trim()) lines.push(`Поиск: ${huntQueryLabel(map)}`);
  if (map.country?.trim()) lines.push(`Страна: ${map.country.trim()}`);
  return lines;
}

export async function saveHuntFromMap(
  name: string,
  mapState: HuntMapState,
  toast: (msg: string, kind?: 'success' | 'error' | 'warn') => void,
  notes?: string,
): Promise<boolean> {
  const trimmed = name.trim();
  if (!trimmed) return false;
  try {
    await createHunt({
      name: trimmed,
      notes: (notes || '').trim() || undefined,
      map: mapState,
      schedule: DEFAULT_SCHEDULE,
    });
    // Success UI is the modal fork (карта / Охоты) — no duplicate toast.
    return true;
  } catch (e) {
    toast(huntOperatorError(e, 'Не удалось сохранить охоту'), 'error');
    return false;
  }
}
