import type { KeyboardEvent, RefObject } from 'react';
import type { ObservePeriod } from './systemFormat';
import { rovingGroupKeyNav } from './rovingGroup';
import { CHART_TITLES } from './systemCharts';
import { PERIODS } from './systemTypes';

const PERIOD_VALUES = PERIODS.map(([v]) => v) as ObservePeriod[];

function ChartCard({
  title,
  hostRef,
  height,
}: {
  title: string;
  hostRef: RefObject<HTMLDivElement | null>;
  height: number;
}) {
  return (
    <div className="card chart-card">
      <div className="chart-pending">
        <div className="chart-title">{title}</div>
        <div className="chart-skeleton" aria-hidden="true">
          <span className="skeleton skeleton-block" />
        </div>
      </div>
      <div className="chart-host" ref={hostRef} style={{ height }} />
    </div>
  );
}

export function SystemChartsTab({
  period,
  onPeriodChange,
  chartEvents,
  chartLag,
  chartCpu,
  chartMem,
  chartBuffer,
  chartStorage,
  chartsError = null,
  chartsStale = false,
  onRetryCharts,
  onCopyLink,
  onExportCsv,
  canExportCsv = false,
}: {
  period: ObservePeriod;
  onPeriodChange: (period: ObservePeriod) => void;
  chartEvents: RefObject<HTMLDivElement | null>;
  chartLag: RefObject<HTMLDivElement | null>;
  chartCpu: RefObject<HTMLDivElement | null>;
  chartMem: RefObject<HTMLDivElement | null>;
  chartBuffer: RefObject<HTMLDivElement | null>;
  chartStorage: RefObject<HTMLDivElement | null>;
  chartsError?: string | null;
  chartsStale?: boolean;
  onRetryCharts?: () => void;
  onCopyLink?: () => void;
  onExportCsv?: () => void;
  canExportCsv?: boolean;
}) {
  return (
    <>
      {chartsError ? (
        <div className="observe-error" role="alert">
          <p className="observe-error-msg">
            {chartsStale ? `${chartsError} Показаны последние загруженные графики.` : chartsError}
          </p>
          {onRetryCharts ? (
            <button type="button" className="btn sm" onClick={onRetryCharts}>
              Повторить
            </button>
          ) : null}
        </div>
      ) : null}
      <div
        className="charts-period-bar"
        role="toolbar"
        aria-label="Период графиков"
        onKeyDown={(e: KeyboardEvent<HTMLElement>) =>
          rovingGroupKeyNav(e, {
            values: PERIOD_VALUES,
            active: period,
            onSelect: onPeriodChange,
          })
        }
      >
        <div className="period-tabs">
          {PERIODS.map(([v, label]) => (
            <button
              key={v}
              type="button"
              data-period={v}
              data-roving-value={v}
              className={period === v ? 'active' : ''}
              aria-pressed={period === v}
              tabIndex={period === v ? 0 : -1}
              onClick={() => onPeriodChange(v)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="charts-period-actions">
          {onCopyLink ? (
            <button type="button" className="btn ghost sm" onClick={onCopyLink}>
              Ссылка
            </button>
          ) : null}
          {onExportCsv ? (
            <button
              type="button"
              className="btn ghost sm"
              onClick={onExportCsv}
              disabled={!canExportCsv}
              title={canExportCsv ? 'Скачать ряды метрик CSV' : 'Нет данных для выгрузки'}
            >
              Скачать CSV
            </button>
          ) : null}
        </div>
      </div>
      <section className="row cols-2">
        <ChartCard title={CHART_TITLES.events} hostRef={chartEvents} height={240} />
        <ChartCard title={CHART_TITLES.lag} hostRef={chartLag} height={240} />
      </section>
      <section className="row cols-2">
        <ChartCard title={CHART_TITLES.cpu} hostRef={chartCpu} height={280} />
        <ChartCard title={CHART_TITLES.mem} hostRef={chartMem} height={280} />
      </section>
      <section className="row cols-2">
        <ChartCard title={CHART_TITLES.buffer} hostRef={chartBuffer} height={200} />
        <ChartCard title={CHART_TITLES.storage} hostRef={chartStorage} height={200} />
      </section>
    </>
  );
}
