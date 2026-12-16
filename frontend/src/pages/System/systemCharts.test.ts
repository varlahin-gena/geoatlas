import { describe, expect, it } from 'vitest';
import { seriesAllZero } from './systemFormat';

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
