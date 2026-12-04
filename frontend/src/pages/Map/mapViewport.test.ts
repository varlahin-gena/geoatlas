import { describe, expect, it } from 'vitest';
import {
  globeCullKey,
  projectionSpec,
  styleSwapKeepProjection,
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

  it('can pin a cooler ocean ground for globe without touching projection', () => {
    const { transformStyle } = styleSwapKeepProjection('globe', '#1a2332');
    const next = transformStyle(undefined, {
      version: 8,
      sources: {},
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: { 'background-color': 'rgb(19, 18, 9)' },
        },
      ],
    });
    expect(next.projection).toEqual({ type: 'globe' });
    expect(next.layers?.[0]).toMatchObject({
      paint: { 'background-color': '#1a2332' },
    });
  });
});
