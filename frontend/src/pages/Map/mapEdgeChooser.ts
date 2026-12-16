import { edgeKey } from './mapAnomalyOverlay';
import type { MapLine } from './mapTypes';

export type EdgePickHit = {
  object?: unknown;
  layer?: { id?: string } | null;
};

const ARC_LAYER_IDS = new Set(['arcs', 'arcs-dim', 'arcs-hi']);

function isMapLine(v: unknown): v is MapLine {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.src === 'string' && typeof o.dst === 'string';
}

/** Label for chooser row: «A → B · N · статус». */
export function edgeChooserLabel(line: MapLine): string {
  const src = line.src_label || line.src || '?';
  const dst = line.dst_label || line.dst || '?';
  const n = line.count != null ? String(line.count) : '';
  const status =
    line.status === 'allowed'
      ? 'разрешено'
      : line.status === 'blocked'
        ? 'заблокировано'
        : '';
  return [src + ' → ' + dst, n, status].filter(Boolean).join(' · ');
}

/**
 * Collect unique MapLine hits under a pick, keeping `primary` first.
 * Caps at `limit` (default 8), rest sorted by event count desc.
 */
export function uniqueLinesFromEdgePicks(
  hits: EdgePickHit[] | null | undefined,
  primary: MapLine,
  limit = 8,
): MapLine[] {
  const byKey = new Map<string, MapLine>();
  const primaryKey = edgeKey(primary.src, primary.dst);
  byKey.set(primaryKey, primary);

  for (const hit of hits || []) {
    const layerId = hit.layer?.id;
    if (layerId && !ARC_LAYER_IDS.has(layerId)) continue;
    if (!isMapLine(hit.object)) continue;
    const key = edgeKey(hit.object.src, hit.object.dst);
    if (!byKey.has(key)) byKey.set(key, hit.object);
  }

  const rest = [...byKey.entries()]
    .filter(([k]) => k !== primaryKey)
    .map(([, line]) => line)
    .sort((a, b) => (b.count || 0) - (a.count || 0));

  return [primary, ...rest].slice(0, Math.max(1, limit));
}

export const EDGE_CHOOSER_PICK_RADIUS = 12;
/** deck.gl pickMultipleObjects `depth` (max objects under the pick). */
export const EDGE_CHOOSER_DEPTH = 24;
export const EDGE_CHOOSER_LAYER_IDS = ['arcs', 'arcs-dim', 'arcs-hi'] as const;
