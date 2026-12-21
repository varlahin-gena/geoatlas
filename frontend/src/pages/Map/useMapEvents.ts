import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isAbortError } from '@/api/client';
import { mapFetchErrorMessage } from './geoWizard';
import { fetchMapEvents } from '@/api/events';
import type { ToastKind } from '@/components/Toast';
import { usePolling } from '@/lib/usePolling';
import { buildPeriodQuery } from './mapConstants';
import {
  loadMapRefreshSec,
  mapRefreshSecToMs,
  parseMapRefreshSec,
  saveMapRefreshSec,
  type MapRefreshSec,
} from './mapRefreshInterval';
import { mapFetchLimit, mapServerScope, type MapActionFilter } from './mapQuery';
import {
  assessMapQueryCost,
  effectiveMapLimit,
  type MapQueryCostTier,
} from './mapQueryCost';
import type { MapLine, MapPoint } from './mapTypes';

export type MapDataSource = 'live' | 'backup';
export type { MapRefreshSec };

export function useMapEvents(
  toast: (msg: string, kind?: ToastKind) => void,
  opts: {
    period: string;
    periodFrom: string;
    periodTo: string;
    groupBy: string;
    subnetMask?: number;
    filter: MapActionFilter;
    maxArcs: number;
    focusedCountry: string | null;
    search: string;
    repCategories: string[];
    repLists: string[];
    repSide: string;
    repActive: boolean;
  },
) {
  const {
    period,
    periodFrom,
    periodTo,
    groupBy,
    subnetMask = 24,
    filter,
    maxArcs,
    focusedCountry,
    search,
    repCategories,
    repLists,
    repSide,
    repActive,
  } = opts;
  const [points, setPoints] = useState<Record<string, MapPoint>>({});
  const [lines, setLines] = useState<MapLine[]>([]);
  // True until first fetch settles — avoids empty-overlay flash before data arrives.
  const [loading, setLoading] = useState(true);
  const [loadingPhase, setLoadingPhase] = useState('Загрузка данных…');
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [eventStats, setEventStats] = useState({
    rawPairs: 0,
    skippedNoGeo: 0,
    source: '',
    limitRequested: 0,
    limitApplied: 0,
    limitCapped: false,
    queryCost: 'light' as MapQueryCostTier,
  });
  const [repFacets, setRepFacets] = useState<Record<string, string[]>>({});
  const [searchParams, setSearchParams] = useSearchParams();
  const [autoRefresh, setAutoRefresh] = useState(() => searchParams.get('source') !== 'backup');
  const [refreshIntervalSec, setRefreshIntervalSecState] = useState<MapRefreshSec>(loadMapRefreshSec);
  const [dataSource, setDataSource] = useState<MapDataSource>(() =>
    searchParams.get('source') === 'backup' ? 'backup' : 'live',
  );
  const [backupAttached, setBackupAttached] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const writeSourceParam = useCallback(
    (next: MapDataSource) => {
      setSearchParams(
        (prev) => {
          const n = new URLSearchParams(prev);
          if (next === 'backup') n.set('source', 'backup');
          else n.delete('source');
          return n.toString() === prev.toString() ? prev : n;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setRefreshIntervalSec = useCallback((sec: MapRefreshSec) => {
    const next = parseMapRefreshSec(sec);
    setRefreshIntervalSecState(next);
    saveMapRefreshSec(next);
  }, []);

  const periodQuery = useMemo(
    () => buildPeriodQuery(period, periodFrom, periodTo),
    [period, periodFrom, periodTo],
  );

  const queryCost = useMemo(
    () =>
      assessMapQueryCost({
        period,
        periodFrom,
        periodTo,
        groupBy,
        search,
        focusedCountry,
        repActive,
      }),
    [period, periodFrom, periodTo, groupBy, search, focusedCountry, repActive],
  );

  const requestedLimit = useMemo(() => mapFetchLimit(maxArcs), [maxArcs]);
  const effectiveLimit = useMemo(() => {
    const { applied } = effectiveMapLimit(requestedLimit, queryCost);
    return applied;
  }, [requestedLimit, queryCost]);

  const selectDataSource = useCallback(
    (next: MapDataSource) => {
      setDataSource(next);
      writeSourceParam(next);
      if (next === 'backup') {
        setAutoRefresh(false);
      }
    },
    [writeSourceParam],
  );

  const fetchData = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setLoadingPhase('Запрос к серверу…');
    try {
      const { country, q } = mapServerScope(search, focusedCountry);
      const data = await fetchMapEvents({
        groupBy,
        subnetMask: groupBy === 'subnet' ? subnetMask : undefined,
        limit: effectiveLimit,
        filter,
        country,
        q,
        periodQuery,
        source: dataSource,
        repCategories: repActive ? repCategories : undefined,
        repLists: repActive ? repLists : undefined,
        repSide: repActive ? repSide : undefined,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setLoadingPhase('Обновляем карту…');
      setPoints(data.points || {});
      setLines(data.lines || []);
      const stats = data.stats || {};
      setEventStats({
        rawPairs: Number(stats.raw_pairs) || 0,
        skippedNoGeo: Number(stats.skipped_no_geo) || 0,
        source: String(stats.source || ''),
        limitRequested: Number(stats.limit_requested) || requestedLimit,
        limitApplied: Number(stats.limit_applied) || effectiveLimit,
        limitCapped: Boolean(stats.limit_capped),
        queryCost: (stats.query_cost as MapQueryCostTier) || queryCost.tier,
      });
      setRepFacets(data.reputation_facets || {});
      const attached = (data.backup_attached || '').trim();
      setBackupAttached(attached);
      if (!attached && dataSource === 'backup') {
        setDataSource('live');
        writeSourceParam('live');
      }
      setFetchError(null);
    } catch (e) {
      if (isAbortError(e) || controller.signal.aborted) return;
      const msg = mapFetchErrorMessage(e);
      setFetchError(msg);
      toast(msg, 'error');
      if (dataSource === 'backup') {
        setDataSource('live');
        writeSourceParam('live');
      }
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [
    groupBy,
    subnetMask,
    periodQuery,
    dataSource,
    toast,
    filter,
    focusedCountry,
    search,
    repActive,
    repCategories,
    repLists,
    repSide,
    queryCost,
    requestedLimit,
    effectiveLimit,
    writeSourceParam,
  ]);

  useEffect(() => {
    void fetchData();
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchData]);

  usePolling(
    async () => {
      await fetchData();
    },
    mapRefreshSecToMs(refreshIntervalSec),
    autoRefresh && dataSource === 'live',
    { runImmediately: false },
  );

  return {
    points,
    lines,
    loading,
    loadingPhase,
    fetchError,
    eventStats,
    queryCost,
    requestedLimit,
    effectiveLimit,
    repFacets,
    autoRefresh,
    setAutoRefresh,
    refreshIntervalSec,
    setRefreshIntervalSec,
    dataSource,
    selectDataSource,
    backupAttached,
    periodQuery,
    fetchData,
  };
}
