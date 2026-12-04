import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type RefObject,
  type SetStateAction,
} from 'react';
import * as maplibregl from 'maplibre-gl';
import { MapboxOverlay } from '@deck.gl/mapbox';
import type { Theme } from '@/auth/theme';
import type { ToastKind } from '@/components/Toast';
import {
  DEFAULT_GLOBE_VIEW,
  DEFAULT_MAP_VIEW,
  MAP_STYLE_DARK,
  MAP_STYLE_LIGHT,
  basemapPinColor,
  emptyStyleFallback,
  hideBasemapCountryLabels,
  mapBasemapGroundCss,
} from './mapConstants';
import type { GeoFeatureCollection } from './mapHeatmap';
import {
  applyGlobeFitZoom,
  applyMapFitZoom,
  applyMapProjection,
  globeCullKey,
  pinBasemapBackground,
  readViewStateFromMap,
  styleSwapKeepProjection,
  syncGlobeLandSilhouette,
} from './mapViewport';
import './maplibreSetup';
import type { ViewState } from './mapTypes';
import { useGlobeAutoRotate } from './useGlobeAutoRotate';
import { localizeMapLibreControls } from './mapControlI18n';
import { exportMapPng as exportMapPngComposite } from './exportMapPng';

type ToastFn = (msg: string, kind?: ToastKind) => void;

/**
 * Imperative MapLibre + deck overlay lifecycle: init, basemap fallback,
 * theme upgrades, view-mode projection, and layer tick bumping.
 */
export function useMapLibreController(opts: {
  theme: Theme;
  viewMode: 'map' | 'globe';
  setViewMode: Dispatch<SetStateAction<'map' | 'globe'>>;
  autoRotate: boolean;
  toast: ToastFn;
  /** Country polygons for globe land silhouette (MapLibre fill). */
  countriesGeoJSON?: GeoFeatureCollection | null;
}) {
  const { theme, viewMode, setViewMode, autoRotate, toast, countriesGeoJSON = null } = opts;

  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const mapTilesFailedRef = useRef(true);
  const basemapOkRef = useRef(false);
  const lastThemeBasemapRef = useRef<string | null>(null);
  const heavyLayersRef = useRef(false);
  const basemapGenRef = useRef(0);
  const layersRefreshBusy = useRef(false);

  const [heavyCountryLayers, setHeavyCountryLayers] = useState(false);
  const [mapTilesFailed, setMapTilesFailed] = useState(true);
  const [mapReady, setMapReady] = useState(false);
  const [layersTick, setLayersTick] = useState(0);
  const globeViewRef = useRef<ViewState>({ ...DEFAULT_GLOBE_VIEW });
  const lastGlobeCullKeyRef = useRef('');

  const bumpLayersTick = useCallback(() => {
    setLayersTick((t) => t + 1);
  }, []);

  const {
    startGlobeAutoRotate,
    stopGlobeAutoRotate,
    userInteractingRef,
    viewModeRef,
    autoRotateRef,
  } = useGlobeAutoRotate({
    mapRef,
    viewMode,
    autoRotate,
    mapReady,
    globeViewRef,
  });

  heavyLayersRef.current = heavyCountryLayers;
  mapTilesFailedRef.current = mapTilesFailed;

  const beginRemoteBasemapUpgrade = useCallback((styleUrl: string) => {
    const map = mapRef.current;
    if (!map || !styleUrl) return;
    const gen = ++basemapGenRef.current;
    let settled = false;
    const center = map.getCenter();
    const zoom = map.getZoom();
    const bearing = map.getBearing();
    const pitch = map.getPitch();

    const restoreCameraForMode = (mode: 'map' | 'globe') => {
      // Flat-map fit zoom is far too high for globe — MapLibre blends globe→mercator
      // and auto-rotate looks like a flat map sliding sideways. Always re-fit globe.
      if (mode === 'globe') {
        const gvs = applyGlobeFitZoom(map, {
          longitude: center.lng,
          latitude: center.lat,
          bearing,
        });
        globeViewRef.current = gvs;
        lastGlobeCullKeyRef.current = globeCullKey(gvs.longitude, gvs.latitude);
        return;
      }
      map.jumpTo({ center, zoom, bearing, pitch });
    };

    const finishOk = () => {
      if (settled || gen !== basemapGenRef.current || !mapRef.current) return;
      settled = true;
      basemapOkRef.current = true;
      mapTilesFailedRef.current = false;
      setMapTilesFailed(false);
      try {
        hideBasemapCountryLabels(map);
        const mode = viewModeRef.current;
        applyMapProjection(map, mode);
        pinBasemapBackground(map, basemapPinColor(mode, theme));
        syncGlobeLandSilhouette(map, mode, countriesGeoJSON, theme);
        restoreCameraForMode(mode);
        map.triggerRepaint();
        map.once('idle', () => {
          try {
            hideBasemapCountryLabels(map);
            // Style settle can still drop projection/fog; re-assert without re-fitting.
            applyMapProjection(map, viewModeRef.current);
          } catch {
            /* ignore */
          }
        });
      } catch {
        /* ignore */
      }
      setLayersTick((t) => t + 1);
    };

    try {
      const mode = viewModeRef.current;
      // Token ground first so CARTO/Positron never paints a white frame over dark chrome.
      map.setStyle(emptyStyleFallback(mode, theme));
      map.once('style.load', () => {
        if (gen !== basemapGenRef.current || !mapRef.current) return;
        map.once('style.load', finishOk);
        try {
          // CARTO styles omit projection → inject so setStyle does not reset globe→mercator.
          // Globe: do not override background — it IS land; water fill paints oceans.
          const modeNow = viewModeRef.current;
          map.setStyle(
            styleUrl,
            styleSwapKeepProjection(modeNow, mapBasemapGroundCss(modeNow)),
          );
        } catch (e) {
          console.warn('Remote basemap setStyle failed:', e);
        }
      });
    } catch (e) {
      console.warn('Remote basemap upgrade failed to start:', e);
      return;
    }

    window.setTimeout(() => {
      if (settled || gen !== basemapGenRef.current || !mapRef.current) return;
      if (basemapOkRef.current) return;
      settled = true;
      mapTilesFailedRef.current = true;
      setMapTilesFailed(true);
      console.warn('Remote basemap slow/unavailable, keeping local style');
      try {
        const mode = viewModeRef.current;
        map.setStyle(emptyStyleFallback(mode, theme));
        applyMapProjection(map, mode);
        restoreCameraForMode(mode);
      } catch {
        /* ignore */
      }
      setLayersTick((t) => t + 1);
    }, 12000);
  }, [theme, countriesGeoJSON, viewModeRef]);

  // Init map once: local token-coloured style first (no white flash), then upgrade to CARTO.
  useEffect(() => {
    if (!mapContainer.current || mapRef.current) return;
    const host = mapContainer.current;
    host.innerHTML = '';

    lastThemeBasemapRef.current = theme;
    // Empty style until remote basemap settles (heatmap/land fill use this flag).
    setMapTilesFailed(true);
    mapTilesFailedRef.current = true;
    basemapOkRef.current = false;

    const vs = viewMode === 'globe' ? DEFAULT_GLOBE_VIEW : DEFAULT_MAP_VIEW;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: host,
        style: emptyStyleFallback(viewMode, theme),
        center: [vs.longitude, vs.latitude],
        zoom: vs.zoom,
        bearing: vs.bearing,
        pitch: vs.pitch,
        attributionControl: {},
        fadeDuration: 0,
        // MapLibre v6+: top-level preserveDrawingBuffer is ignored: basemap export goes black.
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
    } catch (e) {
      console.error('MapLibre init failed:', e);
      toast('Ошибка инициализации карты', 'error');
      return;
    }

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    localizeMapLibreControls(map.getContainer());
    map.once('load', () => {
      localizeMapLibreControls(map.getContainer());
    });
    mapRef.current = map;

    map.on('error', (e) => {
      const msg = (e && e.error && e.error.message) || String(e.error || '');
      if (!/Failed to fetch|NetworkError|AJAX|tile|style|load/i.test(msg) && !e.error) return;
      if (basemapOkRef.current) {
        console.warn('Basemap tile/style warning (keeping remote style)', e.error || e);
        return;
      }
      // Already on empty fallback: keep it; upgrade path will retry via theme/user.
      console.warn('Basemap upgrade error (keeping local style):', msg || e.error || e);
    });

    let readyOnce = false;
    const onReady = () => {
      if (readyOnce) return;
      readyOnce = true;
      try {
        hideBasemapCountryLabels(map);
      } catch {
        /* ignore */
      }

      if (viewModeRef.current === 'globe') {
        if (!applyMapProjection(map, 'globe')) {
          toast('Globe projection недоступен: остаёмся в 2D', 'error');
          setViewMode('map');
        } else {
          const gvs = applyGlobeFitZoom(map, {
            longitude: DEFAULT_GLOBE_VIEW.longitude,
            latitude: DEFAULT_GLOBE_VIEW.latitude,
            bearing: DEFAULT_GLOBE_VIEW.bearing,
          });
          globeViewRef.current = gvs;
          lastGlobeCullKeyRef.current = globeCullKey(gvs.longitude, gvs.latitude);
        }
      } else {
        applyMapProjection(map, 'map');
        applyMapFitZoom(map, { ...DEFAULT_MAP_VIEW });
      }

      const overlay = new MapboxOverlay({
        interleaved: false,
        layers: [],
        // Keep overlay pixels readable for PNG export (MapLibre already uses preserveDrawingBuffer).
        deviceProps: {
          webgl: { preserveDrawingBuffer: true },
        },
      });
      map.addControl(overlay as unknown as maplibregl.IControl);
      overlayRef.current = overlay;
      setMapReady(true);

      // Paint token bg first, then swap to CARTO (same path as theme changes).
      const remoteStyle = theme === 'light' ? MAP_STYLE_LIGHT : MAP_STYLE_DARK;
      beginRemoteBasemapUpgrade(remoteStyle);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const enable = () => {
            heavyLayersRef.current = true;
            setHeavyCountryLayers(true);
          };
          if (typeof requestIdleCallback === 'function') {
            requestIdleCallback(enable, { timeout: 120 });
          } else {
            enable();
          }
        });
      });

      if (viewModeRef.current === 'globe' && autoRotateRef.current) {
        startGlobeAutoRotate();
      }
    };

    if (map.isStyleLoaded()) onReady();
    else map.once('load', onReady);
    const t = window.setTimeout(() => {
      if (!readyOnce) onReady();
    }, 12000);

    map.on('move', () => {
      const vsNow = readViewStateFromMap(map);
      if (viewModeRef.current !== 'globe') return;
      globeViewRef.current = vsNow;
      const key = globeCullKey(vsNow.longitude, vsNow.latitude);
      if (key !== lastGlobeCullKeyRef.current) {
        lastGlobeCullKeyRef.current = key;
        bumpLayersTick();
      }
    });
    map.on('zoomend', () => {
      if (layersRefreshBusy.current) return;
      setLayersTick((tick) => tick + 1);
    });

    const onInteractStart = () => {
      userInteractingRef.current = true;
      stopGlobeAutoRotate();
    };
    const onInteractEnd = () => {
      userInteractingRef.current = false;
      if (viewModeRef.current === 'globe' && autoRotateRef.current) startGlobeAutoRotate();
    };
    map.on('mousedown', onInteractStart);
    map.on('mouseup', onInteractEnd);
    map.on('dragstart', onInteractStart);
    map.on('dragend', onInteractEnd);
    map.on('touchstart', onInteractStart);
    map.on('touchend', onInteractEnd);

    return () => {
      window.clearTimeout(t);
      stopGlobeAutoRotate();
      overlayRef.current = null;
      try {
        map.remove();
      } catch {
        /* ignore */
      }
      mapRef.current = null;
      setMapReady(false);
      heavyLayersRef.current = false;
      setHeavyCountryLayers(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Theme basemap: first load is handled in onReady; only react to later theme changes.
  useEffect(() => {
    if (!mapReady || !mapRef.current) return;
    if (lastThemeBasemapRef.current === null) {
      lastThemeBasemapRef.current = theme;
      return;
    }
    if (lastThemeBasemapRef.current === theme) return;
    lastThemeBasemapRef.current = theme;
    basemapOkRef.current = false;
    const styleUrl = theme === 'light' ? MAP_STYLE_LIGHT : MAP_STYLE_DARK;
    beginRemoteBasemapUpgrade(styleUrl);
  }, [theme, mapReady, beginRemoteBasemapUpgrade]);

  // View mode switch: never setStyle(empty) here: that races the CARTO upgrade
  // while mapTilesFailedRef is still true and wipes a loading/loaded basemap.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    stopGlobeAutoRotate();
    lastGlobeCullKeyRef.current = '';
    if (viewMode === 'globe') {
      if (!applyMapProjection(map, 'globe')) {
        toast('Globe projection недоступен', 'error');
        setViewMode('map');
        return;
      }
      pinBasemapBackground(map, basemapPinColor('globe', theme));
      syncGlobeLandSilhouette(map, 'globe', countriesGeoJSON, theme);
      const gvs = applyGlobeFitZoom(map, {
        longitude: globeViewRef.current.longitude ?? DEFAULT_GLOBE_VIEW.longitude,
        latitude: globeViewRef.current.latitude ?? DEFAULT_GLOBE_VIEW.latitude,
        bearing: globeViewRef.current.bearing ?? DEFAULT_GLOBE_VIEW.bearing,
      });
      globeViewRef.current = gvs;
      lastGlobeCullKeyRef.current = globeCullKey(gvs.longitude, gvs.latitude);
      if (autoRotate) startGlobeAutoRotate();
    } else {
      applyMapProjection(map, 'map');
      syncGlobeLandSilhouette(map, 'map', null, theme);
      pinBasemapBackground(map, basemapPinColor('map', theme));
      applyMapFitZoom(map, { ...DEFAULT_MAP_VIEW });
    }
    // Projection / style idle can re-enable CARTO symbols: keep them off.
    try {
      hideBasemapCountryLabels(map);
    } catch {
      /* ignore */
    }
    map.once('idle', () => {
      try {
        hideBasemapCountryLabels(map);
        applyMapProjection(map, viewModeRef.current);
      } catch {
        /* ignore */
      }
    });
    if (overlayRef.current) {
      overlayRef.current.setProps({ views: undefined });
    }
    setLayersTick((tick) => tick + 1);
    window.setTimeout(() => {
      try {
        map.resize();
      } catch {
        /* ignore */
      }
      applyMapProjection(map, viewModeRef.current);
      if (viewModeRef.current === 'globe') {
        const gvs = applyGlobeFitZoom(map, {
          longitude: globeViewRef.current.longitude ?? DEFAULT_GLOBE_VIEW.longitude,
          latitude: globeViewRef.current.latitude ?? DEFAULT_GLOBE_VIEW.latitude,
          bearing: globeViewRef.current.bearing ?? DEFAULT_GLOBE_VIEW.bearing,
        });
        globeViewRef.current = gvs;
        lastGlobeCullKeyRef.current = globeCullKey(gvs.longitude, gvs.latitude);
      } else {
        applyMapFitZoom(map);
      }
      try {
        map.triggerRepaint();
      } catch {
        /* ignore */
      }
      setLayersTick((tick) => tick + 1);
    }, 100);
  }, [
    viewMode,
    theme,
    countriesGeoJSON,
    mapReady,
    autoRotate,
    startGlobeAutoRotate,
    stopGlobeAutoRotate,
    toast,
    setViewMode,
    globeViewRef,
    viewModeRef,
  ]);

  // Countries often load after the map — attach land once GeoJSON arrives.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || viewMode !== 'globe') return;
    syncGlobeLandSilhouette(map, 'globe', countriesGeoJSON, theme);
  }, [countriesGeoJSON, mapReady, viewMode, theme]);

  function resetView() {
    const map = mapRef.current;
    if (!map) return;
    if (viewMode === 'globe') {
      const gvs = applyGlobeFitZoom(map, {
        longitude: DEFAULT_GLOBE_VIEW.longitude,
        latitude: DEFAULT_GLOBE_VIEW.latitude,
        bearing: DEFAULT_GLOBE_VIEW.bearing,
      });
      globeViewRef.current = gvs;
      lastGlobeCullKeyRef.current = globeCullKey(gvs.longitude, gvs.latitude);
    } else {
      applyMapFitZoom(map, { ...DEFAULT_MAP_VIEW });
    }
    setLayersTick((tick) => tick + 1);
  }

  async function exportPng() {
    const result = await exportMapPngComposite({
      map: mapRef.current,
      overlay: overlayRef.current,
      filename: `geoatlas-${Date.now()}.png`,
    });
    if (result === 'ok') {
      toast('PNG сохранён', 'success');
      return;
    }
    if (result === 'not-ready') {
      toast('Карта ещё не готова', 'warn');
      return;
    }
    if (result === 'tainted') {
      toast('Не удалось экспортировать: canvas недоступен (CORS подложки)', 'error');
      return;
    }
    toast('Не удалось экспортировать PNG', 'error');
  }

  return {
    mapContainer: mapContainer as RefObject<HTMLDivElement | null>,
    mapRef,
    overlayRef,
    layersRefreshBusy,
    heavyCountryLayers,
    mapTilesFailed,
    globeViewRef: globeViewRef as MutableRefObject<ViewState>,
    mapReady,
    layersTick,
    resetView,
    exportPng,
  };
}
