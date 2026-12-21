import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import uPlot from 'uplot';
import { fetchSystemHistory } from '@/api/system';
import type { HistoryPayload } from '@/api/systemTypes';
import type { ToastKind } from '@/components/Toast';
import { usePolling } from '@/lib/usePolling';
import { alignSeries, CHART_TITLES, makeChart, type ChartFormatOpts } from './systemCharts';
import { clipSeriesToPeriod, containerLabel, linkErrorMessage, seriesAllZero } from './systemFormat';
import { CONTAINERS, type Tab } from './systemTypes';

export function useSystemCharts(
  _toast: (msg: string, kind?: ToastKind) => void,
  opts: {
    tab: Tab;
    period: string;
    autoRefresh: boolean;
    themeTick: number;
  },
) {
  const { tab, period, autoRefresh, themeTick } = opts;
  const chartEvents = useRef<HTMLDivElement>(null);
  const chartLag = useRef<HTMLDivElement>(null);
  const chartCpu = useRef<HTMLDivElement>(null);
  const chartMem = useRef<HTMLDivElement>(null);
  const chartBuffer = useRef<HTMLDivElement>(null);
  const chartStorage = useRef<HTMLDivElement>(null);
  const plotsRef = useRef<uPlot[]>([]);
  const historyFetching = useRef(false);
  const [chartsError, setChartsError] = useState<string | null>(null);
  const [chartsStale, setChartsStale] = useState(false);
  const [history, setHistory] = useState<HistoryPayload | null>(null);

  const paintHistory = useCallback((data: HistoryPayload) => {
    plotsRef.current.forEach((p) => p.destroy());
    plotsRef.current = [];

    const mk = (
      ref: RefObject<HTMLDivElement | null>,
      title: string,
      labels: string[],
      keys: string[],
      chartOpts?: ChartFormatOpts,
    ) => {
      if (!ref.current) return;
      const series = data.series || {};
      const normalized: Record<string, { t: string; v: number }[]> = {};
      for (const [k, pts] of Object.entries(series)) {
        normalized[k] = (pts || []).map((p) => ({
          t: String(p.t ?? ''),
          v: Number(p.v) || 0,
        }));
      }
      const { xs, ys } = clipSeriesToPeriod(alignSeries(normalized, keys), period);
      const zeroFlat = !!chartOpts?.emptyIfAllZero && seriesAllZero(ys);
      if (!xs.length || zeroFlat) {
        const host = ref.current;
        host.replaceChildren();
        host.classList.add('chart-host--empty');
        const titleEl = document.createElement('div');
        titleEl.className = 'chart-title';
        titleEl.textContent = title;
        const empty = document.createElement('div');
        empty.className = 'chart-empty';
        empty.setAttribute('role', 'status');
        const emptyTitle = document.createElement('p');
        emptyTitle.className = 'chart-empty-title';
        emptyTitle.textContent =
          chartOpts?.emptyTitle ||
          (zeroFlat ? 'Нет событий за выбранный период' : 'Нет данных за выбранный период');
        const emptyDesc = document.createElement('p');
        emptyDesc.className = 'chart-empty-desc';
        emptyDesc.textContent =
          chartOpts?.emptyDesc ||
          (zeroFlat
            ? 'Поток был нулевым — график не рисуем, чтобы не путать со шкалой.'
            : 'Ряд появится после накопления истории метрик.');
        empty.append(emptyTitle, emptyDesc);
        host.append(titleEl, empty);
        return;
      }
      ref.current.classList.remove('chart-host--empty');
      plotsRef.current.push(makeChart(ref.current, title, labels, xs, ys, chartOpts));
    };

    mk(
      chartEvents,
      CHART_TITLES.events,
      ['Приём', 'Запись в БД (среднее за 1 мин)'],
      ['pipeline.rate.events_per_sec', 'pipeline.ingest.events_per_sec_db'],
      {
        emptyIfAllZero: true,
        emptyTitle: 'Нет событий за выбранный период',
        emptyDesc: 'Приём и запись были на нуле — пустой ряд вместо плоской линии.',
      },
    );
    mk(chartLag, CHART_TITLES.lag, ['Задержка'], ['pipeline.ingest.lag_sec'], {
      emptyTitle: 'Задержка не строится',
      emptyDesc: 'Пока нет потока — ряд не рисуем, чтобы не путать с нулевой шкалой.',
    });
    mk(
      chartCpu,
      CHART_TITLES.cpu,
      CONTAINERS.map((c) => containerLabel(c)),
      CONTAINERS.map((c) => `container.${c}.cpu_pct`),
      { isPercent: true },
    );
    mk(
      chartMem,
      CHART_TITLES.mem,
      CONTAINERS.map((c) => containerLabel(c)),
      CONTAINERS.map((c) => `container.${c}.mem_bytes`),
      { isBytes: true },
    );
    mk(
      chartBuffer,
      CHART_TITLES.buffer,
      ['Буфер приёма', 'Очередь syslog'],
      ['pipeline.ingest.buffered_lines', 'pipeline.syslogng.queued'],
      {
        isInt: true,
        emptyIfAllZero: true,
        emptyTitle: 'Буферы пусты',
        emptyDesc: 'Очереди были на нуле — пустой ряд вместо плоской линии.',
      },
    );
    mk(
      chartStorage,
      CHART_TITLES.storage,
      ['Логи трафика'],
      ['storage.traffic_logs.bytes_on_disk'],
      { isBytes: true },
    );
  }, [period]);

  const loadHistory = useCallback(async () => {
    if (historyFetching.current) return;
    historyFetching.current = true;
    try {
      const data = await fetchSystemHistory(period);
      paintHistory(data);
      setHistory(data);
      setChartsError(null);
      setChartsStale(false);
    } catch (e) {
      setChartsError(linkErrorMessage(e, 'Не удалось загрузить графики'));
      setChartsStale(plotsRef.current.length > 0);
    } finally {
      historyFetching.current = false;
    }
  }, [period, paintHistory]);

  useEffect(() => {
    if (tab !== 'charts') {
      plotsRef.current.forEach((p) => p.destroy());
      plotsRef.current = [];
      setChartsError(null);
      setChartsStale(false);
      setHistory(null);
      return;
    }
    void loadHistory();
    return () => {
      plotsRef.current.forEach((p) => p.destroy());
      plotsRef.current = [];
    };
  }, [tab, period, themeTick, loadHistory]);

  usePolling(
    async () => {
      await loadHistory();
    },
    30000,
    autoRefresh && tab === 'charts',
    { runImmediately: false },
  );

  return {
    chartEvents,
    chartLag,
    chartCpu,
    chartMem,
    chartBuffer,
    chartStorage,
    chartsError,
    chartsStale,
    history,
    reload: loadHistory,
  };
}
