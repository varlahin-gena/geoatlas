import uPlot from 'uplot';
import { fmtNumber } from '@/lib/format';
import { fmtBytes, fmtBytesAxisTicks, formatChartAxisTimes, num, seriesYMax } from './systemFormat';
import type { HistoryPoint } from './systemTypes';

export const CHART_TITLES = {
  events: 'События в секунду',
  lag: 'Задержка приёма, с',
  cpu: 'Процессор контейнеров, %',
  mem: 'Память контейнеров',
  buffer: 'Буферы',
  storage: 'Размер хранилища',
} as const;

const PALETTE_FALLBACK = ['#6b8fb8', '#9b9b9b', '#7a7a7a', '#b4b4b4', '#8a8a8a'];
const PALETTE_VARS = ['--accent', '--text-dim', '--text-muted', '--text', '--border-strong'];

function chartPalette(): string[] {
  if (typeof document === 'undefined') return PALETTE_FALLBACK;
  const cs = getComputedStyle(document.documentElement);
  return PALETTE_VARS.map((name, i) => {
    const v = cs.getPropertyValue(name).trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : PALETTE_FALLBACK[i];
  });
}

function chartAxisStroke(): string {
  if (typeof document === 'undefined') return '#9b9b9b';
  const v = getComputedStyle(document.documentElement).getPropertyValue('--text-dim').trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : '#9b9b9b';
}

export function alignSeries(
  series: Record<string, HistoryPoint[]> | undefined,
  keys: string[],
): { xs: number[]; ys: number[][] } {
  const maps = keys.map((k) => {
    const m = new Map<number, number>();
    for (const p of series?.[k] || []) {
      const t = Math.floor(new Date(p.t).getTime() / 1000);
      if (Number.isFinite(t)) m.set(t, num(p.v));
    }
    return m;
  });
  const xs = Array.from(
    new Set(maps.flatMap((m) => Array.from(m.keys()))),
  ).sort((a, b) => a - b);
  const ys = maps.map((m) => xs.map((t) => (m.has(t) ? (m.get(t) as number) : null as unknown as number)));
  return { xs, ys };
}

export type ChartFormatOpts = {
  isBytes?: boolean;
  isPercent?: boolean;
  isInt?: boolean;
  /** Rate charts: flat zero looks like a broken scale — show empty instead. */
  emptyIfAllZero?: boolean;
  emptyTitle?: string;
  emptyDesc?: string;
};

function formatSeriesValue(v: number | null | undefined, opts?: ChartFormatOpts): string {
  if (v == null || Number.isNaN(Number(v))) return 'н/д';
  if (opts?.isPercent) return `${Number(v).toFixed(2)}%`;
  if (opts?.isBytes) return fmtBytes(v);
  if (opts?.isInt) return fmtNumber(Math.round(Number(v)));
  const n = Number(v);
  if (Math.abs(n) < 1) return n.toFixed(3);
  if (Math.abs(n) < 100) return n.toFixed(1);
  return fmtNumber(Math.round(n));
}

/** Color marker + text label (never color-only). */
function buildChartLegend(labels: string[], colors: string[]): HTMLDivElement {
  const legend = document.createElement('div');
  legend.className = 'chart-legend';
  labels.forEach((label, i) => {
    const item = document.createElement('div');
    item.className = 'chart-legend-item';
    const color = colors[i % colors.length];
    const marker = document.createElement('span');
    marker.className = 'chart-legend-marker';
    marker.style.background = color;
    marker.setAttribute('aria-hidden', 'true');
    const labelEl = document.createElement('span');
    labelEl.className = 'chart-legend-label';
    labelEl.textContent = label;
    const valueEl = document.createElement('span');
    valueEl.className = 'chart-legend-value';
    valueEl.textContent = 'н/д';
    item.append(marker, labelEl, valueEl);
    legend.appendChild(item);
  });
  return legend;
}

function updateCustomLegend(u: uPlot, legendEl: HTMLElement, opts?: ChartFormatOpts): void {
  const valueEls = legendEl.querySelectorAll('.chart-legend-value');
  const idx = u.cursor?.idx ?? null;
  const data = u.data || [];
  valueEls.forEach((el, i) => {
    const seriesIdx = i + 1;
    const series = data[seriesIdx];
    let v: number | null = null;
    if (idx != null && series) {
      const raw = series[idx];
      v = raw == null || Number.isNaN(raw) ? null : raw;
    } else if (series?.length) {
      for (let j = series.length - 1; j >= 0; j--) {
        const raw = series[j];
        if (raw != null && !Number.isNaN(raw)) {
          v = raw;
          break;
        }
      }
    }
    el.textContent = formatSeriesValue(v, opts);
  });
}

export function makeChart(
  host: HTMLElement,
  title: string,
  labels: string[],
  xs: number[],
  ys: number[][],
  opts?: ChartFormatOpts,
): uPlot {
  host.replaceChildren();
  const titleEl = document.createElement('div');
  titleEl.className = 'chart-title';
  titleEl.textContent = title;
  const colors = chartPalette();
  const legend = buildChartLegend(labels, colors);
  const plotHost = document.createElement('div');
  plotHost.className = 'chart-plot-host';
  host.appendChild(titleEl);
  host.appendChild(legend);
  host.appendChild(plotHost);

  const series: uPlot.Series[] = [{ label: 'Время' }];
  labels.forEach((label, i) => {
    series.push({
      label,
      stroke: colors[i % colors.length],
      width: 1.5,
      fill: i === 0 && labels.length === 1 && /^#[0-9a-fA-F]{6}$/.test(colors[0]) ? `${colors[0]}22` : undefined,
      points: { show: false },
    });
  });

  const chromeH = titleEl.offsetHeight + legend.offsetHeight + 8;
  const height = Math.max(140, (host.clientHeight || 220) - chromeH);
  const plot = new uPlot(
    {
      width: host.clientWidth || 480,
      height,
      series,
      legend: { show: false },
      cursor: { drag: { x: false, y: false } },
      hooks: {
        setCursor: [(u) => updateCustomLegend(u, legend, opts)],
        setData: [(u) => updateCustomLegend(u, legend, opts)],
      },
      axes: [
        {
          stroke: chartAxisStroke(),
          grid: { stroke: 'rgba(148,163,184,0.12)' },
          values: (_u, splits) => formatChartAxisTimes(splits),
        },
        {
          stroke: chartAxisStroke(),
          size: opts?.isBytes ? 80 : 56,
          grid: { stroke: 'rgba(148,163,184,0.12)' },
          values: (_u, splits) => {
            if (opts?.isBytes) return fmtBytesAxisTicks(splits);
            return splits.map((v) => {
              if (v == null || Number.isNaN(v)) return '';
              if (opts?.isPercent) return `${v.toFixed(1)}%`;
              if (opts?.isInt) return fmtNumber(Math.round(v));
              return formatSeriesValue(v, opts);
            });
          },
        },
      ],
      scales: {
        x: { time: true },
        // Memory/storage: Y from all series max so a tall series is not clipped to another series' range.
        ...(opts?.isBytes
          ? {
              y: {
                range: () => {
                  const hi = seriesYMax(ys);
                  return [0, (hi > 0 ? hi : 1024) * 1.08];
                },
              },
            }
          : {}),
      },
    },
    [xs, ...ys],
    plotHost,
  );
  updateCustomLegend(plot, legend, opts);
  return plot;
}
