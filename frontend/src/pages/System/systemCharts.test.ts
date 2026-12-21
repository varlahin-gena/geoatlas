import { describe, expect, it } from 'vitest';
import { clipSeriesToPeriod, formatChartAxisTimes, observePeriodMs, seriesAllZero, seriesYMax } from './systemFormat';

describe('seriesAllZero', () => {
  it('is false for empty / null-only and true for flat zeros', () => {
    expect(seriesAllZero([])).toBe(false);
    expect(seriesAllZero([[null, null]])).toBe(false);
    expect(seriesAllZero([[0, 0, 0]])).toBe(true);
    expect(seriesAllZero([[0, null, 0], [0, 0]])).toBe(true);
    expect(seriesAllZero([[0, 0.001]])).toBe(false);
    expect(seriesAllZero([[0], [1]])).toBe(false);
  });
});

describe('clipSeriesToPeriod', () => {
  it('drops future sentinel timestamps and points older than the window', () => {
    const now = 1_700_000_000;
    const aligned = {
      xs: [now - 8 * 86400, now - 3600, now, now + 2 * 365 * 86400],
      ys: [[1, 2, 3, 99]],
    };
    const clipped = clipSeriesToPeriod(aligned, '7d', now);
    expect(clipped.xs).toEqual([now - 3600, now]);
    expect(clipped.ys[0]).toEqual([2, 3]);
  });

  it('keeps an in-window series unchanged', () => {
    const now = 1_700_000_000;
    const aligned = { xs: [now - 60, now], ys: [[1, 2]] };
    expect(clipSeriesToPeriod(aligned, '1h', now)).toBe(aligned);
  });
});

describe('formatChartAxisTimes', () => {
  it('uses 24h ru-RU ticks without AM/PM', () => {
    const labels = formatChartAxisTimes([1_700_000_000, 1_700_003_600]);
    expect(labels.join(' ')).not.toMatch(/AM|PM|am|pm/i);
    expect(labels[0]).toMatch(/\d{1,2}:\d{2}/);
  });
});

describe('seriesYMax', () => {
  it('uses every series so a tall container is not clipped', () => {
    expect(seriesYMax([[100], [243_800_000, 190_000_000]])).toBe(243_800_000);
    expect(seriesYMax([[null as unknown as number, 0]])).toBe(0);
  });
});

describe('observePeriodMs', () => {
  it('maps observe period ids', () => {
    expect(observePeriodMs('1h')).toBe(3600_000);
    expect(observePeriodMs('7d')).toBe(7 * 24 * 3600_000);
  });
});
