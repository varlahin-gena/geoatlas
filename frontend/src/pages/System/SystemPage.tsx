import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ackSystemAlert, putRetention } from '@/api/system';
import { AdminLayout } from '@/components/AdminLayout';
import { useToast } from '@/components/Toast';
import { fmtNumber } from '@/lib/format';
import 'uplot/dist/uPlot.min.css';
import '@/styles/system.css';
import {
  bufferTone,
  capacityTone,
  containerRunState,
  dropsTone,
  edgesAggBadge,
  edgesAggHint,
  fmtDateTimeRu,
  fmtLag,
  lagTone,
  linkErrorMessage,
  num,
  pipelineClickhouseStatus,
  pipelineIngestStatus,
  pipelineSyslogStatus,
  queueTone,
  ruCardinal,
  toneClass,
} from './systemFormat';
import { type Retention, type Tab } from './systemTypes';
import { SystemChartsTab } from './SystemChartsTab';
import { SystemOverviewTab } from './SystemOverviewTab';
import { SystemPipelineTab } from './SystemPipelineTab';
import { useSystemCharts } from './useSystemCharts';
import { useSystemStatsPolling } from './useSystemStatsPolling';

const OBSERVE_TABS = ['overview', 'pipeline', 'charts'] as const;

const TAB_LABELS: Record<Tab, string> = {
  overview: 'Обзор',
  pipeline: 'Конвейер',
  charts: 'Графики',
};

const RETENTION_DELETE: Record<keyof Pick<Retention, 'traffic_logs_days' | 'edges_days' | 'parse_errors_days' | 'system_metrics_days'>, string> = {
  traffic_logs_days: 'логи трафика',
  edges_days: 'сводки для карты',
  parse_errors_days: 'ошибки разбора',
  system_metrics_days: 'метрики системы',
};

function isObserveTab(value: string | null): value is Tab {
  return value === 'overview' || value === 'pipeline' || value === 'charts';
}

function readSavedTab(): Tab {
  try {
    const saved = localStorage.getItem('nm.system.tab');
    if (saved === 'overview' || saved === 'pipeline' || saved === 'charts') return saved;
  } catch {
    /* ignore */
  }
  return 'overview';
}

function readPolicyRedirect(): '/system/backup' | '/system/security' | null {
  try {
    const saved = localStorage.getItem('nm.system.tab');
    if (saved === 'backup') return '/system/backup';
    if (saved === 'security' || saved === 'audit') return '/system/security';
  } catch {
    /* ignore */
  }
  return null;
}

export default function SystemPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryTab = searchParams.get('tab');
  const { toast } = useToast();
  const [redirectTo] = useState(readPolicyRedirect);
  const [acking, setAcking] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(isObserveTab(queryTab) ? queryTab : readSavedTab);
  const [period, setPeriod] = useState('1h');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [themeTick, setThemeTick] = useState(0);

  const {
    stats,
    retention,
    savedRetention,
    setRetention,
    commitRetention,
    updatedAt,
    loadStats,
  } = useSystemStatsPolling(toast, autoRefresh);
  const charts = useSystemCharts(toast, { tab, period, autoRefresh, themeTick });

  useEffect(() => {
    if (!redirectTo) return;
    try {
      localStorage.setItem('nm.system.tab', 'overview');
    } catch {
      /* ignore */
    }
    navigate(redirectTo, { replace: true });
  }, [navigate, redirectTo]);

  useEffect(() => {
    document.title = 'ГеоАтлас: Мониторинг системы';
  }, []);

  useEffect(() => {
    if (isObserveTab(queryTab)) setTab(queryTab);
  }, [queryTab]);

  useEffect(() => {
    if (redirectTo) return;
    try {
      localStorage.setItem('nm.system.tab', tab);
    } catch {
      /* ignore */
    }
  }, [redirectTo, tab]);

  useEffect(() => {
    const onTheme = () => setThemeTick((n) => n + 1);
    document.addEventListener('ga-theme-change', onTheme);
    return () => document.removeEventListener('ga-theme-change', onTheme);
  }, []);

  useEffect(() => {
    document.querySelector('#adminApp.ga-system main.content')?.scrollTo(0, 0);
  }, [tab]);

  async function hideAlert(code?: string, target?: string) {
    if (!code) return;
    const key = `${code}|${target || ''}`;
    setAcking(key);
    try {
      await ackSystemAlert(code, target);
      await loadStats();
      toast('Алерт скрыт', 'success');
    } catch (err) {
      toast(linkErrorMessage(err, 'Не удалось скрыть алерт'), 'error');
    } finally {
      setAcking(null);
    }
  }

  async function saveRetention(e: FormEvent) {
    e.preventDefault();
    const cuts = (Object.keys(RETENTION_DELETE) as (keyof typeof RETENTION_DELETE)[]).filter(
      (key) => Number(retention[key] ?? 0) < Number(savedRetention[key] ?? 0),
    );
    if (cuts.length) {
      const lines = cuts.map(
        (key) => `${RETENTION_DELETE[key]}: ${savedRetention[key]} → ${retention[key]} дн.`,
      );
      const ok = window.confirm(
        `Уменьшение срока удалит данные при следующей очистке:\n\n${lines.join('\n')}`,
      );
      if (!ok) return;
    }
    try {
      const data = await putRetention({
        traffic_logs_days: retention.traffic_logs_days,
        edges_days: retention.edges_days,
        parse_errors_days: retention.parse_errors_days,
        system_metrics_days: retention.system_metrics_days,
      });
      if (data.retention) commitRetention(data.retention);
      toast('Срок хранения сохранён', 'success');
    } catch (err) {
      toast(linkErrorMessage(err, 'Не удалось сохранить срок хранения'), 'error');
    }
  }

  async function refreshObserve() {
    await loadStats();
    if (tab === 'charts') await charts.reload();
  }

  const pipeline = stats?.pipeline || {};
  const ingest = pipeline.ingest || {};
  const rate = pipeline.rate || {};
  const storage = stats?.storage || {};
  const alerts = useMemo(() => stats?.alerts || [], [stats?.alerts]);
  const edges = stats?.edges_agg;

  const eps = num(rate.input_events_per_sec ?? rate.events_per_sec);
  const lag = num(ingest.lag_sec);
  const qDepth = num(ingest.queue_depth);
  const qCap = num(ingest.queue_capacity);
  const queuePct = qCap > 0 ? qDepth / qCap : 0;
  const buffered = num(ingest.buffered_lines);
  const dropsPerSec = num(rate.drops_per_sec);
  const bufferDropsPerSec = num(rate.buffer_drops_per_sec);
  const qBytes = num(ingest.queue_bytes);
  const qBytesCap = num(ingest.queue_bytes_capacity);
  const lastDropAt =
    (stats?.health?.ingest?.last_drop_at as string | undefined) ||
    (ingest.last_drop_at as unknown as string | undefined) ||
    '';
  const epsMax = num(stats?.install_profile?.capacity?.expected_eps_max);
  const capPct = epsMax > 0 ? Math.round((eps / epsMax) * 100) : 0;
  const showInstallProfile = !!stats?.install_profile?.profile && !!epsMax && capPct > 90;
  const parseErr1h = num(pipeline.parse_errors?.count_1h ?? ingest.parse_errors_1h);
  const uptimeSec = num(stats?.uptime_sec ?? ingest.uptime_sec);
  const ingestStageStatus = stats ? pipelineIngestStatus(rate, ingest, queuePct) : '';
  const syslogng = pipeline.syslogng || {};
  const syslogngDropsPerSec = num(syslogng.drops_per_sec);
  const syslogngFifo = num(
    (stats?.install_profile?.limits?.syslog_ng as { fifo_size?: number } | undefined)?.fifo_size,
  );
  const syslogngUpRaw = stats?.health?.syslogng?.up;
  const syslogngUp = syslogngUpRaw == null ? undefined : num(syslogngUpRaw as number);
  const syslogStageStatus = stats
    ? pipelineSyslogStatus(syslogng, syslogngUp, syslogngFifo, syslogngDropsPerSec)
    : '';
  const syslogEps = num(syslogng.events_per_sec);
  const edgesHint = edgesAggHint(edges);
  const edgesBadge = edgesAggBadge(edges);
  const chHealth = (stats?.health?.clickhouse || {}) as Record<string, unknown>;
  const chStatus = pipelineClickhouseStatus(stats ? chHealth : undefined, stats ? storage : undefined);
  const chContainer = containerRunState(stats?.containers?.clickhouse);

  const healthLevel = useMemo(() => {
    if (!stats) return '' as const;
    const hasError = alerts.some((a) => a.level === 'error');
    const hasWarn = alerts.some((a) => a.level === 'warn');
    if (hasError) return 'bad' as const;
    if (hasWarn) return 'warn' as const;
    return 'ok' as const;
  }, [alerts, stats]);

  const healthText = !stats
    ? 'загрузка…'
    : healthLevel === 'bad'
      ? ruCardinal(alerts.length, 'проблема', 'проблемы', 'проблем')
      : healthLevel === 'warn'
        ? ruCardinal(alerts.length, 'предупреждение', 'предупреждения', 'предупреждений')
        : 'Система в норме';

  const alertLevelLabel = (level?: string) => {
    if (level === 'error') return 'ошибка';
    if (level === 'warn') return 'внимание';
    if (level === 'info') return 'инфо';
    return level || '';
  };

  const backendHealth = stats?.health?.backend || {};
  const ingestHealth = stats?.health?.ingest || {};
  const updatedLabel = updatedAt ? fmtDateTimeRu(updatedAt) : '—';

  if (redirectTo) return null;

  return (
    <AdminLayout
      className="ga-system"
      title="Мониторинг системы"
      mainClassName="content"
      showSystemHealth={false}
      actions={
        <>
          <label className="toggle">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />{' '}
            Обновлять метрики
          </label>
          <button type="button" className="btn ghost" onClick={() => void refreshObserve()}>
            Обновить
          </button>
          <span className="observe-updated">Обновлено {updatedLabel}</span>
          <div className={`health-pill${healthLevel ? ` ${healthLevel}` : ''}`}>
            <span>{healthText}</span>
          </div>
        </>
      }
    >
      <div className="content-chrome">
        <section
          className={`chrome-section chrome-alerts${alerts.length ? '' : ' chrome-alerts--empty'}`}
          aria-label="Алерты мониторинга"
        >
          {alerts.length ? (
            <>
              <div className="chrome-section-head chrome-section-head--alert">
                <span>Алерты</span>
                <span className="chrome-section-meta">{alerts.length}</span>
              </div>
              <div className="alerts">
                {alerts.map((a, i) => {
                  const ackKey = `${a.code || ''}|${a.target || ''}`;
                  return (
                    <div key={`${a.code}-${i}`} className={`alert-row ${a.level || ''}`}>
                      <span className="level">{alertLevelLabel(a.level)}</span>
                      <div className="alert-body">
                        {a.code ? <span className="code">{a.code}</span> : null}
                        {a.target ? <span className="target">{a.target}</span> : null}
                        <span className="alert-msg">{a.message}</span>
                      </div>
                      {a.ackable ? (
                        <button
                          type="button"
                          className="btn sm alert-ack"
                          disabled={acking === ackKey}
                          onClick={() => void hideAlert(a.code, a.target)}
                        >
                          Скрыть
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="chrome-alerts-quiet" role="status">
              Активных алертов нет
            </p>
          )}
        </section>

        {stats ? (
          <div className="status-strip" aria-label="Ключевые метрики">
            <div className="status-metric">
              <span className="sm-label">События/с</span>
              <span className="sm-value">{fmtNumber(eps)}</span>
            </div>
            <div className="status-metric">
              <span className="sm-label">Задержка приёма</span>
              <span className={`sm-value ${toneClass(lagTone(lag))}`}>{fmtLag(ingest.lag_sec)}</span>
            </div>
            <div className="status-metric">
              <span className="sm-label">Очередь</span>
              <span className={`sm-value ${toneClass(queueTone(qDepth, qCap))}`}>
                {qCap > 0 ? `${fmtNumber(qDepth)}/${fmtNumber(qCap)}` : fmtNumber(qDepth)}
              </span>
            </div>
            <div className="status-metric">
              <span className="sm-label">Буфер</span>
              <span className={`sm-value ${toneClass(bufferTone(buffered))}`}>{fmtNumber(buffered)}</span>
            </div>
            <div className="status-metric">
              <span className="sm-label">Потери</span>
              <span
                className={`sm-value ${toneClass(dropsTone(dropsPerSec + syslogngDropsPerSec, bufferDropsPerSec))}`}
                id="statusDrops"
                title={`приём ${fmtNumber(dropsPerSec)}/с, буфер ${fmtNumber(bufferDropsPerSec)}/с, syslog ${fmtNumber(syslogngDropsPerSec)}/с`}
              >
                {fmtNumber(dropsPerSec + bufferDropsPerSec + syslogngDropsPerSec)}/с
              </span>
            </div>
            {epsMax ? (
              <div className="status-metric">
                <span className="sm-label">Загрузка профиля</span>
                <span className={`sm-value ${toneClass(capacityTone(capPct))}`}>{capPct}%</span>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="status-strip status-strip--loading" aria-busy="true" aria-label="Загрузка метрик">
            {['События/с', 'Задержка приёма', 'Очередь', 'Буфер', 'Потери'].map((label) => (
              <div className="status-metric" key={label}>
                <span className="sm-label">{label}</span>
                <span className="skeleton skeleton-line" style={{ width: 56, height: 14 }} />
              </div>
            ))}
          </div>
        )}

        <nav className="view-tabs" role="tablist" aria-label="Разделы мониторинга">
          {OBSERVE_TABS.map((id) => (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              data-tab={id}
              className={tab === id ? 'active' : ''}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              onClick={() => setTab(id)}
            >
              {TAB_LABELS[id]}
            </button>
          ))}
        </nav>
      </div>

      <div className="tab-panels">
        <div
          id="panel-overview"
          className={`tab-panel${tab === 'overview' ? ' active' : ''}`}
          role="tabpanel"
          aria-labelledby="tab-overview"
        >
          <SystemOverviewTab
            showInstallProfile={showInstallProfile}
            stats={stats}
            eps={eps}
            epsMax={epsMax}
            capPct={capPct}
            backendHealth={backendHealth}
            ingestHealth={ingestHealth}
            ingest={ingest}
            edges={edges}
            edgesBadge={edgesBadge}
            edgesHint={edgesHint}
          />
        </div>

        <div
          id="panel-pipeline"
          className={`tab-panel${tab === 'pipeline' ? ' active' : ''}`}
          role="tabpanel"
          aria-labelledby="tab-pipeline"
        >
          <SystemPipelineTab
            syslogEps={syslogEps}
            syslogStageStatus={syslogStageStatus}
            syslogng={syslogng}
            syslogngDropsPerSec={syslogngDropsPerSec}
            syslogngFifo={syslogngFifo}
            rate={rate}
            ingest={ingest}
            ingestStageStatus={ingestStageStatus}
            buffered={buffered}
            qDepth={qDepth}
            qCap={qCap}
            queuePct={queuePct}
            dropsPerSec={dropsPerSec}
            bufferDropsPerSec={bufferDropsPerSec}
            storage={storage}
            qBytes={qBytes}
            qBytesCap={qBytesCap}
            lastDropAt={lastDropAt}
            parseErr1h={parseErr1h}
            uptimeSec={uptimeSec}
            connectors={stats?.connectors || []}
            retention={retention}
            savedRetention={savedRetention}
            setRetention={setRetention}
            saveRetention={saveRetention}
            chStatus={chStatus}
            chContainer={chContainer}
            statsReady={!!stats}
          />
        </div>

        <div
          id="panel-charts"
          className={`tab-panel${tab === 'charts' ? ' active' : ''}`}
          role="tabpanel"
          aria-labelledby="tab-charts"
        >
          <SystemChartsTab
            period={period}
            onPeriodChange={setPeriod}
            chartEvents={charts.chartEvents}
            chartLag={charts.chartLag}
            chartCpu={charts.chartCpu}
            chartMem={charts.chartMem}
            chartBuffer={charts.chartBuffer}
            chartStorage={charts.chartStorage}
          />
        </div>
      </div>
    </AdminLayout>
  );
}
