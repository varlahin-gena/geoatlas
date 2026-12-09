import { describe, expect, it } from 'vitest';
import {
  actionHintForKind,
  geoCoordsValid,
  geoMissingKindLabel,
  geoMissingLogPlace,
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
});
