import { describe, expect, it } from 'vitest';
import { resolveGeoSearch } from './geoLookup';

describe('resolveGeoSearch', () => {
  it('rejects complete IPv4 with octet > 255 as invalid, not pending', () => {
    const r = resolveGeoSearch('', '999.1.1.1');
    expect(r.pending).toBeUndefined();
    expect(r.error).toMatch(/0–255/);
    expect(r.params).toBeUndefined();
  });

  it('keeps incomplete digit input pending', () => {
    const r = resolveGeoSearch('', '1.2.');
    expect(r.pending).toBe(true);
    expect(r.error).toBeUndefined();
  });

  it('accepts a normal IPv4', () => {
    const r = resolveGeoSearch('', '8.8.8.8');
    expect(r.params).toEqual({ ip: '8.8.8.8' });
    expect(r.ipLabel).toBe('8.8.8.8');
  });

  it('rejects CIDR with bad octet', () => {
    const r = resolveGeoSearch('', '999.0.0.0/24');
    expect(r.pending).toBeUndefined();
    expect(r.error).toMatch(/0–255/);
  });
});
