import type { Dispatch, SetStateAction } from 'react';
import {
  MAP_GROUP_BY_LABELS,
  MAP_SUBNET_MASK_DEFAULT,
  MAP_SUBNET_MASK_OPTIONS,
} from '@/lib/mapGrouping';
import { mapRuCountry } from './mapConstants';
import { categoryLabel } from './mapReputation';
import type { RepFilterSide } from './mapTypes';

export type MapFiltersPanelProps = {
  open: boolean;
  grouping: {
    groupBy: string;
    setGroupBy: (v: string) => void;
    subnetMask: number;
    setSubnetMask: (v: number) => void;
    filter: 'all' | 'allowed' | 'blocked';
    setFilter: (v: 'all' | 'allowed' | 'blocked') => void;
    hideIntraCountry: boolean;
    setHideIntraCountry: (v: boolean) => void;
  };
  reputation: {
    reputationEnabled: boolean;
    ipMode: boolean;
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
  /** Quiet status (e.g. anomaly baseline learning). */
  learningNote?: string | null;
};

/** Count of non-default filter dimensions for the topbar badge (excludes search). */
export function countActiveMapFilters(opts: {
  groupBy: string;
  filter: string;
  repFilterCount: number;
  repColorArcs: boolean;
  repHitsOnly?: boolean;
  hideIntraCountry: boolean;
  focusedCountry?: string | null;
}): number {
  return describeActiveMapFilters({ ...opts, search: '' }).filter((c) => c.id !== 'search').length;
}

const GROUP_BY_LABELS: Record<string, string> = MAP_GROUP_BY_LABELS;

export type ActiveMapFilterChip = {
  id: string;
  label: string;
  clear: () => void;
};

/** Human-readable chips for non-default map query dimensions. */
export function describeActiveMapFilters(opts: {
  groupBy: string;
  subnetMask?: number;
  filter: string;
  repFilterCount: number;
  repColorArcs: boolean;
  repHitsOnly?: boolean;
  hideIntraCountry: boolean;
  search?: string;
  focusedCountry?: string | null;
  setGroupBy?: (v: string) => void;
  setSubnetMask?: (v: number) => void;
  setFilter?: (v: 'all' | 'allowed' | 'blocked') => void;
  setHideIntraCountry?: (v: boolean) => void;
  setRepCategories?: Dispatch<SetStateAction<Set<string>>>;
  setRepLists?: Dispatch<SetStateAction<Set<string>>>;
  setRepSide?: (v: RepFilterSide) => void;
  setRepColorArcs?: (v: boolean) => void;
  setRepHitsOnly?: (v: boolean) => void;
  setSearch?: (v: string) => void;
  clearFocusedCountry?: () => void;
}): ActiveMapFilterChip[] {
  const chips: ActiveMapFilterChip[] = [];
  const search = (opts.search || '').trim();
  const focused = (opts.focusedCountry || '').trim();

  // Country click-focus first — most often missed when the detail panel is closed.
  if (focused) {
    chips.push({
      id: 'focus',
      label: `Фокус: ${mapRuCountry(focused)}`,
      clear: () => opts.clearFocusedCountry?.(),
    });
  }

  if (opts.groupBy !== 'ip') {
    const mask =
      opts.groupBy === 'subnet' ? opts.subnetMask || MAP_SUBNET_MASK_DEFAULT : null;
    chips.push({
      id: 'groupBy',
      label:
        mask != null
          ? `Группа: Подсеть /${mask}`
          : `Группа: ${GROUP_BY_LABELS[opts.groupBy] || opts.groupBy}`,
      clear: () => opts.setGroupBy?.('ip'),
    });
  }
  if (opts.filter === 'allowed') {
    chips.push({
      id: 'filter-allowed',
      label: 'Только разрешения',
      clear: () => opts.setFilter?.('all'),
    });
  } else if (opts.filter === 'blocked') {
    chips.push({
      id: 'filter-blocked',
      label: 'Только блокировки',
      clear: () => opts.setFilter?.('all'),
    });
  }
  if (opts.repHitsOnly) {
    chips.push({
      id: 'repHits',
      label: 'Только с репутацией',
      clear: () => opts.setRepHitsOnly?.(false),
    });
  }
  if (opts.repFilterCount > 0) {
    chips.push({
      id: 'rep',
      label: `Репутация: ${opts.repFilterCount}`,
      clear: () => {
        opts.setRepCategories?.(new Set());
        opts.setRepLists?.(new Set());
        opts.setRepSide?.('any');
      },
    });
  }
  if (opts.repColorArcs) {
    chips.push({
      id: 'repColor',
      label: 'Цвет по репутации',
      clear: () => opts.setRepColorArcs?.(false),
    });
  }
  if ((opts.groupBy === 'city' || opts.groupBy === 'city_country') && opts.hideIntraCountry) {
    chips.push({
      id: 'hideIntra',
      label: 'Скрыть внутри страны',
      clear: () => opts.setHideIntraCountry?.(false),
    });
 }
  if (search) {
    const short = search.length > 28 ? `${search.slice(0, 28)}…` : search;
    chips.push({
      id: 'search',
      label: `Запрос: ${short}`,
      clear: () => opts.setSearch?.(''),
    });
  }
  return chips;
}

/** Persistent chip row under map chrome (and optional reuse). */
export function MapFilterChipsBar({
  chips,
  onResetAll,
}: {
  chips: ActiveMapFilterChip[];
  onResetAll: () => void;
}) {
  if (!chips.length) return null;
  return (
    <div className="map-filter-chips" role="list" aria-label="Активные фильтры карты">
      {chips.map((chip) => (
        <button
          key={chip.id}
          type="button"
          className="map-filter-chip"
          role="listitem"
          title={`Сбросить: ${chip.label}`}
          onClick={chip.clear}
        >
          <span>{chip.label}</span>
          <span className="map-filter-chip-x" aria-hidden>
            ×
          </span>
        </button>
      ))}
      <button type="button" className="map-filter-chips-reset" onClick={onResetAll}>
        Сбросить всё
      </button>
    </div>
  );
}

export function MapFiltersPanel({
  open,
  grouping,
  reputation,
  learningNote,
}: MapFiltersPanelProps) {
  const {
    groupBy,
    setGroupBy,
    subnetMask,
    setSubnetMask,
    filter,
    setFilter,
    hideIntraCountry,
    setHideIntraCountry,
  } = grouping;
  const {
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
  } = reputation;

  if (!open) return null;

  return (
    <div className="map-chrome-panel map-filters-panel" role="dialog" aria-label="Фильтры карты">
      <div className="map-chrome-panel-head">
        <span>Фильтры</span>
      </div>

      {learningNote ? (
        <div className="map-chrome-panel-section map-filters-active">
          <p className="map-learning-note" role="status">
            {learningNote}
          </p>
        </div>
      ) : null}

      <div className="map-chrome-panel-section">
        <div className="map-chrome-panel-label">Группировка</div>
        <select
          className="map-chrome-select"
          value={groupBy}
          onChange={(e) => setGroupBy(e.target.value)}
          aria-label="Группировка"
        >
          <option value="ip">IP</option>
          <option value="subnet">Подсеть</option>
          <option value="city">Город</option>
          <option value="country">Страна</option>
          <option value="continent">Континент</option>
          <option value="city_country">Город / страна</option>
        </select>
        {groupBy === 'subnet' ? (
          <>
            <div className="map-chrome-panel-label" style={{ marginTop: 10 }}>
              Маска
            </div>
            <select
              className="map-chrome-select"
              value={subnetMask}
              onChange={(e) => setSubnetMask(Number(e.target.value))}
              aria-label="Маска подсети"
            >
              {MAP_SUBNET_MASK_OPTIONS.map((bits) => (
                <option key={bits} value={bits}>
                  /{bits}
                </option>
              ))}
              {!MAP_SUBNET_MASK_OPTIONS.includes(
                subnetMask as (typeof MAP_SUBNET_MASK_OPTIONS)[number],
              ) ? (
                <option value={subnetMask}>/{subnetMask}</option>
              ) : null}
            </select>
            <p className="map-chrome-hint">
              Узлы и дуги схлопываются по IPv4-префиксу (например /8, /16, /24).
            </p>
          </>
        ) : null}
        {groupBy === 'city_country' ? (
          <p className="map-chrome-hint">
            Свои сети → города (Сети предприятия); остальные → страны
          </p>
        ) : null}
      </div>

      {groupBy === 'city' || groupBy === 'city_country' ? (
        <div className="map-chrome-panel-section">
          <label className="side-toggle">
            <input
              type="checkbox"
              checked={hideIntraCountry}
              onChange={(e) => setHideIntraCountry(e.target.checked)}
            />
            <span>Скрыть связи внутри страны</span>
          </label>
        </div>
      ) : null}

      <div className="map-chrome-panel-section">
        <div className="map-chrome-panel-label">Статус</div>
        <div className="map-chrome-filter-tabs">
          <button
            type="button"
            className={filter === 'all' ? 'active' : ''}
            onClick={() => setFilter('all')}
          >
            Все
          </button>
          <button
            type="button"
            className={`allowed${filter === 'allowed' ? ' active' : ''}`}
            onClick={() => setFilter('allowed')}
          >
            Разрешённые
          </button>
          <button
            type="button"
            className={`blocked${filter === 'blocked' ? ' active' : ''}`}
            onClick={() => setFilter('blocked')}
          >
            Заблокированные
          </button>
        </div>
      </div>

      {reputationEnabled ? (
        <div className="map-chrome-panel-section">
          <div className="map-chrome-panel-label">Репутация</div>
          {!ipMode ? (
            <>
              <p className="map-chrome-hint">Репутация считается по IP. Карта перейдёт с городов на адреса.</p>
              <button
                type="button"
                className="map-chrome-inline-action"
                onClick={() => {
                  const ok = window.confirm(
                    'Репутация считается по IP. Карта перейдёт с городов на адреса. Продолжить?',
                  );
                  if (!ok) return;
                  setGroupBy('ip');
                }}
              >
                Переключить на IP
              </button>
            </>
          ) : (
            <>
              <div className="rep-menu-side">
                <label htmlFor="repFilterSide">Сторона</label>
                <select
                  id="repFilterSide"
                  value={repSide}
                  onChange={(e) => setRepSide(e.target.value as RepFilterSide)}
                >
                  <option value="any">источник или назначение</option>
                  <option value="src">только источник</option>
                  <option value="dst">только назначение</option>
                  <option value="both">оба конца</option>
                </select>
              </div>
              <label className="rep-color-toggle">
                <input
                  type="checkbox"
                  checked={repHitsOnly}
                  onChange={(e) => setRepHitsOnly(e.target.checked)}
                />
                Только дуги с репутацией
              </label>
              <label className="rep-color-toggle">
                <input
                  type="checkbox"
                  checked={repColorArcs}
                  onChange={(e) => setRepColorArcs(e.target.checked)}
                />
                Окрашивать дуги с хитом
              </label>
              <p className="rep-menu-hint">
                Частные и спец. сети (RFC1918, CGNAT, loopback) не учитываются. В деталях дуги
                смотрите «диапазон».
              </p>
              <div className="rep-menu-body">
                {Object.keys(repTree).length === 0 ? (
                  <div className="rep-menu-empty">Нет совпадений на карте</div>
                ) : (
                  Object.keys(repTree)
                    .sort()
                    .map((cat) => (
                      <div key={cat}>
                        <label className="rep-cat">
                          <input
                            type="checkbox"
                            checked={repCategories.has(cat)}
                            onChange={(e) => {
                              setRepCategories((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(cat);
                                else next.delete(cat);
                                return next;
                              });
                            }}
                          />{' '}
                          <strong>{categoryLabel(cat)}</strong>{' '}
                          <span className="rep-cat-key">({cat})</span>
                        </label>
                        {Array.from(repTree[cat])
                          .sort()
                          .map((list) => (
                            <label className="rep-list" key={list}>
                              <input
                                type="checkbox"
                                checked={repLists.has(list)}
                                onChange={(e) => {
                                  setRepLists((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(list);
                                    else next.delete(list);
                                    return next;
                                  });
                                }}
                              />{' '}
                              {list}
                            </label>
                          ))}
                      </div>
                    ))
                )}
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
