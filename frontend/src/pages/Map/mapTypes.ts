import type { MapPoint, SeriesPoint } from '@/api/eventsTypes';
import type { ReputationHit } from '@/api/types';

export type {
  MapLine,
  MapPoint,
  SeriesPoint,
} from '@/api/eventsTypes';
export type { ReputationHit };

export interface MapPointEntry extends MapPoint {
  key: string;
}

type DetailKind = 'line' | 'point' | 'country';

export interface DetailRow {
  key: string;
  value: string;
  color?: string;
  hint?: string;
  onClick?: () => void;
}

export interface DetailSection {
  title?: string;
  rows: DetailRow[];
}

export interface DetailAction {
  label: string;
  onClick: () => void;
}

interface DetailHeroMetric {
  label: string;
  value: string;
  color?: string;
  /** Native tooltip / glossary hint. */
  hint?: string;
}

interface DetailHero {
  statusLabel?: string;
  statusColor?: string;
  metrics?: DetailHeroMetric[];
}

/** Structured endpoint block for line detail (replaces flat KV sections). */
export interface DetailEndpoint {
  side: 'src' | 'dst';
  label: string;
  primary: string;
  meta?: string;
  actions?: DetailAction[];
  onOpen?: () => void;
  reputation?: DetailRow[];
}

export interface DetailState {
  kind: DetailKind;
  title: string;
  sections: DetailSection[];
  actions: DetailAction[];
  hero?: DetailHero;
  /** Line detail: source/destination identity blocks. */
  endpoints?: DetailEndpoint[];
  /** Compact proto / rule / device tags. */
  chips?: string[];
  /** Line detail: keys for deck highlight (src → dst). */
  edgeSrc?: string;
  edgeDst?: string;
  countryKey?: string;
  sparklinePoints?: SeriesPoint[];
  sparklineLoading?: boolean;
  sparklineError?: string;
  bucketSec?: number;
}

export type RepFilterSide = 'any' | 'src' | 'dst' | 'both';

export interface ViewState {
  longitude: number;
  latitude: number;
  zoom: number;
  pitch: number;
  bearing: number;
}

export interface CountryCentroid {
  name: string;
  lat: number;
  lon: number;
  label: string;
  rank: number;
}
