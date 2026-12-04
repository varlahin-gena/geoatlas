import type * as maplibregl from 'maplibre-gl';
import {
  DEFAULT_GLOBE_VIEW,
  DEFAULT_MAP_VIEW,
  cartoOceanBackgroundCss,
  globeLandFillCss,
} from './mapConstants';
import type { ViewState } from './mapTypes';

export const GLOBE_LAND_SOURCE = 'ga-globe-land';
export const GLOBE_LAND_LAYER = 'ga-globe-land-fill';

function computeGlobeFitZoom(lat: number, width: number, height: number): number {
  const padding = 6;
  const w = Math.max(1, width || 1);
  const h = Math.max(1, height || 1);
  const targetDiameterPx = Math.max(64, Math.min(w, h) - padding * 2);
  const latClamped = Math.max(-60, Math.min(60, lat || 0));
  const mercatorScaleCorrection = Math.max(0.25, Math.cos((latClamped * Math.PI) / 180));
  const requiredWorldCircumferencePx = targetDiameterPx * Math.PI * mercatorScaleCorrection;
  return Math.log2(requiredWorldCircumferencePx / 512);
}

function computeMapFitZoom(width: number, height: number): number {
  const padding = 8;
  const w = Math.max(1, width || 1);
  const h = Math.max(1, height || 1);
  const targetPx = Math.max(64, Math.max(w, h) - padding * 2);
  return Math.log2(targetPx / 512);
}

export function applyGlobeFitZoom(
  map: maplibregl.Map,
  opts?: Partial<ViewState>,
): ViewState {
  try {
    map.resize();
  } catch {
    /* ignore */
  }
  const container = map.getContainer();
  const cur = map.getCenter();
  const lat = opts?.latitude ?? cur.lat ?? DEFAULT_GLOBE_VIEW.latitude;
  const lon = opts?.longitude ?? cur.lng ?? DEFAULT_GLOBE_VIEW.longitude;
  const bearing = opts?.bearing ?? DEFAULT_GLOBE_VIEW.bearing;
  const zoom = computeGlobeFitZoom(lat, container.clientWidth, container.clientHeight);
  const vs: ViewState = {
    longitude: lon,
    latitude: lat,
    zoom,
    pitch: 0,
    bearing: bearing || 0,
  };
  map.jumpTo({
    center: [lon, lat],
    zoom,
    bearing: bearing || 0,
    pitch: 0,
  });
  return vs;
}

export function applyMapFitZoom(
  map: maplibregl.Map,
  opts?: Partial<ViewState>,
): ViewState {
  try {
    map.resize();
  } catch {
    /* ignore */
  }
  const container = map.getContainer();
  const lon = opts?.longitude ?? DEFAULT_MAP_VIEW.longitude;
  const lat = opts?.latitude ?? DEFAULT_MAP_VIEW.latitude;
  const bearing = opts?.bearing ?? DEFAULT_MAP_VIEW.bearing;
  const zoom = computeMapFitZoom(container.clientWidth, container.clientHeight);
  const vs: ViewState = {
    longitude: lon,
    latitude: lat,
    zoom,
    pitch: 0,
    bearing: bearing || 0,
  };
  map.jumpTo({
    center: [lon, lat],
    zoom,
    bearing: bearing || 0,
    pitch: 0,
  });
  return vs;
}

export function projectionSpec(mode: 'map' | 'globe'): { type: 'globe' | 'mercator' } {
  return { type: mode === 'globe' ? 'globe' : 'mercator' };
}

/**
 * MapLibre v5+ broke `["geometry-type"]` in filters (oceans vanish). CARTO Dark Matter
 * still ships `["==", ["geometry-type"], "Polygon"]` on `water` — rewrite to `$type`.
 * @see https://github.com/maplibre/maplibre-gl-js/issues/5289
 */
export function migrateGeometryTypeFilter(filter: unknown): unknown {
  if (!Array.isArray(filter)) return filter;
  if (
    (filter[0] === '==' || filter[0] === '!=') &&
    Array.isArray(filter[1]) &&
    filter[1][0] === 'geometry-type'
  ) {
    return [filter[0], '$type', filter[2]];
  }
  return filter.map((part) => migrateGeometryTypeFilter(part));
}

/**
 * Inject projection + token background into remote styles.
 * CARTO omits projection (MapLibre resets to mercator) and briefly paints a light
 * clear colour before its own background layer — pin both during setStyle.
 */
export function styleSwapKeepProjection(mode: 'map' | 'globe', backgroundColor?: string) {
  return {
    transformStyle: (
      _previous: maplibregl.StyleSpecification | undefined,
      next: maplibregl.StyleSpecification,
    ): maplibregl.StyleSpecification => {
      const layers = [...(next.layers ?? [])];
      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        if (!layer) continue;
        const nextLayer = { ...layer };
        if ('filter' in nextLayer && nextLayer.filter != null) {
          nextLayer.filter = migrateGeometryTypeFilter(nextLayer.filter) as typeof nextLayer.filter;
        }
        if (backgroundColor && nextLayer.type === 'background') {
          nextLayer.paint = {
            ...(nextLayer.paint ?? {}),
            'background-color': backgroundColor,
          };
        }
        layers[i] = nextLayer;
      }
      if (backgroundColor && !layers.some((l) => l?.type === 'background')) {
        layers.unshift({
          id: 'ga-token-bg',
          type: 'background',
          paint: { 'background-color': backgroundColor },
        });
      }
      return {
        ...next,
        projection: projectionSpec(mode),
        layers,
      };
    },
  };
}

/** Re-colour every background layer (CARTO + token) after mode / theme swaps. */
export function pinBasemapBackground(map: maplibregl.Map, backgroundColor: string): void {
  const layers = map.getStyle()?.layers;
  if (!layers) return;
  for (const layer of layers) {
    if (layer.type !== 'background') continue;
    try {
      map.setPaintProperty(layer.id, 'background-color', backgroundColor);
    } catch {
      /* layer may vanish mid-style swap */
    }
  }
}

/** Minimal GeoJSON shape — accepts app `GeoFeatureCollection` without strict Feature typing. */
type LandGeoJSON = {
  type: string;
  features?: unknown[];
};

/**
 * Reliable continents on globe: MapLibre native fill (subdivides for the sphere).
 * CARTO water tiles are flaky on MapLibre 6 + Dark Matter filters — own land wins.
 */
export function syncGlobeLandSilhouette(
  map: maplibregl.Map,
  mode: 'map' | 'globe',
  geojson: LandGeoJSON | null | undefined,
  theme: 'light' | 'dark' = 'dark',
): void {
  const removeLand = () => {
    try {
      if (map.getLayer(GLOBE_LAND_LAYER)) map.removeLayer(GLOBE_LAND_LAYER);
    } catch {
      /* ignore */
    }
    try {
      if (map.getSource(GLOBE_LAND_SOURCE)) map.removeSource(GLOBE_LAND_SOURCE);
    } catch {
      /* ignore */
    }
  };

  if (mode !== 'globe' || !geojson?.features?.length) {
    removeLand();
    return;
  }

  pinBasemapBackground(map, cartoOceanBackgroundCss(theme));
  const landColor = globeLandFillCss(theme);

  try {
    const existing = map.getSource(GLOBE_LAND_SOURCE) as maplibregl.GeoJSONSource | undefined;
    if (existing && typeof existing.setData === 'function') {
      existing.setData(geojson as GeoJSON.GeoJSON);
    } else {
      removeLand();
      map.addSource(GLOBE_LAND_SOURCE, { type: 'geojson', data: geojson as GeoJSON.GeoJSON });
    }
  } catch (e) {
    console.warn('globe land source failed:', e);
    return;
  }

  if (map.getLayer(GLOBE_LAND_LAYER)) {
    try {
      map.setPaintProperty(GLOBE_LAND_LAYER, 'fill-color', landColor);
    } catch {
      /* ignore */
    }
    return;
  }

  const beforeId = map.getStyle()?.layers?.find((l) => l.type === 'symbol')?.id;
  try {
    map.addLayer(
      {
        id: GLOBE_LAND_LAYER,
        type: 'fill',
        source: GLOBE_LAND_SOURCE,
        paint: {
          'fill-color': landColor,
          'fill-opacity': 1,
        },
      },
      beforeId,
    );
  } catch (e) {
    console.warn('globe land layer failed:', e);
  }
}

export function applyMapProjection(map: maplibregl.Map, mode: 'map' | 'globe'): boolean {
  if (!('setProjection' in map) || typeof (map as maplibregl.Map & { setProjection?: unknown }).setProjection !== 'function') {
    return false;
  }
  try {
    const m = map as maplibregl.Map & {
      setProjection: (p: { type: string }) => void;
      setFog?: (fog: Record<string, unknown> | null) => void;
    };
    m.setProjection(projectionSpec(mode));
    if (typeof m.setFog === 'function') {
      if (mode === 'globe') {
        // Cool space + soft haze — not the same near-black as chrome, so the ocean sphere reads.
        m.setFog({
          color: 'rgba(26, 35, 50, 0.45)',
          'high-color': 'rgba(48, 62, 84, 0.2)',
          'horizon-blend': 0.02,
          'space-color': 'rgb(6, 8, 12)',
          'star-intensity': 0,
        });
      } else {
        m.setFog(null);
      }
    }
    return true;
  } catch (e) {
    console.warn('setProjection failed:', e);
    return false;
  }
}

export function readViewStateFromMap(map: maplibregl.Map): ViewState {
  const c = map.getCenter();
  return {
    longitude: ((c.lng + 540) % 360) - 180,
    latitude: c.lat,
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
  };
}

/** 0.25° grid — rebuild hemisphere culling only when the camera crosses a cell. */
export function globeCullKey(longitude?: number, latitude?: number): string {
  const lon = Math.round((longitude || 0) * 4) / 4;
  const lat = Math.round((latitude || 0) * 4) / 4;
  return `${lon}:${lat}`;
}
