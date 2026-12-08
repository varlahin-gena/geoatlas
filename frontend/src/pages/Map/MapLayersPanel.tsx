import { fmtNumber } from '@/lib/format';
import {
  MAP_REFRESH_DEFAULT_SEC,
  MAP_REFRESH_PRESETS_SEC,
  parseMapRefreshSec,
  type MapRefreshSec,
} from './mapRefreshInterval';

type MapLayersPanelMode = 'view' | 'data';

export type MapLayersPanelProps = {
  open: boolean;
  mode: MapLayersPanelMode;
  viewMode: 'map' | 'globe';
  setViewMode: (mode: 'map' | 'globe') => void;
  tools: {
    fetchData: () => void | Promise<void>;
    resetView: () => void;
    exportPng: () => void | Promise<void>;
    saveHunt?: () => void;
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

export function MapLayersPanel({
  open,
  mode,
  viewMode,
  setViewMode,
  tools,
  viz,
  data,
  globe,
}: MapLayersPanelProps) {
  const {
    minCount,
    setMinCount,
    arcCountInfo,
    maxArcs,
    setMaxArcs,
    showStats,
    setShowStats,
    showHeatmap,
    setShowHeatmap,
    showCountryLabels,
    setShowCountryLabels,
    monoArcs,
    setMonoArcs,
  } = viz;
  const { autoRefresh, setAutoRefresh, refreshIntervalSec, setRefreshIntervalSec, dataSource, selectDataSource, backupAttached } =
    data;
  const { autoRotate, setAutoRotate } = globe;
  const refreshEnabled = autoRefresh && dataSource === 'live';

  if (!open) return null;

  const title = mode === 'view' ? 'Вид' : 'Данные';

  return (
    <div className="map-chrome-panel map-layers-panel" role="dialog" aria-label={title}>
      <div className="map-chrome-panel-head">
        <span>{title}</span>
      </div>

      <div className="map-layers-grid">
        {mode === 'view' ? (
          <>
            <div className="map-chrome-panel-section">
              <div className="map-chrome-panel-label">Режим</div>
              <div className="mode-switch mode-switch-data">
                <button
                  type="button"
                  className={viewMode === 'map' ? 'active' : ''}
                  onClick={() => setViewMode('map')}
                >
                  Карта
                </button>
                <button
                  type="button"
                  className={viewMode === 'globe' ? 'active' : ''}
                  onClick={() => setViewMode('globe')}
                >
                  Глобус
                </button>
              </div>
            </div>

            <div className="map-chrome-panel-section">
              <div className="map-chrome-panel-label">Оверлеи</div>
              <p className="map-chrome-hint">
                Легенда справа скрыта по умолчанию — кнопка «Легенда» на карте.
              </p>
              <label className="side-toggle">
                <input type="checkbox" checked={showStats} onChange={(e) => setShowStats(e.target.checked)} />
                <span>Вкладка «Статистика» в легенде</span>
              </label>
              <label
                className="side-toggle"
                title="2D: заливка стран (на глобусе тепловая карта отключена)"
                style={{ display: viewMode === 'globe' ? 'none' : undefined }}
              >
                <input
                  type="checkbox"
                  checked={showHeatmap}
                  onChange={(e) => setShowHeatmap(e.target.checked)}
                />
                <span>Тепловая карта стран</span>
              </label>
              <label className="side-toggle">
                <input
                  type="checkbox"
                  checked={showCountryLabels}
                  onChange={(e) => setShowCountryLabels(e.target.checked)}
                />
                <span>Названия стран</span>
              </label>
              <label className="side-toggle" title="Все дуги одним цветом">
                <input type="checkbox" checked={monoArcs} onChange={(e) => setMonoArcs(e.target.checked)} />
                <span>Один цвет линий</span>
              </label>
              {viewMode === 'globe' ? (
                <label className="side-toggle">
                  <input
                    type="checkbox"
                    checked={autoRotate}
                    onChange={(e) => setAutoRotate(e.target.checked)}
                  />
                  <span>Авто-вращение глобуса</span>
                </label>
              ) : null}
            </div>

            <details className="map-chrome-panel-section map-chrome-more">
              <summary className="map-chrome-more-summary">
                <svg className="map-chrome-more-caret" viewBox="0 0 256 256" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z"
                  />
                </svg>
                <span>Ещё: пороги и действия</span>
              </summary>
              <div className="map-chrome-more-body">
                <div className="map-chrome-panel-label">Порог событий на связь</div>
                <input
                  type="range"
                  className="side-range"
                  min={1}
                  max={50}
                  value={minCount}
                  onChange={(e) => setMinCount(Number(e.target.value))}
                />
                <div className="side-range-label">
                  <span>
                    от <b>{minCount}</b> соб.
                  </span>
                  <span
                    style={{
                      color: arcCountInfo.total > arcCountInfo.shown ? 'var(--orange)' : 'var(--text-muted)',
                    }}
                  >
                    {arcCountInfo.total > arcCountInfo.shown
                      ? `${fmtNumber(arcCountInfo.shown)} из ${fmtNumber(arcCountInfo.total)}`
                      : `${fmtNumber(arcCountInfo.shown)} связей`}
                  </span>
                </div>

                <div className="map-chrome-panel-label" style={{ marginTop: 12 }}>
                  Лимит дуг
                </div>
                <input
                  type="range"
                  className="side-range"
                  min={100}
                  max={20000}
                  step={100}
                  value={maxArcs}
                  onChange={(e) => setMaxArcs(Number(e.target.value))}
                />
                <div className="side-range-label">
                  <span>
                    до <b>{fmtNumber(maxArcs)}</b> дуг
                  </span>
                </div>

                <div className="map-chrome-panel-label" style={{ marginTop: 12 }}>
                  Действия
                </div>
                <div className="map-layers-actions">
                  <button type="button" className="map-chrome-action-btn" onClick={tools.resetView}>
                    Сбросить вид
                  </button>
                  <button
                    type="button"
                    className="map-chrome-action-btn"
                    onClick={() => void tools.exportPng()}
                  >
                    Экспорт PNG
                  </button>
                </div>
              </div>
            </details>
          </>
        ) : (
          <>
            <div className="map-chrome-panel-section">
              <div className="map-chrome-panel-label">Действия</div>
              <div className="map-layers-actions">
                <button type="button" className="map-chrome-action-btn" onClick={() => void tools.fetchData()}>
                  Обновить
                </button>
                {tools.saveHunt ? (
                  <button type="button" className="map-chrome-action-btn" onClick={tools.saveHunt}>
                    Сохранить охоту
                  </button>
                ) : null}
              </div>
            </div>

            <div className="map-chrome-panel-section">
              <div className="map-chrome-panel-label">Источник данных</div>
              <p
                className={`map-data-source-status${dataSource === 'backup' ? ' is-backup' : ' is-live'}`}
                role="status"
              >
                {dataSource === 'live' ? 'Сейчас: прямой эфир' : 'Сейчас: резервная копия'}
              </p>
              <div
                className="mode-switch mode-switch-data mode-switch-source"
                title={
                  backupAttached
                    ? `Резервная копия: ${backupAttached}`
                    : 'Сначала подключите резервную копию в Мониторинге системы'
                }
              >
                <button
                  type="button"
                  className={dataSource === 'live' ? 'active' : ''}
                  title="Прямой эфир"
                  aria-pressed={dataSource === 'live'}
                  onClick={() => selectDataSource('live')}
                >
                  Прямой эфир
                </button>
                <button
                  type="button"
                  className={dataSource === 'backup' ? 'active' : ''}
                  disabled={!backupAttached && dataSource !== 'backup'}
                  title="Резервная копия"
                  aria-pressed={dataSource === 'backup'}
                  onClick={() => selectDataSource('backup')}
                >
                  Резервная копия
                </button>
              </div>
              {backupAttached ? (
                <p className="hint" style={{ marginTop: 6, fontSize: 12 }}>
                  Подключена <code>{backupAttached}</code>
                </p>
              ) : (
                <p className="hint" style={{ marginTop: 6, fontSize: 12 }}>
                  Нет подключённой резервной копии
                </p>
              )}
            </div>

            <div className="map-chrome-panel-section">
              <div className="map-chrome-panel-label">Обновление</div>
              <label className="side-toggle">
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  disabled={dataSource === 'backup'}
                  onChange={(e) => setAutoRefresh(e.target.checked)}
                />
                <span>Авто-обновление</span>
              </label>
              <label className="side-field" style={{ marginTop: 8 }}>
                <span className="map-chrome-panel-label" style={{ marginBottom: 0 }}>
                  Интервал
                </span>
                <select
                  className="map-chrome-select"
                  value={parseMapRefreshSec(refreshIntervalSec)}
                  disabled={!refreshEnabled}
                  aria-label="Интервал авто-обновления линий"
                  onChange={(e) => setRefreshIntervalSec(parseMapRefreshSec(e.target.value))}
                >
                  {MAP_REFRESH_PRESETS_SEC.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec === 30 ? '30 секунд' : sec === 60 ? '1 минута' : '5 минут'}
                      {sec === MAP_REFRESH_DEFAULT_SEC ? ' (по умолчанию)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
