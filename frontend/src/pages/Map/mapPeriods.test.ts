import { describe, expect, it } from 'vitest';
import {
  isPeriodPreset,
  normalizeMapPeriod,
  periodSelectSections,
  PERIOD_PRESET_IDS,
} from './mapPeriods';

describe('mapPeriods', () => {
  it('pins 1h / 1d / 7d as presets', () => {
    expect([...PERIOD_PRESET_IDS]).toEqual(['1h', '1d', '7d']);
    expect(isPeriodPreset('1d')).toBe(true);
    expect(isPeriodPreset('6h')).toBe(false);
  });

  it('periodSelectSections groups more into short / long + custom', () => {
    const s = periodSelectSections();
    expect(s.presets.map(([id]) => id)).toEqual(['1h', '1d', '7d']);
    expect(s.moreShort.map(([id]) => id)).toEqual(['3h', '6h', '12h']);
    expect(s.moreLong.map(([id]) => id)).toEqual(['3d', '14d', '30d']);
    expect(s.custom[0]).toBe('custom');
  });

  it('normalizeMapPeriod maps legacy minutes to 1h', () => {
    expect(normalizeMapPeriod('15m')).toBe('1h');
    expect(normalizeMapPeriod('7d')).toBe('7d');
  });
});
