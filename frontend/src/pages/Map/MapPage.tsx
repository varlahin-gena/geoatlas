import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { useToast } from '@/components/Toast';
import { useSidebarCollapsed } from '@/components/useSidebarCollapsed';
import { fmtNumber } from '@/lib/format';
import { GA_MAP_COMMAND, isMapCommandDetail } from '@/lib/mapCommandBus';
import { loadCountriesGeoJSON, type GeoFeatureCollection } from './mapHeatmap';
import type { EmptyMapActionKind } from './geoWizard';
import { MapDetailPanel } from './mapDetail';
import { EdgeChooserMenu } from './EdgeChooserMenu';
import {
  EDGE_CHOOSER_DEPTH,
  EDGE_CHOOSER_LAYER_IDS,
  EDGE_CHOOSER_PICK_RADIUS,
  uniqueLinesFromEdgePicks,
} from './mapEdgeChooser';
import { collectReputationMenuTree } from './mapReputation';
import { MapChromeProvider, useMapChrome } from './MapChromeContext';
import { MapSidebar } from './MapSidebar';
import { MapTopbar } from './MapTopbar';
import { MapVizOverlays } from './MapVizOverlays';
import { GeoWizardModal } from './GeoWizardModal';
import { AnomalyStrip } from './AnomalyStrip';
import { AnomalyPeekPanel } from './AnomalyPeekPanel';
import { HuntMapBanner } from './HuntMapBanner';
import {
  AnomalyActiveBanner,
  clearMapAlertMemory,
  readMapAlert,
  rememberMapAlert,
} from './AnomalyActiveBanner';
import { AnomalyInvestigateDrawer } from './AnomalyInvestigateDrawer';
import { useGeoWizard } from './useGeoWizard';
import { anomalyMapToView, useMapAnomalies } from './useMapAnomalies';
import type { AnomalyEvent } from '@/api/anomalies';
import { useMapDetail } from './useMapDetail';
import { edgeKey } from './mapAnomalyOverlay';
import { useMapDeckLayers } from './viz/useMapDeckLayers';
import { useMapEvents } from './useMapEvents';
import { useMapFilters } from './useMapFilters';
import { useMapViewQuery } from './mapQuery';
import { mapQueryWarning } from './mapQueryCost';
import { useMapLibreController } from './useMapLibreController';
import { useMapReputation } from './useMapReputation';
import { useMapVizChrome } from './useMapVizChrome';
import type { MapLine } from './mapTypes';
import 'maplibre-gl/dist/maplibre-gl.css';
import '@/styles/index.css';
import './geoWizard.css';
import './anomaly.css';

function MapChromeShell({
  sidebarCollapsed,
  mapContainer,
  loading,
  loadingPhase,
  onRetryFetch,
  showGeoEmptyBanner,
  truncHint,
  onDismissTruncHint,
  infoDockVisible,
  activeAlert,
  alertFingerprint,
  huntId,
  returnToLiveMap,
  anomaliesSummary,
  anomaliesOpen,
  anomaliesLoading,
  anomaliesItems,
  onToggleAnomalies,
  onCloseAnomalies,
  onShowAnomalyOnMap,
  onAckAnomaly,
  displayEmptyOverlay,
  onEmptyAction,
  monoArcs,
  repColorArcs,
  stats,
  infoDockTab,
  setInfoDockTab,
  openInfoDock,
  closeInfoDock,
  showLegend,
  showStats,
  detail,
  closeDetail,
  edgeChooser,
  onPickEdgeChooser,
  onCloseEdgeChooser,
}: {
  sidebarCollapsed: boolean;
  mapContainer: React.RefObject<HTMLDivElement | null>;
  loading: boolean;
  loadingPhase: string;
  onRetryFetch: () => void;
  showGeoEmptyBanner: boolean;
  truncHint: string;
  onDismissTruncHint: () => void;
  infoDockVisible: boolean;
  activeAlert: ReturnType<typeof readMapAlert>;
  alertFingerprint: string | null;
  huntId: string | null;
  returnToLiveMap: () => void;
  anomaliesSummary: ReturnType<typeof useMapAnomalies>['summary'];
  anomaliesOpen: boolean;
  anomaliesLoading: boolean;
  anomaliesItems: AnomalyEvent[];
  onToggleAnomalies: () => void;
  onCloseAnomalies: () => void;
  onShowAnomalyOnMap: (item: AnomalyEvent) => void;
  onAckAnomaly: (fingerprint: string) => void | Promise<void>;
  displayEmptyOverlay: ReturnType<typeof useMapFilters>['emptyOverlay'];
  onEmptyAction: (kind: EmptyMapActionKind) => void;
  monoArcs: boolean;
  repColorArcs: boolean;
  stats: ReturnType<typeof useMapFilters>['stats'];
  infoDockTab: 'legend' | 'stats';
  setInfoDockTab: (tab: 'legend' | 'stats') => void;
  openInfoDock: () => void;
  closeInfoDock: () => void;
  showLegend: boolean;
  showStats: boolean;
  detail: ReturnType<typeof useMapDetail>['detail'];
  closeDetail: () => void;
  edgeChooser: { lines: MapLine[]; x: number; y: number } | null;
  onPickEdgeChooser: (line: MapLine) => void;
  onCloseEdgeChooser: () => void;
}) {
  const { sidebar, topbar } = useMapChrome();

  return (
    <div className={`app${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      <a className="skip-link" href="#map-main">
        К содержимому
      </a>
      {!sidebarCollapsed ? (
        <button
          type="button"
          className="map-nav-backdrop"
          aria-label="Закрыть меню"
          onClick={sidebar.actions.closeSidebar ?? sidebar.actions.toggleSidebar}
        />
      ) : null}
      <MapSidebar {...sidebar} />

      <main className="main" id="map-main">
        <MapTopbar {...topbar} />

        <div
          className={`viz-area${loading ? ' is-loading' : ''}${showGeoEmptyBanner ? ' has-geo-empty-banner' : ''}${truncHint ? ' has-viz-hint' : ''}${infoDockVisible ? ' has-map-info-dock' : ''}`}
        >
          <div ref={mapContainer} id="map-host" className="viz-host" />

          <div className="map-top-stack">
            {activeAlert ? (
              <AnomalyActiveBanner alert={activeAlert} onReturnLive={returnToLiveMap} />
            ) : huntId ? (
              <HuntMapBanner huntId={huntId} />
            ) : (
              <>
                <AnomalyStrip
                  summary={anomaliesSummary}
                  open={anomaliesOpen}
                  onToggle={onToggleAnomalies}
                />
                <AnomalyPeekPanel
                  open={anomaliesOpen}
                  onClose={onCloseAnomalies}
                  items={anomaliesItems}
                  loading={anomaliesLoading}
                  onShowOnMap={onShowAnomalyOnMap}
                  onAck={onAckAnomaly}
                />
              </>
            )}
            {truncHint ? (
              <div className="viz-hint warn" role="status">
                <span className="viz-hint-text">{truncHint}</span>
                <button
                  type="button"
                  className="close-btn"
                  aria-label="Скрыть предупреждение"
                  onClick={onDismissTruncHint}
                >
                  ✕
                </button>
              </div>
            ) : null}
          </div>

          {showGeoEmptyBanner ? (
            <div className="geo-wizard-banner" role="status">
              <p>База GeoIP пуста: загрузите координаты через карточку на карте.</p>
            </div>
          ) : null}

          <MapVizOverlays
            emptyOverlay={displayEmptyOverlay}
            onEmptyAction={onEmptyAction}
            loading={loading}
            loadingPhase={loadingPhase}
            onRetry={onRetryFetch}
            monoArcs={monoArcs}
            repColorArcs={repColorArcs}
            stats={stats}
            infoDock={{
              open: infoDockVisible,
              onOpen: openInfoDock,
              onClose: closeInfoDock,
              tab: infoDockTab,
              onTabChange: setInfoDockTab,
              showLegendTab: showLegend,
              showStatsTab: showStats,
            }}
          />

          {alertFingerprint ? (
            <AnomalyInvestigateDrawer
              fingerprint={alertFingerprint}
              onClose={returnToLiveMap}
            />
          ) : null}

          <MapDetailPanel detail={detail} onClose={closeDetail} />

          {edgeChooser ? (
            <EdgeChooserMenu
              lines={edgeChooser.lines}
              x={edgeChooser.x}
              y={edgeChooser.y}
              onPick={onPickEdgeChooser}
              onClose={onCloseEdgeChooser}
            />
          ) : null}
        </div>
      </main>
    </div>
  );
}

export default function MapPage() {
  const { isAdmin, reputationEnabled, uiAuthEnabled, theme, user, refresh } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const {
    collapsed: sidebarCollapsed,
    toggle: toggleSidebar,
    collapse: collapseSidebar,
  } = useSidebarCollapsed();
  const view = useMapViewQuery();
  const {
    period,
    setPeriod,
    periodFrom,
    setPeriodFrom,
    periodTo,
    setPeriodTo,
    groupBy,
    setGroupBy,
    subnetMask,
    setSubnetMask,
    filter,
    setFilter,
    search,
    setSearch,
    builderOpen,
    setBuilderOpen,
    minCount,
    setMinCount,
    maxArcs,
    setMaxArcs,
    hideIntraCountry,
    setHideIntraCountry,
    focusedCountry,
    setFocusedCountry,
    clearFocusedCountry,
    applySearchFilter,
    alertFingerprint,
    huntId,
    applyView,
    reputationHandoff,
    setReputationHandoff,
    resetToLiveView,
  } = view;

  const {
    repCategories,
    setRepCategories,
    repLists,
    setRepLists,
    repSide,
    setRepSide,
    repColorArcs,
    setRepColorArcs,
    repActive,
    repFilterCount,
    ipMode,
    repCategoryList,
    repListList,
  } = useMapReputation(groupBy, reputationHandoff);

  useEffect(() => {
    function onCmd(e: Event) {
      const detail = (e as CustomEvent).detail;
      if (!isMapCommandDetail(detail)) return;
      if (detail.type === 'set-period') {
        setPeriod(detail.period);
        return;
      }
      if (detail.type === 'reset-filters') {
        setGroupBy('ip');
        setFilter('all');
        setHideIntraCountry(false);
        setRepCategories(new Set());
        setRepLists(new Set());
        setRepSide('any');
        setRepColorArcs(false);
        setReputationHandoff(false);
        setSearch('');
        clearFocusedCountry();
        return;
      }
      if (detail.type === 'focus-search') {
        const input = document.querySelector<HTMLInputElement>('.topbar .search-box input');
        input?.focus();
        input?.select();
      }
    }
    document.addEventListener(GA_MAP_COMMAND, onCmd);
    return () => document.removeEventListener(GA_MAP_COMMAND, onCmd);
  }, [
    setPeriod,
    setGroupBy,
    setFilter,
    setHideIntraCountry,
    setRepCategories,
    setRepLists,
    setRepSide,
    setRepColorArcs,
    setReputationHandoff,
    setSearch,
    clearFocusedCountry,
  ]);

  const {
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
  } = useMapEvents(toast, {
    period,
    periodFrom,
    periodTo,
    groupBy,
    subnetMask,
    filter,
    maxArcs: view.debouncedMaxArcs,
    focusedCountry,
    search: view.debouncedSearch,
    repCategories: repCategoryList,
    repLists: repListList,
    repSide,
    repActive,
  });

  const repTree = useMemo(() => {
    const keys = Object.keys(repFacets || {});
    if (keys.length) {
      const tree: Record<string, Set<string>> = {};
      for (const cat of keys) {
        tree[cat] = new Set(repFacets[cat]);
      }
      return tree;
    }
    return collectReputationMenuTree(lines);
  }, [repFacets, lines]);

  const { visibleLines, stats, emptyOverlay } = useMapFilters({
    lines,
    points,
    loading,
    fetchError,
    rawPairs: eventStats.rawPairs,
    skippedNoGeo: eventStats.skippedNoGeo,
    repActive,
    repCategories,
    repLists,
    repSide,
    repHitsOnly: reputationHandoff,
    filter: view.filter,
    search: view.search,
    minCount: view.minCount,
    focusedCountry,
    groupBy,
    hideIntraCountry,
    isAdmin,
  });

  const geoWizard = useGeoWizard({
    isAdmin,
    user,
    uiAuthEnabled,
    toast,
    refreshUser: refresh,
    onGeoReady: fetchData,
  });

  const viz = useMapVizChrome();
  const [countriesGeoJSON, setCountriesGeoJSON] = useState<GeoFeatureCollection | null>(null);

  const {
    mapContainer,
    overlayRef,
    layersRefreshBusy,
    heavyCountryLayers,
    mapTilesFailed,
    globeViewRef,
    mapReady,
    layersTick,
    resetView,
    exportPng,
  } = useMapLibreController({
    theme,
    viewMode: viz.viewMode,
    setViewMode: viz.setViewMode,
    autoRotate: viz.autoRotate,
    toast,
    countriesGeoJSON,
  });

  const anomalies = useMapAnomalies();
  const activeAlert = useMemo(
    () => (alertFingerprint ? readMapAlert(alertFingerprint) : null),
    [alertFingerprint],
  );

  function returnToLiveMap() {
    clearMapAlertMemory();
    resetToLiveView();
    if (dataSource !== 'live') selectDataSource('live');
  }

  function showAnomalyOnMap(item: AnomalyEvent) {
    rememberMapAlert(item);
    const partial = anomalyMapToView(item, period);
    applyView(partial, { alert: item.fingerprint || null });
    anomalies.setOpen(false);
  }

  const { detail, closeDetail, openLineDetail, openPointDetail, openCountryDetail } = useMapDetail({
    groupBy,
    lines,
    points,
    visibleLines,
    countriesGeoJSON,
    periodQuery,
    dataSource,
    toast,
    applySearchFilter,
    clearFocusedCountry,
    setFocusedCountry,
  });

  const [edgeChooser, setEdgeChooser] = useState<{
    lines: MapLine[];
    x: number;
    y: number;
  } | null>(null);
  const [chromePanelOpen, setChromePanelOpen] = useState(false);
  const closeChromePanelRef = useRef<(() => void) | null>(null);

  const closeEdgeChooser = useCallback(() => setEdgeChooser(null), []);

  const handleLineClick = useCallback(
    (line: MapLine, pick?: { x: number; y: number }) => {
      if (pick && overlayRef.current) {
        let hits: ReturnType<NonNullable<typeof overlayRef.current>['pickMultipleObjects']> = [];
        try {
          hits = overlayRef.current.pickMultipleObjects({
            x: pick.x,
            y: pick.y,
            radius: EDGE_CHOOSER_PICK_RADIUS,
            depth: EDGE_CHOOSER_DEPTH,
            layerIds: [...EDGE_CHOOSER_LAYER_IDS],
          });
        } catch {
          hits = [];
        }
        const candidates = uniqueLinesFromEdgePicks(hits, line);
        if (candidates.length > 1) {
          setEdgeChooser({ lines: candidates, x: pick.x, y: pick.y });
          return;
        }
      }
      setEdgeChooser(null);
      openLineDetail(line);
    },
    [openLineDetail, overlayRef],
  );

  const pickEdgeChooser = useCallback(
    (line: MapLine) => {
      setEdgeChooser(null);
      openLineDetail(line);
    },
    [openLineDetail],
  );

  const detailHighlight = useMemo(() => {
    if (!detail?.edgeSrc || !detail.edgeDst) {
      return { nodeKeys: undefined as string[] | undefined, edgeKeys: undefined as string[] | undefined };
    }
    return {
      nodeKeys: [detail.edgeSrc, detail.edgeDst],
      edgeKeys: [edgeKey(detail.edgeSrc, detail.edgeDst)],
    };
  }, [detail?.edgeSrc, detail?.edgeDst]);

  useEffect(() => {
    function typingTarget(el: EventTarget | null): boolean {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !typingTarget(e.target)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const input = document.querySelector<HTMLInputElement>('input[aria-label="Поиск по карте"]');
        input?.focus();
        return;
      }
      if (e.key !== 'Escape') return;
      if (document.querySelector('.ga-cmd-dialog')) return;
      // Capture: one layer only, topmost first (sheets above dock above map focus).
      const closeTop = (fn: () => void) => {
        e.preventDefault();
        e.stopImmediatePropagation();
        fn();
      };
      if (alertFingerprint) {
        closeTop(returnToLiveMap);
        return;
      }
      if (edgeChooser) {
        closeTop(closeEdgeChooser);
        return;
      }
      if (detail) {
        closeTop(closeDetail);
        return;
      }
      if (anomalies.open) {
        closeTop(() => anomalies.setOpen(false));
        return;
      }
      if (chromePanelOpen) {
        closeTop(() => closeChromePanelRef.current?.());
        return;
      }
      if (builderOpen) {
        closeTop(() => setBuilderOpen(false));
        return;
      }
      if (viz.infoDockOpen) {
        closeTop(viz.closeInfoDock);
        return;
      }
      if (
        !sidebarCollapsed &&
        typeof window !== 'undefined' &&
        window.matchMedia('(max-width: 640px)').matches
      ) {
        closeTop(collapseSidebar);
        return;
      }
      if (!focusedCountry) return;
      closeTop(clearFocusedCountry);
    }
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [
    sidebarCollapsed,
    collapseSidebar,
    alertFingerprint,
    returnToLiveMap,
    edgeChooser,
    closeEdgeChooser,
    detail,
    closeDetail,
    anomalies,
    chromePanelOpen,
    viz.infoDockOpen,
    viz.closeInfoDock,
    builderOpen,
    setBuilderOpen,
    focusedCountry,
    clearFocusedCountry,
  ]);

  const { arcCountInfo } = useMapDeckLayers({
    overlayRef,
    mapReady,
    layersRefreshBusy,
    layersTick,
    viewMode: viz.viewMode,
    visibleLines,
    points,
    countriesGeoJSON,
    showHeatmap: viz.showHeatmap,
    showCountryLabels: viz.showCountryLabels,
    monoArcs: viz.monoArcs,
    repColorArcs,
    groupBy,
    focusedCountry,
    mapTilesFailed,
    heavyCountryLayers,
    theme,
    globeViewRef,
    maxArcs,
    highlightNodeKeys: detailHighlight.nodeKeys,
    highlightEdgeKeys: detailHighlight.edgeKeys,
    onLineClick: handleLineClick,
    onPointClick: openPointDetail,
    onCountryClick: openCountryDetail,
  });

  useEffect(() => {
    document.title = 'ГеоАтлас: SOC';
    document.body.classList.add('page-map');
    return () => document.body.classList.remove('page-map');
  }, []);

  useEffect(() => {
    void loadCountriesGeoJSON().then(setCountriesGeoJSON);
  }, []);

  const rawTruncHint = useMemo(() => {
    const queryWarn = mapQueryWarning({
      cost: queryCost,
      requestedLimit: eventStats.limitRequested || requestedLimit,
      effectiveLimit: eventStats.limitApplied || effectiveLimit,
      limitCapped: eventStats.limitCapped,
      source: eventStats.source,
      groupBy,
      search,
      focusedCountry,
    });
    if (queryWarn) return queryWarn;
    if (arcCountInfo.total > arcCountInfo.shown) {
      return `Показано ${fmtNumber(arcCountInfo.shown)} из ${fmtNumber(arcCountInfo.total)} связей: увеличьте лимит дуг или сузьте период`;
    }
    return '';
  }, [
    queryCost,
    eventStats.limitRequested,
    eventStats.limitApplied,
    eventStats.limitCapped,
    eventStats.source,
    requestedLimit,
    effectiveLimit,
    groupBy,
    search,
    focusedCountry,
    arcCountInfo.total,
    arcCountInfo.shown,
  ]);

  const [hintDismissed, setHintDismissed] = useState(false);
  useEffect(() => {
    setHintDismissed(false);
  }, [rawTruncHint]);
  const truncHint = hintDismissed ? '' : rawTruncHint;

  const showGeoEmptyBanner =
    isAdmin && !geoWizard.visible && geoWizard.geo != null && geoWizard.geo.count === 0;

  const [chromeSheetOpen, setChromeSheetOpen] = useState(false);
  // Hide centered empty card while chrome sheets or detail own the focus.
  const displayEmptyOverlay =
    chromeSheetOpen || detail ? null : emptyOverlay;

  function onEmptyAction(kind: EmptyMapActionKind) {
    if (kind === 'open-geo-wizard') {
      geoWizard.open();
      return;
    }
    if (kind === 'open-geo-missing') {
      navigate('/geo-missing');
      return;
    }
    if (kind === 'set-period-7d') {
      setPeriod('7d');
      return;
    }
    if (kind === 'reset-filters') {
      setGroupBy('ip');
      setFilter('all');
      setHideIntraCountry(false);
      setRepCategories(new Set());
      setRepLists(new Set());
      setRepSide('any');
      setRepColorArcs(false);
      setSearch('');
      clearFocusedCountry();
      return;
    }
    if (kind === 'clear-search') {
      setSearch('');
      return;
    }
    if (kind === 'retry-fetch') {
      void fetchData();
    }
  }

  const reloadGeoStatus = geoWizard.reloadStatus;

  useEffect(() => {
    if (!isAdmin) return;
    const refreshGeo = () => void reloadGeoStatus();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshGeo();
    };
    window.addEventListener('focus', refreshGeo);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('focus', refreshGeo);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isAdmin, reloadGeoStatus]);

  return (
    <MapChromeProvider
      sidebarInput={{
        toggleSidebar,
        closeSidebar: collapseSidebar,
      }}
      topbarInput={{
        search,
        setSearch,
        builderOpen,
        setBuilderOpen,
        groupBy,
        setGroupBy,
        subnetMask,
        setSubnetMask,
        filter,
        setFilter,
        hideIntraCountry,
        setHideIntraCountry,
        reputationEnabled,
        ipMode,
        repFilterCount,
        repCategories,
        setRepCategories,
        repLists,
        setRepLists,
        repSide,
        setRepSide,
        repColorArcs,
        setRepColorArcs,
        repHitsOnly: reputationHandoff,
        setRepHitsOnly: setReputationHandoff,
        repTree,
        period,
        setPeriod,
        periodFrom,
        setPeriodFrom,
        periodTo,
        setPeriodTo,
        fetchData,
        viewMode: viz.viewMode,
        setViewMode: viz.setViewMode,
        resetView,
        exportPng,
        learningNote:
          anomalies.summary?.enabled && anomalies.summary.learning && !anomalies.summary.total
            ? 'Базовая линия аномалий: обучение (первые дни после появления логов)'
            : null,
        minCount,
        setMinCount,
        arcCountInfo,
        maxArcs,
        setMaxArcs,
        showLegend: viz.showLegend,
        setShowLegend: viz.setShowLegend,
        showStats: viz.showStats,
        setShowStats: viz.setShowStats,
        showHeatmap: viz.showHeatmap,
        setShowHeatmap: viz.setShowHeatmap,
        showCountryLabels: viz.showCountryLabels,
        setShowCountryLabels: viz.setShowCountryLabels,
        monoArcs: viz.monoArcs,
        setMonoArcs: viz.setMonoArcs,
        autoRefresh,
        setAutoRefresh,
        refreshIntervalSec,
        setRefreshIntervalSec,
        dataSource,
        selectDataSource,
        backupAttached,
        autoRotate: viz.autoRotate,
        setAutoRotate: viz.setAutoRotate,
        setInfoDockTab: viz.setInfoDockTab,
        focusedCountry,
        clearFocusedCountry,
        onChromeSheetChange: setChromeSheetOpen,
        closeChromePanelRef,
        onChromePanelOpenChange: setChromePanelOpen,
        loading,
        loadingPhase,
        navOpen: !sidebarCollapsed,
        onToggleNav: toggleSidebar,
      }}
    >
      <MapChromeShell
        sidebarCollapsed={sidebarCollapsed}
        mapContainer={mapContainer}
        loading={loading}
        loadingPhase={loadingPhase}
        onRetryFetch={() => void fetchData()}
        showGeoEmptyBanner={showGeoEmptyBanner}
        truncHint={truncHint}
        onDismissTruncHint={() => setHintDismissed(true)}
        infoDockVisible={viz.infoDockVisible}
        activeAlert={activeAlert}
        alertFingerprint={alertFingerprint}
        huntId={huntId}
        returnToLiveMap={returnToLiveMap}
        anomaliesSummary={anomalies.summary}
        anomaliesOpen={anomalies.open}
        anomaliesLoading={anomalies.loading}
        anomaliesItems={anomalies.items}
        onToggleAnomalies={() => anomalies.setOpen((v) => !v)}
        onCloseAnomalies={() => anomalies.setOpen(false)}
        onShowAnomalyOnMap={showAnomalyOnMap}
        onAckAnomaly={anomalies.ack}
        displayEmptyOverlay={displayEmptyOverlay}
        onEmptyAction={onEmptyAction}
        monoArcs={viz.monoArcs}
        repColorArcs={repColorArcs}
        stats={stats}
        infoDockTab={viz.infoDockTab}
        setInfoDockTab={viz.setInfoDockTab}
        openInfoDock={() => viz.openInfoDock()}
        closeInfoDock={viz.closeInfoDock}
        showLegend={viz.showLegend}
        showStats={viz.showStats}
        detail={detail}
        closeDetail={closeDetail}
        edgeChooser={edgeChooser}
        onPickEdgeChooser={pickEdgeChooser}
        onCloseEdgeChooser={closeEdgeChooser}
      />

      {geoWizard.visible ? (
        <GeoWizardModal
          step={geoWizard.step}
          setStep={geoWizard.setStep}
          busy={geoWizard.busy}
          geo={geoWizard.geo}
          preview={geoWizard.preview}
          pendingFile={geoWizard.pendingFile}
          pollNote={geoWizard.pollNote}
          curlSnippet={geoWizard.curlSnippet}
          fileRef={geoWizard.fileRef}
          onDismiss={() => void geoWizard.dismiss()}
          onCloseSuccess={() => void geoWizard.closeAfterSuccess()}
          onMoreUpload={geoWizard.moreUpload}
          onDryRun={(file) => void geoWizard.runDryRun(file)}
          onCommit={() => void geoWizard.commitUpload()}
          onWaitForCurl={() => void geoWizard.waitForGeo()}
        />
      ) : null}
    </MapChromeProvider>
  );
}
