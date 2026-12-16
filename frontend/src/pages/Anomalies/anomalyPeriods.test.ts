import { describe, expect, it } from 'vitest';
import {
  ANOMALY_PERIOD_DEFAULT,
  anomalyPeriodChipLabel,
  anomalyPeriodSinceIso,
  anomalyPeriodToHours,
} from './anomalyPeriods';

describe('anomalyPeriods', () => {
  it('defaults to map 1d = 24h', () => {
    expect(ANOMALY_PERIOD_DEFAULT).toBe('1d');
    expect(anomalyPeriodToHours('1d')).toBe(24);
    expect(anomalyPeriodToHours('7d')).toBe(168);
    expect(anomalyPeriodToHours('1h')).toBe(1);
  });

  it('builds since ISO for presets', () => {
    const iso = anomalyPeriodSinceIso('1h');
    const ageMs = Date.now() - Date.parse(iso);
    expect(ageMs).toBeGreaterThan(3_500_000);
    expect(ageMs).toBeLessThan(3_700_000);
  });

  it('custom uses От only', () => {
    const iso = anomalyPeriodSinceIso('custom', '2026-01-15T12:00');
    expect(Date.parse(iso)).toBe(Date.parse('2026-01-15T12:00'));
  });

  it('labels chips', () => {
    expect(anomalyPeriodChipLabel('7d')).toBe('7 дней');
    expect(anomalyPeriodChipLabel('custom', '')).toBe('Свой диапазон');
  });
});
