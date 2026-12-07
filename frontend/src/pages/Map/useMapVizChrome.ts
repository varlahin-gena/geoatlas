import { useCallback, useEffect, useState } from 'react';
import type { InfoDockTab } from './MapInfoDock';

export type MapViewMode = 'map' | 'globe';

/** Local viz chrome state (legend/stats/layers toggles) owned outside URL query. */
export function useMapVizChrome() {
  const [viewMode, setViewMode] = useState<MapViewMode>('map');
  const [infoDockOpen, setInfoDockOpen] = useState(false);
  const [showStats, setShowStats] = useState(true);
  const [infoDockTab, setInfoDockTab] = useState<InfoDockTab>('legend');
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showCountryLabels, setShowCountryLabels] = useState(false);
  const [monoArcs, setMonoArcs] = useState(false);
  const [autoRotate, setAutoRotate] = useState(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return true;
  });

  const openInfoDock = useCallback((tab?: InfoDockTab) => {
    if (tab) setInfoDockTab(tab);
    setInfoDockOpen(true);
  }, []);

  const closeInfoDock = useCallback(() => {
    setInfoDockOpen(false);
  }, []);

  // Legend tab stays available whenever the dock is open (colour key for arcs).
  const setShowLegend = useCallback((v: boolean) => {
    if (v) setInfoDockOpen(true);
    else setInfoDockOpen(false);
  }, []);

  useEffect(() => {
    if (infoDockTab === 'stats' && !showStats) {
      setInfoDockTab('legend');
    }
  }, [showStats, infoDockTab]);

  return {
    viewMode,
    setViewMode,
    showLegend: true,
    setShowLegend,
    showStats,
    setShowStats,
    infoDockTab,
    setInfoDockTab,
    showHeatmap,
    setShowHeatmap,
    showCountryLabels,
    setShowCountryLabels,
    monoArcs,
    setMonoArcs,
    autoRotate,
    setAutoRotate,
    infoDockOpen,
    openInfoDock,
    closeInfoDock,
    infoDockVisible: infoDockOpen,
  };
}
