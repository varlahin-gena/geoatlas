import { useEffect, useState } from 'react';
import type { EmptyMapActionKind, EmptyMapOverlay } from './geoWizard';
import { MapInfoDock, type InfoDockTab } from './MapInfoDock';

const LOADING_RETRY_AFTER_MS = 2500;

export function MapVizOverlays({
  emptyOverlay,
  onEmptyAction,
  loading,
  loadingPhase = 'Загрузка данных…',
  onRetry,
  infoDock,
  monoArcs,
  repColorArcs,
  stats,
}: {
  emptyOverlay: EmptyMapOverlay | null;
  onEmptyAction?: (kind: EmptyMapActionKind) => void;
  loading: boolean;
  loadingPhase?: string;
  onRetry?: () => void;
  infoDock: {
    open: boolean;
    onOpen: () => void;
    onClose: () => void;
    tab: InfoDockTab;
    onTabChange: (tab: InfoDockTab) => void;
    showLegendTab: boolean;
    showStatsTab: boolean;
  };
  monoArcs: boolean;
  repColorArcs: boolean;
  stats: {
    events: number;
    allowed: number;
    blocked: number;
    connections: number;
    nodes: number;
    countries: number;
    cities: number;
  };
}) {
  const [showLoadingRetry, setShowLoadingRetry] = useState(false);

  useEffect(() => {
    if (!loading || !onRetry) {
      setShowLoadingRetry(false);
      return;
    }
    const t = window.setTimeout(() => setShowLoadingRetry(true), LOADING_RETRY_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [loading, onRetry]);

  return (
    <>
      {emptyOverlay ? (
        <div className="viz-overlay visible">
          <div className={`viz-overlay-card${emptyOverlay.action || onRetry ? ' has-action' : ''}`}>
            <h4>{emptyOverlay.title}</h4>
            <p>{emptyOverlay.text}</p>
            {emptyOverlay.action && onEmptyAction ? (
              <button
                type="button"
                className="btn primary viz-overlay-cta"
                onClick={() => onEmptyAction(emptyOverlay.action!.kind)}
              >
                {emptyOverlay.action.label}
              </button>
            ) : null}
            {!emptyOverlay.action && onRetry ? (
              <button type="button" className="btn primary viz-overlay-cta" onClick={onRetry}>
                Повторить запрос данных
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <div
        className={`map-loading${loading ? ' visible' : ''}`}
        aria-live="polite"
        aria-busy={loading}
      >
        <div className="map-loading-spinner" aria-hidden="true" />
        <span>{loadingPhase}</span>
        {onRetry && showLoadingRetry ? (
          <button type="button" className="map-loading-retry" onClick={onRetry}>
            Повторить
          </button>
        ) : null}
      </div>

      <div className="map-end-dock">
        {infoDock.open && (infoDock.showLegendTab || infoDock.showStatsTab) ? (
          <MapInfoDock
            tab={infoDock.tab}
            onTabChange={infoDock.onTabChange}
            showLegendTab={infoDock.showLegendTab}
            showStatsTab={infoDock.showStatsTab}
            monoArcs={monoArcs}
            repColorArcs={repColorArcs}
            stats={stats}
            onClose={infoDock.onClose}
          />
        ) : (
          <button
            type="button"
            className="map-info-dock-open"
            onClick={infoDock.onOpen}
            aria-expanded={false}
            aria-controls="map-info-dock"
          >
            Легенда
          </button>
        )}
      </div>
    </>
  );
}
