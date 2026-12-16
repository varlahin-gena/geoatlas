import { describe, expect, it, vi } from 'vitest';

// Pure helpers live in mapLayers.ts next to deck layers; stub deck so vitest
// does not load WebGPU / wgsl_reflect.
vi.mock('@deck.gl/layers', () => ({
  ArcLayer: class ArcLayer {},
  GeoJsonLayer: class GeoJsonLayer {},
  ScatterplotLayer: class ScatterplotLayer {},
  TextLayer: class TextLayer {},
}));

import {
  arcCrossesAntimeridian,
  arcEndpointAlpha,
  arcPixelWidth,
  flowRankAlpha,
  greatCircleOffScreenOnMercator,
  hasCoords,
  partitionArcLinesForHighlight,
  statusRGB,
  topByCount,
  shouldUseGreatCircleArcOnMap,
  unwrapLonNear,
  normalizeLonLat,
  resolveNodeLonLat,
  buildLineCoordFallback,
  buildDisplayCoordMap,
  buildDeckLayers,
  isArcVisibleOnGlobe,
} from './mapLayers';
import type { MapLine } from './mapTypes';

describe('mapLayers helpers', () => {
  it('statusRGB maps blocked/unknown/allowed from tokens (fallback)', () => {
    expect(statusRGB('blocked')).toEqual([248, 81, 73]);
    expect(statusRGB('unknown')).toEqual([110, 118, 129]);
    expect(statusRGB('allowed')).toEqual([56, 148, 78]);
    expect(statusRGB(undefined)).toEqual([56, 148, 78]);
  });

  it('flowRankAlpha stays quiet (22–92)', () => {
    expect(flowRankAlpha(0, 1)).toBe(92);
    expect(flowRankAlpha(0, 5)).toBe(92);
    expect(flowRankAlpha(4, 5)).toBe(22);
  });

  it('arcEndpointAlpha: volume-first; block slight nudge; target fades; dim siblings', () => {
    const allowSrc = arcEndpointAlpha(100, 'allowed', 'source', 'normal', false);
    const allowTgt = arcEndpointAlpha(100, 'allowed', 'target', 'normal', false);
    const blockSrc = arcEndpointAlpha(100, 'blocked', 'source', 'normal', false);
    // Allow stays near rank alpha (was crushed at 0.55); block only a light lift.
    expect(allowSrc).toBeGreaterThanOrEqual(90);
    expect(blockSrc).toBeGreaterThan(allowSrc);
    expect(blockSrc / allowSrc).toBeLessThan(1.2);
    expect(allowTgt).toBeLessThan(allowSrc);
    expect(arcEndpointAlpha(100, 'allowed', 'source', 'dim', false)).toBeLessThan(
      Math.round(allowSrc * 0.5),
    );
    expect(arcEndpointAlpha(100, 'blocked', 'source', 'highlight', false)).toBeGreaterThan(
      blockSrc,
    );
  });

  it('arcPixelWidth stays thin; count owns weight; highlight lifts', () => {
    const allow = arcPixelWidth(16, 'allowed', 'normal', false);
    const block = arcPixelWidth(16, 'blocked', 'normal', false);
    expect(allow).toBeLessThanOrEqual(3);
    expect(block).toBe(allow);
    expect(arcPixelWidth(16, 'allowed', 'highlight', false)).toBeGreaterThan(allow + 2);
    expect(arcPixelWidth(16, 'allowed', 'dim', false)).toBeLessThan(allow);
  });

  it('partitionArcLinesForHighlight puts open edges in the top layer set', () => {
    const lines: MapLine[] = [
      { src: 'a', dst: 'b', count: 3 },
      { src: 'c', dst: 'd', count: 9 },
      { src: 'e', dst: 'f', count: 1 },
    ];
    const { rest, highlighted } = partitionArcLinesForHighlight(lines, ['c\0d']);
    expect(highlighted.map((l) => l.src)).toEqual(['c']);
    expect(rest.map((l) => l.src)).toEqual(['a', 'e']);
    expect(partitionArcLinesForHighlight(lines, undefined).highlighted).toEqual([]);
  });

  it('hasCoords rejects missing or zero endpoints', () => {
    expect(
      hasCoords({
        src: 'a',
        dst: 'b',
        src_lat: 55,
        src_lon: 37,
        dst_lat: 52,
        dst_lon: 13,
      }),
    ).toBe(true);
    expect(hasCoords({ src: 'a', dst: 'b' })).toBe(false);
    expect(
      hasCoords({
        src: 'a',
        dst: 'b',
        src_lat: 0,
        src_lon: 0,
        dst_lat: 1,
        dst_lon: 2,
      }),
    ).toBe(false);
  });

  it('topByCount keeps highest count lines', () => {
    const lines: MapLine[] = [
      { src: 'a', dst: 'b', count: 1 },
      { src: 'c', dst: 'd', count: 9 },
      { src: 'e', dst: 'f', count: 3 },
    ];
    expect(topByCount(lines, 2).map((l) => l.count)).toEqual([9, 3]);
    expect(topByCount(lines, 10)).toHaveLength(3);
  });

  it('normalizeLonLat swaps out-of-range latitude', () => {
    expect(normalizeLonLat(92.8672, 56.0184)).toEqual([92.8672, 56.0184]);
    expect(normalizeLonLat(56.0184, 92.8672)).toEqual([92.8672, 56.0184]);
  });

  it('resolveNodeLonLat prefers line fallback when points map diverges', () => {
    const lines: MapLine[] = [
      {
        src: '1.2.3.4',
        dst: '10.93.0.49',
        src_lat: 40.7,
        src_lon: -74.0,
        dst_lat: 56.0184,
        dst_lon: 92.8672,
        count: 5,
      },
    ];
    const fallback = buildLineCoordFallback(lines);
    const points = {
      '1.2.3.4': { lat: 89, lon: 10, count: 5 },
      '10.93.0.49': { lat: 56.0184, lon: 92.8672, count: 5 },
    };
    expect(resolveNodeLonLat('1.2.3.4', undefined, undefined, points, fallback)).toEqual([
      -74.0, 40.7,
    ]);
    expect(resolveNodeLonLat('10.93.0.49', undefined, undefined, points, fallback)).toEqual([
      92.8672, 56.0184,
    ]);
  });

  it('arcCrossesAntimeridian detects Pacific routes crossing ±180°', () => {
    // Kazan → Apia (short path east through Asia / Pacific)
    expect(arcCrossesAntimeridian(49.1, -171.8)).toBe(true);
    // Moscow → Berlin — stays in Europe
    expect(arcCrossesAntimeridian(37.6, 13.4)).toBe(false);
    // Sydney → Los Angeles — short path east across Pacific
    expect(arcCrossesAntimeridian(151.2, -118.2)).toBe(true);
  });

  it('greatCircleOffScreenOnMercator flags polar-routing transatlantic arcs', () => {
    expect(greatCircleOffScreenOnMercator(15.2, 54.5, -105.2, 54.5)).toBe(true);
    expect(greatCircleOffScreenOnMercator(37.6, 55.75, -98.5, 39.8)).toBe(true);
    expect(greatCircleOffScreenOnMercator(13.4, 52.5, 37.6, 55.75)).toBe(false);
  });

  it('unwrapLonNear takes the short path across the date line', () => {
    expect(unwrapLonNear(49.1, -171.8)).toBeCloseTo(188.2, 5);
    expect(unwrapLonNear(151.2, -118.2)).toBeCloseTo(241.8, 5);
    expect(unwrapLonNear(37.6, 13.4)).toBeCloseTo(13.4, 5);
  });

  it('shouldUseGreatCircleArcOnMap is always false (2D uses flat arcs)', () => {
    expect(shouldUseGreatCircleArcOnMap(49.1, 55.8, -171.8, -13.8)).toBe(false);
    expect(shouldUseGreatCircleArcOnMap(15.2, 54.5, -105.2, 54.5)).toBe(false);
    expect(shouldUseGreatCircleArcOnMap(13.4, 52.5, 37.6, 55.75)).toBe(false);
  });

  it('buildDisplayCoordMap spreads co-located nodes', () => {
    const points = [
      { key: '10.72.0.1', lon: 38.8, lat: 45.1, count: 1 },
      { key: '10.72.0.2', lon: 38.8004, lat: 45.0996, count: 2 },
      { key: '8.8.8.8', lon: -122.1, lat: 37.4, count: 1 },
    ];
    const map = buildDisplayCoordMap(points);
    const a = map.get('10.72.0.1');
    const b = map.get('10.72.0.2');
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();
    expect(a![0]).not.toBeCloseTo(b![0], 3);
    expect(map.get('8.8.8.8')).toEqual([-122.1, 37.4]);
  });
});

describe('isArcVisibleOnGlobe', () => {
  it('keeps long-haul RU→AU when the Asia face is in view', () => {
    // ~130° angular span — previously culled by Math.PI*0.55 (~99°).
    const line: MapLine = {
      src: 'ru',
      dst: 'au',
      src_lat: 55.7,
      src_lon: 37.6,
      dst_lat: -25.3,
      dst_lon: 133.8,
      count: 1,
      status: 'allowed',
    };
    expect(isArcVisibleOnGlobe(line, 100, 10, {})).toBe(true);
  });

  it('drops arcs when both ends are on the back hemisphere', () => {
    const line: MapLine = {
      src: 'a',
      dst: 'b',
      src_lat: 0,
      src_lon: 170,
      dst_lat: 10,
      dst_lon: -170,
      count: 1,
    };
    // Looking at the Atlantic (0,0) — Pacific endpoints sit behind.
    expect(isArcVisibleOnGlobe(line, 0, 0, {})).toBe(false);
  });
});

describe('buildDeckLayers truncation', () => {
  const globeView = { longitude: 0, latitude: 0, zoom: 1, pitch: 0, bearing: 0 };

  function makeLines(n: number): MapLine[] {
    return Array.from({ length: n }, (_, i) => ({
      src: `s${i}`,
      dst: `d${i}`,
      src_lat: 10,
      src_lon: 10,
      dst_lat: 20,
      dst_lon: 20,
      count: n - i,
      status: 'allowed' as const,
    }));
  }

  it('reports shown/total when maxArcs truncates', () => {
    const lines = makeLines(5);
    const points = Object.fromEntries(
      lines.flatMap((l) => [
        [l.src, { lat: 10, lon: 10, count: 1 }],
        [l.dst, { lat: 20, lon: 20, count: 1 }],
      ]),
    );
    const result = buildDeckLayers({
      mode: 'map',
      lines,
      points,
      countriesGeoJSON: null,
      showHeatmap: false,
      showCountryLabels: false,
      monoArcColor: true,
      repColorArcs: false,
      groupBy: 'ip',
      focusedCountry: null,
      mapTilesFailed: false,
      heavyCountryLayersAllowed: true,
      theme: 'dark',
      globeView,
      maxArcs: 2,
      onLineClick: () => {},
      onPointClick: () => {},
      onCountryClick: () => {},
    });
    expect(result.total).toBe(5);
    expect(result.shown).toBe(2);
    expect(result.layers.length).toBeGreaterThan(0);
  });
});
