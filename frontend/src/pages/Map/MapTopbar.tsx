import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { SystemHealthPill, UserMenu } from '@/components/Shell';
import type { HuntMapState } from '@/api/hunts';
import { mapViewToHuntState } from '@/pages/Hunts/huntMapState';
import { SaveHuntModal } from '@/pages/Hunts/SaveHuntModal';
import { SearchBuilder } from './SearchBuilder';
import {
  countActiveMapFilters,
  describeActiveMapFilters,
  MapFilterChipsBar,
  MapFiltersPanel,
} from './MapFiltersPanel';
import { MapLayersPanel } from './MapLayersPanel';
import { isPeriodPreset, periodSelectSections } from './mapPeriods';
import type { MapRefreshSec } from './mapRefreshInterval';
import type { RepFilterSide } from './mapTypes';

export type MapTopbarProps = {
  /** Narrow map: hamburger opens overlay nav. */
  navOpen?: boolean;
  onToggleNav?: () => void;
  search: {
    search: string;
    setSearch: (v: string) => void;
    builderOpen: boolean;
    setBuilderOpen: Dispatch<SetStateAction<boolean>>;
    huntSave?: {
      period: string;
      periodFrom: string;
      periodTo: string;
      groupBy: string;
      subnetMask: number;
      filter: 'all' | 'allowed' | 'blocked';
      focusedCountry: string | null;
      maxArcs: number;
    };
  };
  grouping: {
    groupBy: string;
    setGroupBy: (v: string) => void;
    subnetMask: number;
    setSubnetMask: (v: number) => void;
    filter: 'all' | 'allowed' | 'blocked';
    setFilter: (v: 'all' | 'allowed' | 'blocked') => void;
    hideIntraCountry: boolean;
    setHideIntraCountry: (v: boolean) => void;
    focusedCountry: string | null;
    clearFocusedCountry: () => void;
  };
  reputation: {
    reputationEnabled: boolean;
    ipMode: boolean;
    repFilterCount: number;
    repCategories: Set<string>;
    setRepCategories: Dispatch<SetStateAction<Set<string>>>;
    repLists: Set<string>;
    setRepLists: Dispatch<SetStateAction<Set<string>>>;
    repSide: RepFilterSide;
    setRepSide: (v: RepFilterSide) => void;
    repColorArcs: boolean;
    setRepColorArcs: (v: boolean) => void;
    repHitsOnly: boolean;
    setRepHitsOnly: (v: boolean) => void;
    repTree: Record<string, Set<string>>;
  };
  period: {
    period: string;
    setPeriod: (v: string) => void;
    periodFrom: string;
    setPeriodFrom: (v: string) => void;
    periodTo: string;
    setPeriodTo: (v: string) => void;
    fetchData: () => void | Promise<void>;
  };
  /** Quiet status inside Фильтры (e.g. anomaly baseline learning). */
  learningNote?: string | null;
  layers: {
    viewMode: 'map' | 'globe';
    setViewMode: (mode: 'map' | 'globe') => void;
    tools: {
      fetchData: () => void | Promise<void>;
      resetView: () => void;
      exportPng: () => void | Promise<void>;
    };
    viz: {
      minCount: number;
      setMinCount: (n: number) => void;
      arcCountInfo: { shown: number; total: number };
      maxArcs: number;
      setMaxArcs: (n: number) => void;
      showLegend: boolean;
      setShowLegend: (v: boolean) => void;
      showStats: boolean;
      setShowStats: (v: boolean) => void;
      showHeatmap: boolean;
      setShowHeatmap: (v: boolean) => void;
      showCountryLabels: boolean;
      setShowCountryLabels: (v: boolean) => void;
      monoArcs: boolean;
      setMonoArcs: (v: boolean) => void;
    };
    data: {
      autoRefresh: boolean;
      setAutoRefresh: (v: boolean) => void;
      refreshIntervalSec: MapRefreshSec;
      setRefreshIntervalSec: (v: MapRefreshSec) => void;
      dataSource: 'live' | 'backup';
      selectDataSource: (v: 'live' | 'backup') => void;
      backupAttached: string;
    };
    globe: {
      autoRotate: boolean;
      setAutoRotate: (v: boolean) => void;
    };
  };
  /** True while Фильтры / Вид / Данные / Конструктор sheet is open. */
  onChromeSheetChange?: (open: boolean) => void;
  /** Parent Esc stack: close only the chrome panel (not constructor). */
  closeChromePanelRef?: MutableRefObject<(() => void) | null>;
  /** Parent Esc stack: whether a Фильтры/Вид/Данные/Действия panel is open. */
  onChromePanelOpenChange?: (open: boolean) => void;
  /** Map fetch in flight — chip when a sheet covers the center spinner. */
  loading?: boolean;
  loadingPhase?: string;
};

type ChromePanel = 'filters' | 'view' | 'data' | 'actions' | null;

export function MapTopbar({
  navOpen = false,
  onToggleNav,
  search: searchCtl,
  grouping,
  reputation,
  period: periodCtl,
  layers,
  learningNote,
  onChromeSheetChange,
  closeChromePanelRef,
  onChromePanelOpenChange,
  loading = false,
  loadingPhase = 'Загрузка данных…',
}: MapTopbarProps) {
  const { search, setSearch, builderOpen, setBuilderOpen, huntSave } = searchCtl;
  const [huntDraft, setHuntDraft] = useState<HuntMapState | null>(null);
  const {
    groupBy,
    setGroupBy,
    subnetMask,
    setSubnetMask,
    filter,
    setFilter,
    hideIntraCountry,
    setHideIntraCountry,
    focusedCountry,
    clearFocusedCountry,
  } = grouping;
  const {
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
    repHitsOnly,
    setRepHitsOnly,
    repTree,
  } = reputation;
  const { period, setPeriod, periodFrom, setPeriodFrom, periodTo, setPeriodTo, fetchData } = periodCtl;
  const periodSections = periodSelectSections();

  const [panel, setPanel] = useState<ChromePanel>(null);
  const [searchParams] = useSearchParams();
  const [saveHuntHint, setSaveHuntHint] = useState(false);
  const openedNewHunt = useRef(false);
  useEffect(() => {
    if (openedNewHunt.current) return;
    if (searchParams.get('newHunt') !== '1') return;
    openedNewHunt.current = true;
    setSaveHuntHint(true);
    setPanel('actions');
  }, [searchParams]);
  const filtersWrapRef = useRef<HTMLDivElement>(null);
  const layersWrapRef = useRef<HTMLDivElement>(null);
  const actionsWrapRef = useRef<HTMLDivElement>(null);

  const filtersActive = countActiveMapFilters({
    groupBy,
    filter,
    repFilterCount,
    repColorArcs,
    repHitsOnly,
    hideIntraCountry,
    focusedCountry,
  });

  function openPanel(next: ChromePanel) {
    setPanel((prev) => (prev === next ? null : next));
    if (next) setBuilderOpen(false);
  }

  function openBuilder() {
    setBuilderOpen((v) => {
      const next = !v;
      if (next) setPanel(null);
      return next;
    });
  }

  useEffect(() => {
    if (builderOpen) setPanel(null);
  }, [builderOpen]);

  useEffect(() => {
    onChromeSheetChange?.(Boolean(panel) || builderOpen);
  }, [panel, builderOpen, onChromeSheetChange]);

  useEffect(() => {
    return () => onChromeSheetChange?.(false);
  }, [onChromeSheetChange]);

  useEffect(() => {
    onChromePanelOpenChange?.(Boolean(panel));
    return () => onChromePanelOpenChange?.(false);
  }, [panel, onChromePanelOpenChange]);

  useEffect(() => {
    if (!closeChromePanelRef) return;
    closeChromePanelRef.current = () => setPanel(null);
    return () => {
      closeChromePanelRef.current = null;
    };
  }, [closeChromePanelRef]);

  useEffect(() => {
    if (!panel) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (panel === 'filters' && filtersWrapRef.current?.contains(t)) return;
      if ((panel === 'view' || panel === 'data') && layersWrapRef.current?.contains(t)) return;
      if (panel === 'actions' && actionsWrapRef.current?.contains(t)) return;
      setPanel(null);
    }
    // Esc is owned by MapPage capture stack (topmost layer only).
    document.addEventListener('mousedown', onDoc);
    return () => {
      document.removeEventListener('mousedown', onDoc);
    };
  }, [panel]);

  function resetFilters() {
    setGroupBy('ip');
    setFilter('all');
    setHideIntraCountry(false);
    setRepCategories(new Set());
    setRepLists(new Set());
    setRepSide('any');
    setRepColorArcs(false);
    setRepHitsOnly(false);
    setSearch('');
    clearFocusedCountry();
  }

  const filterChips = describeActiveMapFilters({
    groupBy,
    subnetMask,
    filter,
    repFilterCount,
    repColorArcs,
    repHitsOnly,
    hideIntraCountry,
    search,
    focusedCountry,
    setGroupBy,
    setSubnetMask,
    setFilter,
    setHideIntraCountry,
    setRepCategories,
    setRepLists,
    setRepSide,
    setRepColorArcs,
    setRepHitsOnly,
    setSearch,
    clearFocusedCountry,
  });

  function openSaveHunt() {
    if (!huntSave) return;
    setHuntDraft(mapViewToHuntState({ ...huntSave, search }));
    setPanel(null);
  }

  const sheetOpen = Boolean(panel) || builderOpen;

  return (
    <div className={`map-chrome${sheetOpen && loading ? ' is-fetching' : ''}`}>
      {sheetOpen ? (
        <button
          type="button"
          className="map-sheet-backdrop"
          aria-label="Закрыть панель"
          onClick={() => {
            setPanel(null);
            setBuilderOpen(false);
          }}
        />
      ) : null}
      {sheetOpen && loading ? (
        <div className="map-chrome-fetch-chip" role="status" aria-live="polite">
          <span className="map-loading-spinner" aria-hidden="true" />
          <span>{loadingPhase}</span>
        </div>
      ) : null}
      <header className="topbar">
        {onToggleNav ? (
          <button
            type="button"
            className={`map-nav-toggle${navOpen ? ' is-open' : ''}`}
            aria-label={navOpen ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={navOpen}
            aria-controls="map-nav-drawer"
            onClick={() => {
              setPanel(null);
              setBuilderOpen(false);
              onToggleNav();
            }}
          >
            <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              {navOpen ? (
                <path d="M6 6l12 12M18 6L6 18" />
              ) : (
                <>
                  <path d="M4 7h16" />
                  <path d="M4 12h16" />
                  <path d="M4 17h16" />
                </>
              )}
            </svg>
          </button>
        ) : null}
        <div className="search-box">
          <svg className="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="text"
            aria-label="Поиск по карте"
            aria-describedby={builderOpen ? undefined : 'mapSearchHint'}
            placeholder="IP, страна, действие…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            type="button"
            className={`search-builder-toggle${builderOpen ? ' active' : ''}`}
            aria-label="Конструктор запроса"
            aria-expanded={builderOpen}
            aria-controls="searchBuilderPanel"
            title="Конструктор запроса"
            onClick={openBuilder}
          >
            <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M3 5h18" />
              <path d="M6 12h12" />
              <path d="M10 19h4" />
            </svg>
            <span className="search-builder-toggle-label">Конструктор</span>
          </button>
          {!builderOpen ? (
            <p className="search-dsl-hint" id="mapSearchHint">
              Например: <code>Мумбаи</code> · <code>action:blocked</code> · «Конструктор» ·{' '}
              <kbd>/</kbd> фокус
            </p>
          ) : null}
          <SearchBuilder
            open={builderOpen}
            onOpenChange={setBuilderOpen}
            search={search}
            onApply={setSearch}
          />
        </div>

        {huntDraft ? (
          <SaveHuntModal mapState={huntDraft} onClose={() => setHuntDraft(null)} />
        ) : null}

        <div className="period-control">
          <span>Период:</span>
          <div className="period-tabs" role="group" aria-label="Период данных">
            {periodSections.presets.map(([v, label]) => (
              <button
                key={v}
                type="button"
                className={period === v ? 'active' : undefined}
                aria-pressed={period === v}
                onClick={() => setPeriod(v)}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            className="period-more"
            title="Другой период"
            aria-label="Другой период"
            value={isPeriodPreset(period) ? '' : period}
            onChange={(e) => {
              const next = e.target.value;
              if (next) setPeriod(next);
            }}
          >
            <option value="">{isPeriodPreset(period) ? 'Ещё…' : 'Сменить…'}</option>
            <optgroup label="Короткие">
              {periodSections.moreShort.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Длинные">
              {periodSections.moreLong.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </optgroup>
            <option value={periodSections.custom[0]}>{periodSections.custom[1]}</option>
          </select>
          <div className={`period-custom${period === 'custom' ? ' visible' : ''}`}>
            <label htmlFor="periodFrom">От</label>
            <input
              type="datetime-local"
              id="periodFrom"
              value={periodFrom}
              onChange={(e) => setPeriodFrom(e.target.value)}
            />
            <label htmlFor="periodTo">До</label>
            <input
              type="datetime-local"
              id="periodTo"
              value={periodTo}
              onChange={(e) => setPeriodTo(e.target.value)}
            />
            <button type="button" className="period-apply-btn" onClick={() => void fetchData()}>
              Применить
            </button>
          </div>
        </div>

        <div className="map-chrome-trigger" ref={filtersWrapRef}>
          <button
            type="button"
            className={`map-chrome-btn${panel === 'filters' ? ' active' : ''}`}
            aria-expanded={panel === 'filters'}
            aria-haspopup="dialog"
            onClick={() => openPanel('filters')}
          >
            Фильтры
            {filtersActive > 0 && filterChips.length === 0 ? (
              <span className="map-chrome-badge">{filtersActive}</span>
            ) : null}
          </button>
          <MapFiltersPanel
            open={panel === 'filters'}
            grouping={grouping}
            reputation={{
              reputationEnabled,
              ipMode,
              repCategories,
              setRepCategories,
              repLists,
              setRepLists,
              repSide,
              setRepSide,
              repColorArcs,
              setRepColorArcs,
              repHitsOnly,
              setRepHitsOnly,
              repTree,
            }}
            learningNote={learningNote}
          />
        </div>

        <div className="map-chrome-trigger map-chrome-trigger-split" ref={layersWrapRef}>
          <button
            type="button"
            className={`map-chrome-btn${panel === 'view' ? ' active' : ''}`}
            aria-expanded={panel === 'view'}
            aria-haspopup="dialog"
            onClick={() => openPanel('view')}
          >
            Вид
          </button>
          <button
            type="button"
            className={`map-chrome-btn${panel === 'data' ? ' active' : ''}`}
            aria-expanded={panel === 'data'}
            aria-haspopup="dialog"
            onClick={() => openPanel('data')}
          >
            Данные
          </button>
          <MapLayersPanel
            open={panel === 'view' || panel === 'data'}
            mode={panel === 'data' ? 'data' : 'view'}
            viewMode={layers.viewMode}
            setViewMode={layers.setViewMode}
            viz={layers.viz}
            data={layers.data}
            globe={layers.globe}
          />
        </div>

        <div className="map-chrome-trigger" ref={actionsWrapRef}>
          <button
            type="button"
            className={`map-chrome-btn${panel === 'actions' ? ' active' : ''}`}
            aria-expanded={panel === 'actions'}
            aria-haspopup="dialog"
            onClick={() => openPanel('actions')}
          >
            Действия
          </button>
          {panel === 'actions' ? (
            <div className="map-chrome-panel map-actions-panel" role="dialog" aria-label="Действия">
              <div className="map-chrome-panel-head">
                <span>Действия</span>
              </div>
              <div className="map-chrome-panel-section">
                {saveHuntHint ? (
                  <p className="hint">Новая охота сохраняется кнопкой «Сохранить охоту» — запоминает период, группировку и фильтр, которые сейчас на карте.</p>
                ) : null}
                <div className="map-layers-actions">
                  {huntSave ? (
                    <button type="button" className="map-chrome-action-btn" onClick={openSaveHunt}>
                      Сохранить охоту
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="map-chrome-action-btn"
                    onClick={() => {
                      void layers.tools.exportPng();
                      setPanel(null);
                    }}
                  >
                    Экспорт PNG
                  </button>
                  <button
                    type="button"
                    className="map-chrome-action-btn"
                    onClick={() => {
                      layers.tools.resetView();
                      setPanel(null);
                    }}
                  >
                    Сбросить вид
                  </button>
                  <button
                    type="button"
                    className="map-chrome-action-btn"
                    onClick={() => {
                      void layers.tools.fetchData();
                      setPanel(null);
                    }}
                  >
                    Обновить данные
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className="topbar-spacer" />
        <UserMenu />
        <SystemHealthPill />
      </header>
      {filterChips.length > 0 ? (
        <div className="map-chrome-chips-row">
          <MapFilterChipsBar chips={filterChips} onResetAll={resetFilters} />
        </div>
      ) : null}
    </div>
  );
}
