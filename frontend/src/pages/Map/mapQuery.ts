import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import {
  MAP_GROUP_BY_DEFAULT,
  MAP_SUBNET_MASK_DEFAULT,
  isMapGroupBy,
  normalizeMapGroupBy,
  normalizeSubnetMask,
  type MapGroupBy,
} from '@/lib/mapGrouping';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { normalizeMapPeriod, PERIODS } from './mapPeriods';

const MAP_LIMIT_MIN = 100;
const MAP_LIMIT_MAX = 20000;

export type MapActionFilter = 'all' | 'allowed' | 'blocked';

export const MAP_VIEW_DEFAULTS = {
  period: '1d',
  periodFrom: '',
  periodTo: '',
  groupBy: MAP_GROUP_BY_DEFAULT as MapGroupBy,
  subnetMask: MAP_SUBNET_MASK_DEFAULT,
  filter: 'all' as MapActionFilter,
  search: '',
  focusedCountry: null as string | null,
};

export type MapViewState = typeof MAP_VIEW_DEFAULTS;

export type MapViewDefaults = {
  groupBy?: MapGroupBy;
};


const PERIOD_KEYS = new Set<string>(PERIODS.map(([id]) => id));
const FILTER_KEYS = new Set<MapActionFilter>(['all', 'allowed', 'blocked']);

/** CH LIMIT: draw cap. Search/reputation apply on the server before LIMIT. */
export function mapFetchLimit(maxArcs: number): number {
  return Math.min(MAP_LIMIT_MAX, Math.max(MAP_LIMIT_MIN, Math.round(Number(maxArcs) || 5000)));
}

export function mapServerScope(
  search: string,
  focusedCountry: string | null,
): { country: string; q: string } {
  return {
    country: (focusedCountry || '').trim(),
    q: search.trim(),
  };
}

export function parseMapViewSearch(
  sp: URLSearchParams,
  defaults?: MapViewDefaults,
): MapViewState {
  const periodRaw = normalizeMapPeriod(sp.get('period') || '');
  const period = PERIOD_KEYS.has(periodRaw) ? periodRaw : MAP_VIEW_DEFAULTS.period;
  const groupDefault = normalizeMapGroupBy(defaults?.groupBy, MAP_GROUP_BY_DEFAULT);
  const groupRaw = (sp.get('group') || '').trim().toLowerCase();
  const groupBy = isMapGroupBy(groupRaw) ? groupRaw : groupDefault;
  const subnetMask = normalizeSubnetMask(sp.get('mask') || MAP_SUBNET_MASK_DEFAULT);
  const filterRaw = (sp.get('filter') || '').trim().toLowerCase() as MapActionFilter;
  const filter = FILTER_KEYS.has(filterRaw) ? filterRaw : MAP_VIEW_DEFAULTS.filter;
  const country = (sp.get('country') || '').trim();
  return {
    period,
    periodFrom: period === 'custom' ? (sp.get('from') || '').trim() : '',
    periodTo: period === 'custom' ? (sp.get('to') || '').trim() : '',
    groupBy,
    subnetMask,
    filter,
    search: sp.get('q') || '',
    focusedCountry: country || null,
  };
}

export function serializeMapViewSearch(
  state: MapViewState,
  defaults?: MapViewDefaults,
): URLSearchParams {
  const groupDefault = normalizeMapGroupBy(defaults?.groupBy, MAP_GROUP_BY_DEFAULT);
  const sp = new URLSearchParams();
  if (state.period && state.period !== MAP_VIEW_DEFAULTS.period) {
    sp.set('period', state.period);
  }
  if (state.period === 'custom') {
    if (state.periodFrom) sp.set('from', state.periodFrom);
    if (state.periodTo) sp.set('to', state.periodTo);
  }
  if (state.groupBy && state.groupBy !== groupDefault) {
    sp.set('group', state.groupBy);
  }
  if (
    state.groupBy === 'subnet' &&
    state.subnetMask &&
    state.subnetMask !== MAP_SUBNET_MASK_DEFAULT
  ) {
    sp.set('mask', String(state.subnetMask));
  }
  if (state.filter && state.filter !== MAP_VIEW_DEFAULTS.filter) {
    sp.set('filter', state.filter);
  }
  const q = state.search.trim();
  if (q) sp.set('q', q);
  const country = (state.focusedCountry || '').trim();
  if (country) sp.set('country', country);
  return sp;
}

function parseAlertFingerprint(sp: URLSearchParams): string | null {
  const v = (sp.get('alert') || '').trim();
  return v || null;
}

function parseHuntId(sp: URLSearchParams): string | null {
  const v = (sp.get('hunt') || '').trim();
  return v || null;
}

function keepHunt(next: URLSearchParams, prev: URLSearchParams) {
  const hunt = parseHuntId(prev);
  if (hunt) next.set('hunt', hunt);
}

function keepMapSource(next: URLSearchParams, prev: URLSearchParams) {
  if (prev.get('source') === 'backup') next.set('source', 'backup');
}

/** From Репутация: `rep=1` → IP grouping + only arcs that hit a list. */
export function parseReputationHandoff(sp: URLSearchParams): boolean {
  const v = (sp.get('rep') || '').trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

function keepReputationHandoff(
  next: URLSearchParams,
  prev: URLSearchParams,
  groupBy: string,
  force?: boolean | null,
) {
  if (groupBy !== 'ip') return;
  if (force === false) return;
  if (force === true || parseReputationHandoff(prev)) next.set('rep', '1');
}

function sameView(a: MapViewState, b: MapViewState): boolean {
  return (
    a.period === b.period &&
    a.periodFrom === b.periodFrom &&
    a.periodTo === b.periodTo &&
    a.groupBy === b.groupBy &&
    a.subnetMask === b.subnetMask &&
    a.filter === b.filter &&
    a.search === b.search &&
    a.focusedCountry === b.focusedCountry
  );
}

export function useMapViewQuery() {
  const { mapGroupBy } = useAuth();
  const viewDefaults = useMemo<MapViewDefaults>(() => ({ groupBy: mapGroupBy }), [mapGroupBy]);
  const [params, setParams] = useSearchParams();
  const parsed = parseMapViewSearch(params, viewDefaults);
  const alertFingerprint = parseAlertFingerprint(params);
  const [search, setSearchState] = useState(parsed.search);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [minCount, setMinCount] = useState(1);
  const [maxArcs, setMaxArcs] = useState(5000);
  const [hideIntraCountry, setHideIntraCountry] = useState(false);
  const debouncedSearch = useDebouncedValue(search, 500);
  const debouncedMaxArcs = useDebouncedValue(maxArcs, 500);
  /** Desired alert fingerprint to keep across patchView; null after Live reset. */
  const alertKeepRef = useRef<string | null>(alertFingerprint);

  useEffect(() => {
    // Sync from URL unless we intentionally cleared (Live reset).
    if (alertFingerprint) alertKeepRef.current = alertFingerprint;
  }, [alertFingerprint]);

  useEffect(() => {
    setSearchState(parsed.search);
  }, [parsed.search]);

  const patchView = useCallback(
    (partial: Partial<MapViewState>, opts?: { clearAlert?: boolean }) => {
      setParams(
        (prev) => {
          const next = { ...parseMapViewSearch(prev, viewDefaults), ...partial };
          if (partial.period && partial.period !== 'custom') {
            next.periodFrom = '';
            next.periodTo = '';
          }
          if (opts?.clearAlert) alertKeepRef.current = null;
          const alert = alertKeepRef.current;
          const nextSp = serializeMapViewSearch(next, viewDefaults);
          if (alert) nextSp.set('alert', alert);
          keepHunt(nextSp, prev);
          keepReputationHandoff(nextSp, prev, next.groupBy);
          keepMapSource(nextSp, prev);
          const prevView = parseMapViewSearch(prev, viewDefaults);
          const prevAlert = parseAlertFingerprint(prev);
          const prevRep = parseReputationHandoff(prev);
          const nextRep = parseReputationHandoff(nextSp);
          if (sameView(next, prevView) && alert === prevAlert && prevRep === nextRep) return prev;
          return nextSp;
        },
        { replace: true },
      );
    },
    [setParams, viewDefaults],
  );

  useEffect(() => {
    if (debouncedSearch !== search) return;
    if (debouncedSearch === parsed.search) return;
    patchView({ search: debouncedSearch });
  }, [debouncedSearch, parsed.search, search, patchView]);

  const setPeriod = useCallback(
    (v: string) => {
      patchView({ period: v });
    },
    [patchView],
  );
  const setPeriodFrom = useCallback(
    (v: string) => {
      patchView({ period: 'custom', periodFrom: v });
    },
    [patchView],
  );
  const setPeriodTo = useCallback(
    (v: string) => {
      patchView({ period: 'custom', periodTo: v });
    },
    [patchView],
  );
  const setGroupBy = useCallback(
    (v: string) => {
      patchView({ groupBy: normalizeMapGroupBy(v) });
    },
    [patchView],
  );
  const setSubnetMask = useCallback(
    (v: number) => {
      patchView({ subnetMask: normalizeSubnetMask(v) });
    },
    [patchView],
  );

  const setFilter = useCallback(
    (v: MapActionFilter) => {
      patchView({ filter: v });
    },
    [patchView],
  );
  const setSearch = useCallback((v: string) => {
    setSearchState(v);
  }, []);
  const setFocusedCountry = useCallback(
    (v: string | null) => {
      patchView({ focusedCountry: v });
    },
    [patchView],
  );
  const clearFocusedCountry = useCallback(() => {
    patchView({ focusedCountry: null });
  }, [patchView]);
  const applySearchFilter = useCallback(
    (value: string) => {
      setSearchState(value);
      patchView({ focusedCountry: null, search: value });
    },
    [patchView],
  );
  const applyView = useCallback(
    (partial: Partial<MapViewState>, opts?: { clearAlert?: boolean; alert?: string | null }) => {
      if (partial.search != null) setSearchState(partial.search);
      setParams(
        (prev) => {
          const next = { ...parseMapViewSearch(prev, viewDefaults), ...partial };
          if (partial.period && partial.period !== 'custom') {
            next.periodFrom = '';
            next.periodTo = '';
          }
          const nextSp = serializeMapViewSearch(next, viewDefaults);
          if (opts?.clearAlert || opts?.alert === null) {
            alertKeepRef.current = null;
          } else if (opts?.alert) {
            alertKeepRef.current = opts.alert;
          }
          const alert = alertKeepRef.current;
          if (alert) nextSp.set('alert', alert);
          keepHunt(nextSp, prev);
          keepReputationHandoff(nextSp, prev, next.groupBy);
          keepMapSource(nextSp, prev);
          return nextSp;
        },
        { replace: true },
      );
    },
    [setParams, viewDefaults],
  );

  const setReputationHandoff = useCallback(
    (on: boolean) => {
      setParams(
        (prev) => {
          const parsedView = parseMapViewSearch(prev, viewDefaults);
          const next = on ? { ...parsedView, groupBy: 'ip' as const } : parsedView;
          const nextSp = serializeMapViewSearch(next, viewDefaults);
          const alert = alertKeepRef.current;
          if (alert) nextSp.set('alert', alert);
          keepHunt(nextSp, prev);
          keepReputationHandoff(nextSp, prev, next.groupBy, on);
          keepMapSource(nextSp, prev);
          return nextSp;
        },
        { replace: true },
      );
    },
    [setParams, viewDefaults],
  );

  const resetToLiveView = useCallback(() => {
    alertKeepRef.current = null;
    setSearchState(MAP_VIEW_DEFAULTS.search);
    try {
      sessionStorage.removeItem('geoatlas.mapAlert');
    } catch {
      /* ignore */
    }
    setParams(
      serializeMapViewSearch(
        {
          ...MAP_VIEW_DEFAULTS,
          groupBy: normalizeMapGroupBy(viewDefaults.groupBy, MAP_GROUP_BY_DEFAULT),
        },
        viewDefaults,
      ),
      { replace: true },
    );
  }, [setParams, viewDefaults]);

  return {
    period: parsed.period,
    setPeriod,
    periodFrom: parsed.periodFrom,
    setPeriodFrom,
    periodTo: parsed.periodTo,
    setPeriodTo,
    groupBy: parsed.groupBy,
    setGroupBy,
    subnetMask: parsed.subnetMask,
    setSubnetMask,
    filter: parsed.filter,
    setFilter,
    search,
    setSearch,
    debouncedSearch,
    debouncedMaxArcs,
    builderOpen,
    setBuilderOpen,
    minCount,
    setMinCount,
    maxArcs,
    setMaxArcs,
    hideIntraCountry,
    setHideIntraCountry,
    focusedCountry: parsed.focusedCountry,
    setFocusedCountry,
    clearFocusedCountry,
    applySearchFilter,
    applyView,
    alertFingerprint,
    huntId: parseHuntId(params),
    reputationHandoff: parseReputationHandoff(params),
    setReputationHandoff,
    resetToLiveView,
  };
}
