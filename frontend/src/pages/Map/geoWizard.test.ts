import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  abortableSleep,
  buildGeoCurlSnippet,
  classifyEmptyMap,
  formatNetworkHint,
  mapFetchErrorMessage,
  shouldShowGeoWizard,
  shouldSkipToGeoWizardDone,
} from './geoWizard';

describe('shouldShowGeoWizard', () => {
  it('shows for admin with empty geo and not dismissed', () => {
    expect(
      shouldShowGeoWizard({ isAdmin: true, dismissed: false, geoCount: 0 }),
    ).toBe(true);
  });

  it('hides for operator / dismissed / nonempty / unknown', () => {
    expect(
      shouldShowGeoWizard({ isAdmin: false, dismissed: false, geoCount: 0 }),
    ).toBe(false);
    expect(
      shouldShowGeoWizard({ isAdmin: true, dismissed: true, geoCount: 0 }),
    ).toBe(false);
    expect(
      shouldShowGeoWizard({ isAdmin: true, dismissed: false, geoCount: 10 }),
    ).toBe(false);
    expect(
      shouldShowGeoWizard({ isAdmin: true, dismissed: false, geoCount: null }),
    ).toBe(false);
  });

  it('forceOpen overrides dismiss and nonempty', () => {
    expect(
      shouldShowGeoWizard({
        isAdmin: true,
        dismissed: true,
        geoCount: 5,
        forceOpen: true,
      }),
    ).toBe(true);
  });
});

describe('shouldSkipToGeoWizardDone', () => {
  const ready = { count: 12, indexReady: true };

  it('advances only from the intro when geo is already loaded', () => {
    expect(shouldSkipToGeoWizardDone('why', ready)).toBe(true);
    expect(shouldSkipToGeoWizardDone('upload', ready)).toBe(false);
    expect(shouldSkipToGeoWizardDone('done', ready)).toBe(false);
  });

  it('stays on intro while geo is empty or unknown', () => {
    expect(shouldSkipToGeoWizardDone('why', null)).toBe(false);
    expect(shouldSkipToGeoWizardDone('why', { count: 0, indexReady: true })).toBe(false);
    expect(shouldSkipToGeoWizardDone('why', { count: 12, indexReady: false })).toBe(false);
  });
});

describe('mapFetchErrorMessage', () => {
  it('maps status and network errors to RU operator copy', () => {
    expect(mapFetchErrorMessage({ status: 429, message: 'too many' })).toMatch(/перегружен/);
    expect(mapFetchErrorMessage({ status: 500, message: 'boom' })).toMatch(/Ошибка сервера/);
    expect(mapFetchErrorMessage(new TypeError('Failed to fetch'))).toMatch(/Нет связи/);
    expect(mapFetchErrorMessage(new Error('ECONNREFUSED localhost:8080'))).toMatch(/Не удалось загрузить/);
  });
});

describe('classifyEmptyMap error', () => {
  it('offers retry on fetch error', () => {
    const err = classifyEmptyMap({
      loading: false,
      fetchError: 'Не удалось загрузить карту. Повторите запрос или сузьте период.',
      linesCount: 0,
      visibleCount: 0,
      rawPairs: 0,
      skippedNoGeo: 0,
      filterActive: false,
      searchError: '',
    });
    expect(err?.reason).toBe('error');
    expect(err?.action?.kind).toBe('retry-fetch');
  });
});

describe('classifyEmptyMap', () => {
  it('distinguishes no_geo from no_events', () => {
    const noGeo = classifyEmptyMap({
      loading: false,
      fetchError: null,
      linesCount: 0,
      visibleCount: 0,
      rawPairs: 12,
      skippedNoGeo: 12,
      filterActive: false,
      searchError: '',
      isAdmin: true,
    });
    expect(noGeo?.reason).toBe('no_geo');
    expect(noGeo?.action?.kind).toBe('open-geo-wizard');

    const noEvents = classifyEmptyMap({
      loading: false,
      fetchError: null,
      linesCount: 0,
      visibleCount: 0,
      rawPairs: 0,
      skippedNoGeo: 0,
      filterActive: false,
      searchError: '',
    });
    expect(noEvents?.reason).toBe('no_events');
    expect(noEvents?.action?.kind).toBe('set-period-7d');
  });

  it('gives operator a geo-missing CTA without upload', () => {
    const noGeo = classifyEmptyMap({
      loading: false,
      fetchError: null,
      linesCount: 0,
      visibleCount: 0,
      rawPairs: 4,
      skippedNoGeo: 4,
      filterActive: false,
      searchError: '',
      isAdmin: false,
    });
    expect(noGeo?.action?.kind).toBe('open-geo-missing');
  });

  it('reports filtered when lines exist but none visible', () => {
    const filtered = classifyEmptyMap({
      loading: false,
      fetchError: null,
      linesCount: 3,
      visibleCount: 0,
      rawPairs: 3,
      skippedNoGeo: 0,
      filterActive: true,
      searchError: '',
    });
    expect(filtered?.reason).toBe('filtered');
    expect(filtered?.action?.kind).toBe('reset-filters');
  });
});

describe('buildGeoCurlSnippet', () => {
  it('includes origin upload-geo path and geoatlas install dir', () => {
    const snip = buildGeoCurlSnippet('http://10.0.0.5:8080');
    expect(snip).toContain('http://10.0.0.5:8080/upload-geo');
    expect(snip).toContain('Authorization: Bearer $API_AUTH_TOKEN');
    expect(snip).toContain('cd /opt/geoatlas');
    expect(snip).toContain('@/opt/geoatlas/geoip.csv');
    expect(snip).not.toContain('network-monitor');
  });
});

describe('formatNetworkHint', () => {
  it('formats single and range', () => {
    expect(formatNetworkHint(0x0a000001, 0x0a000001)).toBe('10.0.0.1');
    expect(formatNetworkHint(0x0a000000, 0x0a0000ff)).toBe('10.0.0.0-10.0.0.255');
  });
});

describe('abortableSleep', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves after the delay', async () => {
    vi.useFakeTimers();
    const p = abortableSleep(1000);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(p).resolves.toBeUndefined();
  });

  it('rejects when aborted during wait', async () => {
    vi.useFakeTimers();
    const c = new AbortController();
    const p = abortableSleep(5000, c.signal);
    c.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects immediately if already aborted', async () => {
    const c = new AbortController();
    c.abort();
    await expect(abortableSleep(10, c.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
