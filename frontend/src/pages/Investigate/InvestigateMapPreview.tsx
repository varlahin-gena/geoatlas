import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArcLayer, ScatterplotLayer } from '@deck.gl/layers';
import { MapboxOverlay } from '@deck.gl/mapbox';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import '@/pages/Map/maplibreSetup';
import type { MapLine } from '@/api/eventsTypes';
import { anomalyActionTone } from '@/pages/Anomalies/anomalyDisplay';
import {
  DEFAULT_MAP_VIEW,
  MAP_STYLE_DARK,
  MAP_STYLE_LIGHT,
  hideBasemapCountryLabels,
} from '@/pages/Map/mapConstants';
import { hasCoords, normalizeLonLat, statusRGB } from '@/pages/Map/mapLayers';

type PlotPoint = { position: [number, number]; color: [number, number, number, number] };

function lineStatus(line: MapLine): string {
  if (line.status === 'blocked' || line.status === 'allowed' || line.status === 'unknown') {
    return line.status;
  }
  if (line.blocked) return 'blocked';
  const tone = anomalyActionTone(line.last_action);
  if (tone === 'block') return 'blocked';
  if (tone === 'allow') return 'allowed';
  return 'unknown';
}

function lineColor(line: MapLine): [number, number, number, number] {
  const status = lineStatus(line);
  const rgb = statusRGB(status);
  return [rgb[0], rgb[1], rgb[2], status === 'unknown' ? 150 : 210];
}

function paintArcs(overlay: MapboxOverlay, lines: MapLine[]) {
  const points: PlotPoint[] = [];
  for (const line of lines) {
    const color = lineColor(line);
    points.push(
      { position: normalizeLonLat(line.src_lon ?? 0, line.src_lat ?? 0), color },
      { position: normalizeLonLat(line.dst_lon ?? 0, line.dst_lat ?? 0), color },
    );
  }
  overlay.setProps({
    layers: [
      new ArcLayer<MapLine>({
        id: 'investigate-preview-arcs',
        data: lines,
        pickable: false,
        greatCircle: true,
        wrapLongitude: true,
        getSourcePosition: (d) => normalizeLonLat(d.src_lon ?? 0, d.src_lat ?? 0),
        getTargetPosition: (d) => normalizeLonLat(d.dst_lon ?? 0, d.dst_lat ?? 0),
        getSourceColor: (d) => lineColor(d),
        getTargetColor: (d) => lineColor(d),
        getWidth: (d) => Math.min(3, 1 + Math.log10((d.count || 1) + 1)),
        widthUnits: 'pixels',
        getHeight: 0.35,
      }),
      new ScatterplotLayer<PlotPoint>({
        id: 'investigate-preview-points',
        data: points,
        pickable: false,
        radiusUnits: 'pixels',
        getPosition: (d) => d.position,
        getFillColor: (d) => d.color,
        getRadius: 4,
      }),
    ] as never[],
  });
}

function basemapStyle(): string {
  return document.documentElement.getAttribute('data-theme') === 'light'
    ? MAP_STYLE_LIGHT
    : MAP_STYLE_DARK;
}

type Props = {
  lines: MapLine[];
  settled: boolean;
  mapHref: string;
  onOpenMap: () => void;
};

/** Page-only geographic preview of this alert's peer arcs. Dock stays on the live map. */
export function InvestigateMapPreview({ lines, settled, mapHref, onOpenMap }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const plotted = useMemo(() => lines.filter(hasCoords).slice(0, 80), [lines]);
  const ready = settled && plotted.length > 0;

  useEffect(() => {
    const host = hostRef.current;
    if (!ready || !host) return;
    let map: maplibregl.Map;
    try {
      map = new maplibregl.Map({
        container: host,
        style: basemapStyle(),
        center: [DEFAULT_MAP_VIEW.longitude, DEFAULT_MAP_VIEW.latitude],
        zoom: 1.2,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        scrollZoom: false,
        keyboard: false,
        fadeDuration: 0,
      });
    } catch {
      return;
    }
    map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
    const overlay = new MapboxOverlay({ interleaved: false, layers: [] });
    map.addControl(overlay as unknown as maplibregl.IControl);

    const fit = () => {
      try {
        hideBasemapCountryLabels(map);
      } catch {
        /* style not ready */
      }
      paintArcs(overlay, plotted);
      const bounds = new maplibregl.LngLatBounds();
      for (const line of plotted) {
        bounds.extend(normalizeLonLat(line.src_lon ?? 0, line.src_lat ?? 0));
        bounds.extend(normalizeLonLat(line.dst_lon ?? 0, line.dst_lat ?? 0));
      }
      if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 28, maxZoom: 4.5, duration: 0 });
    };
    if (map.isStyleLoaded()) fit();
    else map.once('load', fit);

    const onTheme = (ev: Event) => {
      const next = (ev as CustomEvent<{ theme?: string }>).detail?.theme === 'light' ? 'light' : 'dark';
      map.setStyle(next === 'light' ? MAP_STYLE_LIGHT : MAP_STYLE_DARK);
      map.once('idle', fit);
    };
    document.addEventListener('ga-theme-change', onTheme);
    return () => {
      document.removeEventListener('ga-theme-change', onTheme);
      map.remove();
    };
  }, [ready, plotted]);

  if (!settled) {
    return (
      <div className="investigate-map-preview is-loading" aria-busy="true">
        <p className="hint">Загрузка карты…</p>
      </div>
    );
  }
  if (!ready) {
    return (
      <div className="investigate-map-preview is-empty">
        <p className="hint">Нет координат для превью</p>
        <Link to={mapHref} className="btn sm" onClick={onOpenMap}>
          На карте
        </Link>
      </div>
    );
  }
  return (
    <div className="investigate-map-preview">
      <div ref={hostRef} className="investigate-map-canvas" />
      <Link to={mapHref} className="investigate-map-open" onClick={onOpenMap}>
        Открыть на карте
      </Link>
    </div>
  );
}
