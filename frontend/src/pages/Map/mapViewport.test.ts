import { describe, expect, it, vi } from 'vitest';
import {
  GLOBE_LAND_LAYER,
  GLOBE_LAND_SOURCE,
  globeCullKey,
  migrateGeometryTypeFilter,
  projectionSpec,
  styleSwapKeepProjection,
  syncGlobeLandSilhouette,
} from './mapViewport';

describe('globeCullKey', () => {
  it('is stable inside a 0.25° cell', () => {
    const a = globeCullKey(10.0, 50.0);
    expect(globeCullKey(10.12, 50.12)).toBe(a);
  });

  it('changes when longitude crosses a 0.25° boundary', () => {
    expect(globeCullKey(10.0, 50.0)).not.toBe(globeCullKey(10.2, 50.0));
  });
});

describe('styleSwapKeepProjection', () => {
  it('injects globe projection into styles that omit it', () => {
    const { transformStyle } = styleSwapKeepProjection('globe');
    const next = transformStyle(undefined, {
      version: 8,
      sources: {},
      layers: [],
    });
    expect(next.projection).toEqual({ type: 'globe' });
    expect(projectionSpec('map')).toEqual({ type: 'mercator' });
  });

  it('pins background-color to the token ground during remote style swap', () => {
    const { transformStyle } = styleSwapKeepProjection('map', 'rgb(19, 18, 9)');
    const next = transformStyle(undefined, {
      version: 8,
      sources: {},
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: { 'background-color': '#ffffff' },
        },
      ],
    });
    expect(next.layers?.[0]).toMatchObject({
      id: 'background',
      type: 'background',
      paint: { 'background-color': 'rgb(19, 18, 9)' },
    });
  });

  it('inserts a token background layer when the remote style has none', () => {
    const { transformStyle } = styleSwapKeepProjection('map', 'rgb(19, 18, 9)');
    const next = transformStyle(undefined, {
      version: 8,
      sources: {},
      layers: [{ id: 'water', type: 'fill', source: 'x', paint: {} }],
    });
    expect(next.layers?.[0]).toMatchObject({
      id: 'ga-token-bg',
      type: 'background',
      paint: { 'background-color': 'rgb(19, 18, 9)' },
    });
  });

  it('leaves CARTO land background untouched when no override is passed', () => {
    const { transformStyle } = styleSwapKeepProjection('globe');
    const next = transformStyle(undefined, {
      version: 8,
      sources: {},
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: { 'background-color': '#0e0e0e' },
        },
      ],
    });
    expect(next.projection).toEqual({ type: 'globe' });
    expect(next.layers?.[0]).toMatchObject({
      paint: { 'background-color': '#0e0e0e' },
    });
  });

  it('rewrites CARTO water geometry-type filter to $type (MapLibre v5+)', () => {
    const { transformStyle } = styleSwapKeepProjection('globe');
    const next = transformStyle(undefined, {
      version: 8,
      sources: {},
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: { 'background-color': '#0e0e0e' },
        },
        {
          id: 'water',
          type: 'fill',
          source: 'protomaps',
          'source-layer': 'water',
          filter: ['==', ['geometry-type'], 'Polygon'],
          paint: { 'fill-color': '#2C353C' },
        },
      ],
    });
    expect(next.layers?.[1]).toMatchObject({
      id: 'water',
      filter: ['==', '$type', 'Polygon'],
    });
  });
});

describe('migrateGeometryTypeFilter', () => {
  it('rewrites == / != geometry-type and walks nested all/any', () => {
    expect(migrateGeometryTypeFilter(['==', ['geometry-type'], 'Polygon'])).toEqual([
      '==',
      '$type',
      'Polygon',
    ]);
    expect(migrateGeometryTypeFilter(['!=', ['geometry-type'], 'LineString'])).toEqual([
      '!=',
      '$type',
      'LineString',
    ]);
    expect(
      migrateGeometryTypeFilter([
        'all',
        ['==', ['geometry-type'], 'Polygon'],
        ['!=', 'class', 'dock'],
      ]),
    ).toEqual(['all', ['==', '$type', 'Polygon'], ['!=', 'class', 'dock']]);
  });
});

describe('syncGlobeLandSilhouette', () => {
  it('adds a MapLibre land fill on globe and removes it on map', () => {
    const layers: Array<{ id: string; type: string }> = [
      { id: 'background', type: 'background' },
    ];
    const sources = new Map<string, unknown>();
    const map = {
      getStyle: () => ({ layers }),
      getLayer: (id: string) => layers.find((l) => l.id === id),
      getSource: (id: string) => sources.get(id),
      setPaintProperty: vi.fn(),
      addSource: (id: string, spec: unknown) => {
        sources.set(id, { ...((spec as object) || {}), setData: vi.fn() });
      },
      removeSource: (id: string) => {
        sources.delete(id);
      },
      addLayer: (layer: { id: string; type: string }) => {
        layers.push(layer);
      },
      removeLayer: (id: string) => {
        const i = layers.findIndex((l) => l.id === id);
        if (i >= 0) layers.splice(i, 1);
      },
    };

    const geo = {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Polygon' as const, coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
        },
      ],
    };

    syncGlobeLandSilhouette(map as never, 'globe', geo, 'dark');
    expect(sources.has(GLOBE_LAND_SOURCE)).toBe(true);
    expect(layers.some((l) => l.id === GLOBE_LAND_LAYER)).toBe(true);
    expect(map.setPaintProperty).toHaveBeenCalledWith(
      'background',
      'background-color',
      '#2C353C',
    );

    syncGlobeLandSilhouette(map as never, 'map', geo, 'dark');
    expect(sources.has(GLOBE_LAND_SOURCE)).toBe(false);
    expect(layers.some((l) => l.id === GLOBE_LAND_LAYER)).toBe(false);
  });
});
