import { describe, expect, it } from 'vitest';
import type { SavedHunt } from '@/api/hunts';
import {
  compareHunts,
  extractHuntPlace,
  huntCardSubtitle,
  huntCardTitle,
  huntCountAccusative,
  huntLastRunLabel,
  huntMatchesQuery,
  huntOperatorError,
  huntQueryLabel,
  huntScheduleSummary,
} from './huntDisplay';

describe('huntDisplay', () => {
  const base = {
    id: '1',
    name: 'Скан ночью',
    map: {
      period: '1h',
      group_by: 'city',
      filter: 'blocked',
      query: 'city:Новосибирск',
    },
    schedule: { enabled: false, interval_min: 60, edge_threshold: 0, edge_ratio: 3 },
  } as SavedHunt;

  it('uses only the saved name as card title (not place from query)', () => {
    expect(extractHuntPlace(base.map)).toBe('Новосибирск');
    expect(huntCardTitle(base)).toBe('Скан ночью');
    expect(huntCardSubtitle(base.map)).toBe('1 час, заблокированные, по городам');
    expect(huntQueryLabel(base.map)).toBe('город Новосибирск');
  });

  it('falls back to Охота without a name', () => {
    expect(
      huntCardTitle({
        ...base,
        name: '',
        map: { period: '1d', group_by: 'city', filter: 'all' },
      }),
    ).toBe('Охота');
  });

  it('summarizes schedule in human language', () => {
    expect(huntScheduleSummary(base)).toBe('Вручную');
    expect(
      huntScheduleSummary({
        ...base,
        schedule: { enabled: true, interval_min: 60, edge_threshold: 10, edge_ratio: 2 },
      }),
    ).toBe('каждые 1 ч · алерт если ≥10 связей или рост ×2');
    expect(huntLastRunLabel(base).label).toBe('Ещё не запускали');
    expect(huntLastRunLabel(base).breached).toBe(false);
  });

  it('matches query across name and notes', () => {
    expect(huntMatchesQuery({ ...base, notes: 'ночная смена' }, 'ночн')).toBe(true);
    expect(huntMatchesQuery(base, 'xyz')).toBe(false);
  });

  it('sorts by schedule then name', () => {
    const scheduled = {
      ...base,
      id: '2',
      name: 'Ааа',
      schedule: { enabled: true, interval_min: 60, edge_threshold: 0, edge_ratio: 3 },
    } as SavedHunt;
    expect(compareHunts(base, scheduled, 'schedule')).toBeGreaterThan(0);
  });

  it('counts hunts in the accusative for confirm titles', () => {
    expect(huntCountAccusative(1)).toBe('1 охоту');
    expect(huntCountAccusative(2)).toBe('2 охоты');
    expect(huntCountAccusative(5)).toBe('5 охот');
    expect(huntCountAccusative(11)).toBe('11 охот');
    expect(huntCountAccusative(21)).toBe('21 охоту');
  });

  it('maps network errors for operators', () => {
    expect(huntOperatorError(new Error('Failed to fetch'), 'fallback')).toBe(
      'Нет связи с сервером',
    );
    expect(huntOperatorError(new Error('Охота занята'), 'fallback')).toBe('Охота занята');
  });
});
