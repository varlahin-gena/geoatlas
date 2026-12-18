import type { SavedHunt, HuntMapState } from '@/api/hunts';
import { MAP_SUBNET_MASK_DEFAULT, normalizeMapGroupBy, normalizeSubnetMask } from '@/lib/mapGrouping';
import { MAP_VIEW_DEFAULTS, serializeMapViewSearch, type MapViewState } from '@/pages/Map/mapQuery';


export function mapViewToHuntState(view: {
  period: string;
  periodFrom: string;
  periodTo: string;
  groupBy: string;
  subnetMask?: number;
  filter: string;
  search: string;
  focusedCountry: string | null;
  maxArcs?: number;
}): HuntMapState {
  const groupBy = view.groupBy || 'city';
  return {
    period: view.period || '1d',
    period_from: view.periodFrom || undefined,
    period_to: view.periodTo || undefined,
    group_by: groupBy,
    subnet_mask:
      groupBy === 'subnet' ? normalizeSubnetMask(view.subnetMask ?? MAP_SUBNET_MASK_DEFAULT) : undefined,
    filter: view.filter || 'all',
    query: view.search?.trim() || undefined,
    country: view.focusedCountry?.trim() || undefined,
    limit: view.maxArcs || 5000,
  };
}

function huntStateToMapView(state: HuntMapState): Partial<MapViewState> {
  const groupBy = normalizeMapGroupBy(state.group_by || 'city');
  return {
    period: state.period || '1d',
    periodFrom: state.period_from || '',
    periodTo: state.period_to || '',
    groupBy,
    subnetMask:
      groupBy === 'subnet'
        ? normalizeSubnetMask(state.subnet_mask ?? MAP_SUBNET_MASK_DEFAULT)
        : MAP_SUBNET_MASK_DEFAULT,
    filter: (state.filter as MapViewState['filter']) || 'all',
    search: state.query || '',
    focusedCountry: state.country || null,
  };
}

export function huntMapHref(hunt: SavedHunt): string {
  const view = { ...MAP_VIEW_DEFAULTS, ...huntStateToMapView(hunt.map) };
  const sp = serializeMapViewSearch(view);
  // Keep the saved window in the address even when it matches the map default,
  // so «1 день, по городам» is not the same URL as the bare map.
  if (view.period) sp.set('period', view.period);
  if (view.groupBy) sp.set('group', view.groupBy);
  if (view.groupBy === 'subnet') sp.set('mask', String(view.subnetMask));
  const q = view.search.trim();
  if (q) sp.set('q', q);
  if (hunt.id) sp.set('hunt', hunt.id);
  return `/?${sp.toString()}`;
}
