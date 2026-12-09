import type { RefObject } from 'react';
import { CHART_TITLES } from './systemCharts';
import { PERIODS } from './systemTypes';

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
}: {
  period: string;
  onPeriodChange: (period: string) => void;
  chartEvents: RefObject<HTMLDivElement | null>;
  chartLag: RefObject<HTMLDivElement | null>;
  chartCpu: RefObject<HTMLDivElement | null>;
  chartMem: RefObject<HTMLDivElement | null>;
  chartBuffer: RefObject<HTMLDivElement | null>;
  chartStorage: RefObject<HTMLDivElement | null>;
}) {
  return (
    <>
      <div className="charts-period-bar" role="group" aria-label="Период графиков">
        <div className="period-tabs">
          {PERIODS.map(([v, label]) => (
            <button
              key={v}
              type="button"
              data-period={v}
              className={period === v ? 'active' : ''}
              onClick={() => onPeriodChange(v)}
            >
              {label}
            </button>
          ))}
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
