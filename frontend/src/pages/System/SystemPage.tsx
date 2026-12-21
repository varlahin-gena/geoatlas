import { FormEvent, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAdminRailNarrow, useSidebarCollapsed } from '@/components/useSidebarCollapsed';
import { ackSystemAlert, putRetention, unackSystemAlert } from '@/api/system';
import { AdminLayout } from '@/components/AdminLayout';
import { useToast } from '@/components/Toast';
import { useDialogDismiss } from '@/components/useDialogDismiss';
import { fmtNumber } from '@/lib/format';
import 'uplot/dist/uPlot.min.css';
import '@/styles/system.css';
import { rovingGroupKeyNav } from './rovingGroup';
import {
  bufferTone,
  capacityTone,
  containerRunState,
  dropsBreakdownLabel,
  dropsTone,
  edgesAggBadge,
  edgesAggHint,
  fmtDateTimeRu,
  fmtLag,
  ingestLagScrapeOk,
  isCertHealthAlert,
  buildSystemObserveSearch,
  downloadTextFile,
  isFlowQuiet,
  isObservePeriod,
  isObserveTab,
  lagTone,
  legacySystemTabPath,
  linkErrorMessage,
  num,
  OBSERVE_KPI_HINT,
  observeHealthLevel,
  observeHealthText,
  pipelineClickhouseStatus,
  pipelineIngestStatus,
  pipelineSyslogStatus,
  queueTone,
  quietFlowForMs,
  retentionConfirmCopy,
  retentionDecreaseCuts,
  showProfileLoadStrip,
  systemChartsShareUrl,
  systemHistoryToCsv,
  systemObserveSearchMatches,
  toneClass,
  type RetentionCut,
} from './systemFormat';
import { copyText } from '@/lib/clipboard';
import { type Tab } from './systemTypes';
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

function readSavedTab(): Tab {
  try {
    const saved = localStorage.getItem('nm.system.tab');
    if (isObserveTab(saved)) return saved;
  } catch {
    /* ignore */
  }
  return 'overview';
}

function savedSystemTab(): string | null {
  try {
    return localStorage.getItem('nm.system.tab');
  } catch {
    return null;
  }
}

export default function SystemPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryTab = searchParams.get('tab');
  const queryPeriod = searchParams.get('period');
  const queryRedirect = legacySystemTabPath(queryTab);
  const [savedRedirect] = useState(() => legacySystemTabPath(savedSystemTab()));
  const redirectTo = queryRedirect ?? savedRedirect;
  const { toast, dismissAll } = useToast();
  const { collapsed: sidebarCollapsed } = useSidebarCollapsed();
  const railNarrow = useAdminRailNarrow();
  const showOpsLinks = sidebarCollapsed || railNarrow;
  const [acking, setAcking] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(() => (isObserveTab(queryTab) ? queryTab : readSavedTab()));
  const [period, setPeriod] = useState(() => (isObservePeriod(queryPeriod) ? queryPeriod : '1h'));
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [themeTick, setThemeTick] = useState(0);
  const [retentionCuts, setRetentionCuts] = useState<RetentionCut[] | null>(null);
  const [retentionBusy, setRetentionBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const {
    stats,
    retention,
    savedRetention,
    setRetention,
    commitRetention,
    updatedAt,
    statsError,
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
    if (isObservePeriod(queryPeriod)) setPeriod(queryPeriod);
  }, [queryPeriod]);

  useEffect(() => {
    if (redirectTo) return;
    try {
      localStorage.setItem('nm.system.tab', tab);
    } catch {
      /* ignore */
    }
  }, [redirectTo, tab]);

  const searchKey = searchParams.toString();
  useEffect(() => {
    if (redirectTo) return;
    const search = buildSystemObserveSearch(tab, period);
    if (systemObserveSearchMatches(searchKey, tab, period)) return;
    navigate({ pathname: '/system', search }, { replace: true });
  }, [redirectTo, tab, period, navigate, searchKey]);

  useEffect(() => {
    const onTheme = () => setThemeTick((n) => n + 1);
    document.addEventListener('ga-theme-change', onTheme);
    return () => document.removeEventListener('ga-theme-change', onTheme);
  }, []);

  useEffect(() => {
    document.querySelector('#adminApp.ga-system main.content')?.scrollTo(0, 0);
  }, [tab]);

  const tabInitRef = useRef(true);
  useEffect(() => {
    if (tabInitRef.current) {
      tabInitRef.current = false;
      return;
    }
    dismissAll();
  }, [tab, dismissAll]);

  async function hideAlert(code?: string, target?: string) {
    if (!code) return;
    const key = `${code}|${target || ''}`;
    setAcking(key);
    try {
      await ackSystemAlert(code, target);
      await loadStats();
      toast('Алерт скрыт', 'success', {
        action: {
          label: 'Вернуть',
          onClick: () => {
            void (async () => {
              try {
                await unackSystemAlert(code, target);
                await loadStats();
                toast('Алерт снова показан', 'info');
              } catch (err) {
                toast(linkErrorMessage(err, 'Не удалось вернуть алерт'), 'error');
              }
            })();
          },
        },
      });
    } catch (err) {
      toast(linkErrorMessage(err, 'Не удалось скрыть алерт'), 'error');
    } finally {
      setAcking(null);
    }
  }

  async function commitRetentionSave() {
    setRetentionBusy(true);
    try {
      const data = await putRetention({
        traffic_logs_days: retention.traffic_logs_days,
        edges_days: retention.edges_days,
        parse_errors_days: retention.parse_errors_days,
        system_metrics_days: retention.system_metrics_days,
      });
      if (data.retention) commitRetention(data.retention);
      setRetentionCuts(null);
      toast('Срок хранения сохранён', 'success');
    } catch (err) {
      toast(linkErrorMessage(err, 'Не удалось сохранить срок хранения'), 'error');
    } finally {
      setRetentionBusy(false);
    }
  }

  async function saveRetention(e: FormEvent) {
    e.preventDefault();
    if (retentionBusy) return;
    const cuts = retentionDecreaseCuts(retention, savedRetention);
    if (cuts.length) {
      setRetentionCuts(cuts);
      return;
    }
    await commitRetentionSave();
  }

  async function refreshObserve() {
    setRefreshing(true);
    try {
      await loadStats();
      if (tab === 'charts') await charts.reload();
    } finally {
      setRefreshing(false);
    }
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
  const dropsParts = dropsBreakdownLabel(dropsPerSec, bufferDropsPerSec, syslogngDropsPerSec);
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

  const connectors = stats?.connectors ?? [];
  const flowQuiet =
    !!stats &&
    isFlowQuiet({
      eps,
      connectors,
      uptimeSec,
    });
  const quietForMs = flowQuiet ? quietFlowForMs({ connectors, uptimeSec }) : 0;
  const healthLevel = observeHealthLevel({
    statsReady: !!stats,
    alerts,
    flowQuiet,
  });
  const healthText = observeHealthText(healthLevel, {
    alertCount: alerts.length,
    quietForMs,
  });

  const alertLevelLabel = (level?: string) => {
    if (level === 'error') return 'ошибка';
    if (level === 'warn') return 'внимание';
    if (level === 'info') return 'инфо';
    return level || '';
  };

  const backendHealth = stats?.health?.backend || {};
  const ingestHealth = stats?.health?.ingest || {};
  const lagScrapeOk = ingestLagScrapeOk(stats?.health?.ingest);
  const lagLabel = fmtLag(ingest.lag_sec, { flowQuiet, eps, scrapeOk: lagScrapeOk });
  const lagToneKind =
    flowQuiet || eps <= 0 ? '' : !lagScrapeOk ? 'warn' : lagTone(lag);
  const updatedLabel = updatedAt ? fmtDateTimeRu(updatedAt) : '—';
  /** Polite live copy: health + pause/manual freshness — not every 5s poll tick. */
  const observeLiveMsg = autoRefresh
    ? healthText
    : `${healthText}. Автообновление на паузе. Последнее обновление: ${updatedLabel}`;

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
          <button
            type="button"
            className="btn ghost"
            aria-busy={refreshing}
            disabled={refreshing}
            onClick={() => void refreshObserve()}
          >
            {refreshing ? 'Обновление…' : 'Обновить'}
          </button>
          <span className={`observe-updated${autoRefresh ? '' : ' is-paused'}`}>
            Обновлено {updatedLabel}
            {!autoRefresh ? <span className="observe-paused"> · на паузе</span> : null}
          </span>
          <div className={`health-pill${healthLevel ? ` ${healthLevel}` : ''}`}>
            <span>{healthText}</span>
          </div>
          <span className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
            {observeLiveMsg}
          </span>
        </>
      }
    >
      <div className="content-chrome">
        {statsError ? (
          <div className="observe-error" role="alert">
            <p className="observe-error-msg">
              {stats ? `${statsError} Показаны последние успешные метрики.` : statsError}
            </p>
            <button type="button" className="btn sm" onClick={() => void loadStats()}>
              Повторить
            </button>
          </div>
        ) : null}
        {flowQuiet ? (
          <p className="observe-quiet-hint" role="status">
            Поток тихий — проверьте <Link to="/connectors">Коннекторы</Link> или логи в{' '}
            <a href="/dozzle/">Dozzle</a>.
          </p>
        ) : null}
        {alerts.length ? (
          <section className="chrome-section chrome-alerts" aria-label="Алерты мониторинга">
            <div className="chrome-section-head chrome-section-head--alert">
              <span>Алерты</span>
              <span className="chrome-section-meta">{alerts.length}</span>
            </div>
            <div className="alerts">
              {alerts.map((a, i) => {
                const ackKey = `${a.code || ''}|${a.target || ''}`;
                const codeTitle = [a.code, a.target].filter(Boolean).join(' · ');
                const msg = (a.message || '').trim() || 'Есть предупреждение';
                const cert = isCertHealthAlert(a);
                return (
                  <div key={`${a.code}-${i}`} className={`alert-row ${a.level || ''}`}>
                    <span className="level">{alertLevelLabel(a.level)}</span>
                    <div className="alert-body" title={codeTitle || undefined}>
                      {cert ? (
                        <Link className="alert-msg" to="/tls">
                          {msg}
                        </Link>
                      ) : (
                        <span className="alert-msg">{msg}</span>
                      )}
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
          </section>
        ) : (
          <p className="visually-hidden" role="status">
            Активных алертов нет
          </p>
        )}

        {stats ? (
          <div
            className={`status-strip${autoRefresh ? '' : ' status-strip--paused'}`}
            aria-label={autoRefresh ? 'Ключевые метрики' : 'Ключевые метрики (автообновление выкл)'}
          >
            <div className="status-metric">
              <span className="sm-label" title={OBSERVE_KPI_HINT.eps}>
                События/с
              </span>
              <span className="sm-value">{fmtNumber(eps)}</span>
            </div>
            <div className="status-metric">
              <span className="sm-label" title={OBSERVE_KPI_HINT.lag}>
                Задержка приёма
              </span>
              <span className={`sm-value ${toneClass(lagToneKind)}`}>{lagLabel}</span>
            </div>
            <div className="status-metric">
              <span className="sm-label" title={OBSERVE_KPI_HINT.queue}>
                Очередь
              </span>
              <span className={`sm-value ${toneClass(queueTone(qDepth, qCap))}`}>
                {qCap > 0 ? `${fmtNumber(qDepth)}/${fmtNumber(qCap)}` : fmtNumber(qDepth)}
              </span>
            </div>
            <div className="status-metric">
              <span className="sm-label" title={OBSERVE_KPI_HINT.buffer}>
                Буфер
              </span>
              <span className={`sm-value ${toneClass(bufferTone(buffered))}`}>{fmtNumber(buffered)}</span>
            </div>
            <div className="status-metric status-metric--drops">
              <span className="sm-label" id="statusDropsLabel" title={OBSERVE_KPI_HINT.drops}>
                Потери
              </span>
              <span
                className={`sm-value ${toneClass(dropsTone(dropsPerSec + syslogngDropsPerSec, bufferDropsPerSec))}`}
                id="statusDrops"
                aria-labelledby="statusDropsLabel"
                aria-describedby={dropsParts ? 'statusDropsParts' : undefined}
              >
                {fmtNumber(dropsPerSec + bufferDropsPerSec + syslogngDropsPerSec)}/с
              </span>
              {dropsParts ? (
                <span className="sm-sub" id="statusDropsParts">
                  {dropsParts}
                </span>
              ) : null}
            </div>
            {showProfileLoadStrip(epsMax, capPct) ? (
              <div className="status-metric">
                <span className="sm-label" title={OBSERVE_KPI_HINT.profile}>
                  Загрузка профиля
                </span>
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
        {stats ? (
          <p className="hint status-strip-hint">
            Скорость приёма, отставание от реального времени, очередь, буфер и потери.
          </p>
        ) : null}

        <nav
          className="view-tabs"
          role="tablist"
          aria-label="Разделы мониторинга"
          onKeyDown={(e: KeyboardEvent<HTMLElement>) =>
            rovingGroupKeyNav(e, {
              values: OBSERVE_TABS,
              active: tab,
              onSelect: setTab,
            })
          }
        >
          {OBSERVE_TABS.map((id) => (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              data-tab={id}
              data-roving-value={id}
              className={tab === id ? 'active' : ''}
              aria-selected={tab === id}
              aria-controls={`panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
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
            flowQuiet={flowQuiet}
            lagScrapeOk={lagScrapeOk}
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
            connectors={connectors}
            retention={retention}
            savedRetention={savedRetention}
            setRetention={setRetention}
            saveRetention={saveRetention}
            chStatus={chStatus}
            chContainer={chContainer}
            statsReady={!!stats}
            flowQuiet={flowQuiet}
            lagScrapeOk={lagScrapeOk}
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
            chartsError={charts.chartsError}
            chartsStale={charts.chartsStale}
            onRetryCharts={() => void charts.reload()}
            onCopyLink={() => {
              void (async () => {
                const ok = await copyText(systemChartsShareUrl(period));
                toast(ok ? 'Ссылка на графики скопирована' : 'Не удалось скопировать ссылку', ok ? 'success' : 'error');
              })();
            }}
            onExportCsv={() => {
              const csv = systemHistoryToCsv(charts.history?.series);
              if (!csv || csv === 't\n') {
                toast('Нет данных для выгрузки', 'warn');
                return;
              }
              downloadTextFile(`geoatlas-system-charts-${period}.csv`, csv);
              toast('CSV скачан', 'success');
            }}
            canExportCsv={!!charts.history?.series && Object.keys(charts.history.series).length > 0}
          />
        </div>
      </div>

      {showOpsLinks ? (
        <nav className="observe-ops-links" aria-label="Смежные разделы">
          <Link to="/system/backup">Резервные копии</Link>
          <Link to="/system/security">Безопасность</Link>
        </nav>
      ) : null}

      <RetentionConfirmDialog
        cuts={retentionCuts}
        busy={retentionBusy}
        onCancel={() => {
          if (!retentionBusy) setRetentionCuts(null);
        }}
        onConfirm={() => void commitRetentionSave()}
      />
    </AdminLayout>
  );
}

function RetentionConfirmDialog({
  cuts,
  busy,
  onCancel,
  onConfirm,
}: {
  cuts: RetentionCut[] | null;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const open = !!cuts?.length;
  const copy = cuts?.length ? retentionConfirmCopy(cuts) : null;
  const ref = useDialogDismiss<HTMLFormElement>(open, busy, onCancel);
  if (!open || !copy) return null;
  return (
    <div
      className="modal-backdrop show"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <form
        ref={ref}
        className="modal retention-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="retention-confirm-title"
        aria-describedby="retention-confirm-body"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onConfirm();
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="retention-confirm-title">{copy.title}</h3>
        <div id="retention-confirm-body">
          <p className="hint">{copy.lead}</p>
          <ul className="retention-cut-list">
            {copy.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" data-autofocus="" disabled={busy} onClick={onCancel}>
            Отмена
          </button>
          <button type="submit" className="btn danger" disabled={busy}>
            {busy ? 'Секунду…' : copy.confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
