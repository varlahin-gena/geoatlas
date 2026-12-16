import { describe, expect, it } from 'vitest';
import {
  actionHintForKind,
  geoCoordsValid,
  geoMissingEmptyDescription,
  geoMissingEmptyTitle,
  geoMissingKindLabel,
  geoMissingLogPlace,
  geoMissingSearchHit,
  isNullIsland,
} from './geoMissingDisplay';

describe('geoMissingDisplay', () => {
  it('maps kinds to Russian labels', () => {
    expect(geoMissingKindLabel('public_unknown')).toBe('Публичный');
    expect(geoMissingKindLabel('private')).toBe('Приватный');
    expect(geoMissingKindLabel('loopback')).toBe('Петля (loopback)');
    expect(geoMissingKindLabel('link_local')).toBe('Канальный (link-local)');
    expect(geoMissingKindLabel('multicast')).toBe('Мультикаст');
    expect(geoMissingKindLabel('')).toBe('н/д');
    expect(geoMissingKindLabel('custom')).toBe('custom');
  });

  it('joins log place fields', () => {
    expect(geoMissingLogPlace('Sydney', 'Австралия')).toBe('Sydney, Австралия');
    expect(geoMissingLogPlace('', 'Австралия')).toBe('Австралия');
    expect(geoMissingLogPlace()).toBe('н/д');
  });

  it('detects null island and validates coords', () => {
    expect(isNullIsland(0, 0)).toBe(true);
    expect(isNullIsland(55.7, 37.6)).toBe(false);
    expect(geoCoordsValid('0', '0').ok).toBe(false);
    expect(geoCoordsValid('55.7', '37.6')).toEqual({ ok: true, lat: 55.7, lon: 37.6 });
    expect(actionHintForKind('public_unknown')).toMatch(/базу|диапазон/i);
  });

  it('matches full IPv4 exactly and writes empty copy', () => {
    expect(geoMissingSearchHit('1.0.0.21', '1.0.0.21', '')).toBe(true);
    expect(geoMissingSearchHit('1.0.0.21', '1.0.0.217', '')).toBe(false);
    expect(geoMissingSearchHit('1.0.0', '1.0.0.217', '')).toBe(true);
    expect(
      geoMissingEmptyTitle({ filterOn: false, kind: 'all', search: '', period: '12h' }),
    ).toMatch(/пусто/i);
    expect(
      geoMissingEmptyTitle({ filterOn: true, kind: 'private', search: '', period: '7d' }),
    ).toMatch(/Приватн/);
    expect(geoMissingEmptyDescription({ filterOn: false, period: '12h' })).toMatch(/7 дней/);
  });
});
