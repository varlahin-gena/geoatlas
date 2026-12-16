import { describe, expect, it } from 'vitest';
import {
  assessMapQueryCost,
  effectiveMapLimit,
  mapQueryWarning,
} from './mapQueryCost';

describe('assessMapQueryCost', () => {
  it('marks ip+6h as heavy', () => {
    const cost = assessMapQueryCost({
      period: '6h',
      periodFrom: '',
      periodTo: '',
      groupBy: 'ip',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    expect(cost.tier).toBe('heavy');
    expect(cost.limitCap).toBe(3000);
  });

  it('marks city_country+6h as heavy', () => {
    const cost = assessMapQueryCost({
      period: '6h',
      periodFrom: '',
      periodTo: '',
      groupBy: 'city_country',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    expect(cost.tier).toBe('heavy');
  });

  it('marks ip+3d without filter as medium (not scare-banner heavy)', () => {
    const cost = assessMapQueryCost({
      period: '3d',
      periodFrom: '',
      periodTo: '',
      groupBy: 'ip',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    expect(cost.tier).toBe('medium');
  });

  it('raises cap when filter present on heavy query', () => {
    const cost = assessMapQueryCost({
      period: '7d',
      periodFrom: '',
      periodTo: '',
      groupBy: 'ip',
      search: 'src_ip:10.0.0.1',
      focusedCountry: null,
      repActive: false,
    });
    expect(cost.tier).toBe('heavy');
    expect(cost.limitCap).toBe(8000);
  });

  it('city+1d stays light', () => {
    const cost = assessMapQueryCost({
      period: '1d',
      periodFrom: '',
      periodTo: '',
      groupBy: 'city',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    expect(cost.tier).toBe('light');
  });
});

describe('effectiveMapLimit', () => {
  it('caps heavy requests', () => {
    const cost = assessMapQueryCost({
      period: '1h',
      periodFrom: '',
      periodTo: '',
      groupBy: 'ip',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    const { applied, capped } = effectiveMapLimit(20000, cost);
    expect(capped).toBe(true);
    expect(applied).toBe(3000);
  });
});

describe('mapQueryWarning', () => {
  it('returns message for heavy capped query', () => {
    const cost = assessMapQueryCost({
      period: '6h',
      periodFrom: '',
      periodTo: '',
      groupBy: 'ip',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    const msg = mapQueryWarning({
      cost,
      requestedLimit: 5000,
      effectiveLimit: 3000,
      limitCapped: true,
      source: 'ip_live_ip',
      groupBy: 'ip',
    });
    expect(msg).toMatch(/Лимит дуг снижен/);
    expect(msg).toMatch(/группировка по IP/);
    expect(msg).toMatch(/3.?000/);
    expect(msg).toMatch(/«Город» или «Страна»/);
  });

  it('stays quiet for ip+3d when limit was not capped', () => {
    const cost = assessMapQueryCost({
      period: '3d',
      periodFrom: '',
      periodTo: '',
      groupBy: 'ip',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    expect(cost.tier).toBe('medium');
    expect(
      mapQueryWarning({
        cost,
        requestedLimit: 5000,
        effectiveLimit: 5000,
        limitCapped: false,
        groupBy: 'ip',
      }),
    ).toBeNull();
  });

  it('does not scare on uncapped medium high limit', () => {
    const cost = assessMapQueryCost({
      period: '6h',
      periodFrom: '',
      periodTo: '',
      groupBy: 'city',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    expect(cost.tier).toBe('medium');
    expect(
      mapQueryWarning({
        cost,
        requestedLimit: 10000,
        effectiveLimit: 10000,
        limitCapped: false,
        groupBy: 'city',
      }),
    ).toBeNull();
  });

  it('warns extreme heavy even without cap', () => {
    const cost = assessMapQueryCost({
      period: '7d',
      periodFrom: '',
      periodTo: '',
      groupBy: 'ip',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    expect(cost.tier).toBe('heavy');
    const msg = mapQueryWarning({
      cost,
      requestedLimit: 3000,
      effectiveLimit: 3000,
      limitCapped: false,
      groupBy: 'ip',
    });
    expect(msg).toMatch(/Тяжёлый запрос/);
    expect(msg).toMatch(/7\+ дней/);
  });

  it('returns null for light city day', () => {
    const cost = assessMapQueryCost({
      period: '1d',
      periodFrom: '',
      periodTo: '',
      groupBy: 'city',
      search: '',
      focusedCountry: null,
      repActive: false,
    });
    expect(
      mapQueryWarning({
        cost,
        requestedLimit: 5000,
        effectiveLimit: 5000,
        limitCapped: false,
        source: 'geo_city',
        groupBy: 'city',
      }),
    ).toBeNull();
  });
});
