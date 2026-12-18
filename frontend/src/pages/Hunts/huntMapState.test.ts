import { describe, expect, it } from 'vitest';
import type { SavedHunt } from '@/api/hunts';
import { huntMapHref } from './huntMapState';

function hunt(partial: Partial<SavedHunt> & Pick<SavedHunt, 'map'>): SavedHunt {
  return {
    id: 'hunt-1',
    name: 'Проверка городов 1д',
    schedule: { enabled: false, interval_min: 60, edge_threshold: 0, edge_ratio: 3 },
    ...partial,
  };
}

describe('huntMapHref', () => {
  it('writes the default day and city view plus the hunt id', () => {
    const href = huntMapHref(
      hunt({
        id: 'abc',
        map: { period: '1d', group_by: 'city', filter: 'all' },
      }),
    );
    const sp = new URLSearchParams(href.slice(2));
    expect(href.startsWith('/?')).toBe(true);
    expect(sp.get('period')).toBe('1d');
    expect(sp.get('group')).toBe('city');
    expect(sp.get('hunt')).toBe('abc');
    expect(sp.get('q')).toBeNull();
    expect(sp.get('filter')).toBeNull();
  });

  it('keeps the saved query in the address', () => {
    const href = huntMapHref(
      hunt({
        map: {
          period: '7d',
          group_by: 'ip',
          filter: 'blocked',
          query: 'city:Новосибирск',
        },
      }),
    );
    const sp = new URLSearchParams(href.slice(href.indexOf('?') + 1));
    expect(sp.get('period')).toBe('7d');
    expect(sp.get('group')).toBe('ip');
    expect(sp.get('filter')).toBe('blocked');
    expect(sp.get('q')).toBe('city:Новосибирск');
    expect(sp.get('hunt')).toBe('hunt-1');
  });
});
