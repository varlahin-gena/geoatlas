import { sinceIsoHoursAgo } from './anomalyDisplay';
import {
  PERIODS,
  isPeriodPreset,
  periodSelectSections,
} from '@/pages/Map/mapPeriods';

export { isPeriodPreset, periodSelectSections };

/** Same default window as the map (`1d`). */
export const ANOMALY_PERIOD_DEFAULT = '1d';

const PERIOD_HOURS: Record<string, number> = {
  '1h': 1,
  '3h': 3,
  '6h': 6,
  '12h': 12,
  '1d': 24,
  '3d': 72,
  '7d': 168,
  '14d': 336,
  '30d': 720,
};

export function anomalyPeriodToHours(period: string): number {
  return PERIOD_HOURS[period] || PERIOD_HOURS[ANOMALY_PERIOD_DEFAULT];
}

/** ISO `since` for the anomalies API (custom uses only «От»). */
export function anomalyPeriodSinceIso(period: string, periodFrom = ''): string {
  if (period === 'custom') {
    const raw = (periodFrom || '').trim();
    if (raw) {
      const t = Date.parse(raw);
      if (Number.isFinite(t)) return new Date(t).toISOString();
    }
    return sinceIsoHoursAgo(anomalyPeriodToHours(ANOMALY_PERIOD_DEFAULT));
  }
  return sinceIsoHoursAgo(anomalyPeriodToHours(period));
}

export function anomalyPeriodChipLabel(period: string, periodFrom = ''): string {
  if (period === 'custom') {
    const raw = (periodFrom || '').trim();
    if (!raw) return 'Свой диапазон';
    const t = Date.parse(raw);
    if (!Number.isFinite(t)) return 'Свой диапазон';
    return `с ${new Date(t).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  }
  return PERIODS.find(([id]) => id === period)?.[1] || period;
}
