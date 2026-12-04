import { describe, expect, it, vi } from 'vitest';
import {
  basemapPinColor,
  cartoLandBackgroundCss,
  emptyStyleFallback,
  hideBasemapCountryLabels,
  isBasemapTextLabelLayer,
  mapBasemapGroundCss,
} from './mapConstants';

describe('emptyStyleFallback', () => {
  it('embeds projection so setStyle does not reset globe→mercator', () => {
    expect(emptyStyleFallback('globe').projection).toEqual({ type: 'globe' });
    expect(emptyStyleFallback('map').projection).toEqual({ type: 'mercator' });
  });

  it('uses ocean colour on globe (continents come from ga-globe-land fill)', () => {
    expect(emptyStyleFallback('globe', 'dark').layers[0].paint?.['background-color']).toBe('#2C353C');
    expect(emptyStyleFallback('globe', 'light').layers[0].paint?.['background-color']).toBe('#d4dadc');
    expect(emptyStyleFallback('map').layers[0].paint?.['background-color']).not.toBe('#2C353C');
  });
});

describe('mapBasemapGroundCss', () => {
  it('skips background override on globe; pin uses ocean for land silhouette', () => {
    expect(mapBasemapGroundCss('globe')).toBeUndefined();
    expect(mapBasemapGroundCss('map')).toMatch(/^rgb\(/);
    expect(cartoLandBackgroundCss('dark')).toBe('#0e0e0e');
    expect(basemapPinColor('globe', 'dark')).toBe('#2C353C');
  });
});

describe('isBasemapTextLabelLayer', () => {
  it('matches CARTO place/road/water/poi text layers (incl. hyphen / globe ids)', () => {
    expect(isBasemapTextLabelLayer('place_country_1')).toBe(true);
    expect(isBasemapTextLabelLayer('place-country')).toBe(true);
    expect(isBasemapTextLabelLayer('place_city_r5')).toBe(true);
    expect(isBasemapTextLabelLayer('place_state')).toBe(true);
    expect(isBasemapTextLabelLayer('roadname_major')).toBe(true);
    expect(isBasemapTextLabelLayer('watername_ocean')).toBe(true);
    expect(isBasemapTextLabelLayer('poi_park')).toBe(true);
    expect(isBasemapTextLabelLayer('settlement-label')).toBe(true);
    expect(isBasemapTextLabelLayer('housenumber')).toBe(true);
    expect(isBasemapTextLabelLayer('water')).toBe(false);
    expect(isBasemapTextLabelLayer('boundary')).toBe(false);
  });
});

describe('hideBasemapCountryLabels', () => {
  it('hides every basemap symbol layer (fills stay)', () => {
    const setLayoutProperty = vi.fn();
    const map = {
      getStyle: () => ({
        layers: [
          { id: 'place_country_1', type: 'symbol' },
          { id: 'place-country', type: 'symbol' },
          { id: 'roadname_major', type: 'symbol' },
          { id: 'water', type: 'fill' },
          { id: 'place_continent', type: 'symbol' },
        ],
      }),
      getLayer: (id: string) => ({ id }),
      setLayoutProperty,
    };
    hideBasemapCountryLabels(map);
    expect(setLayoutProperty).toHaveBeenCalledWith('place_country_1', 'visibility', 'none');
    expect(setLayoutProperty).toHaveBeenCalledWith('place-country', 'visibility', 'none');
    expect(setLayoutProperty).toHaveBeenCalledWith('roadname_major', 'visibility', 'none');
    expect(setLayoutProperty).toHaveBeenCalledWith('place_continent', 'visibility', 'none');
    expect(setLayoutProperty).not.toHaveBeenCalledWith('water', 'visibility', 'none');
  });
});
