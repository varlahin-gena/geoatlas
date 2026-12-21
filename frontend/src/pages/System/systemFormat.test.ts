import { describe, expect, it } from 'vitest';
import {
  buildSystemObserveSearch,
  capacityHint,
  capacityTone,
  isObservePeriod,
  isObserveTab,
  PROFILE_LOAD_STRIP_MIN_PCT,
  showProfileLoadStrip,
  systemChartsShareUrl,
  systemHistoryToCsv,
  systemObserveSearchMatches,
  containerLabel,
  serviceShortLabel,
  dropsBreakdownLabel,
  dropsTone,
  OBSERVE_KPI_HINT,
  edgesAggBadge,
  edgesAggHint,
  edgesMapSourceLabel,
  fmtBytes,
  fmtLag,
  healthPillView,
  healthStateLabel,
  containerRunState,
  ingestLagScrapeOk,
  isFlowQuiet,
  latestConnectorEventMs,
  legacySystemTabPath,
  linkErrorMessage,
  observeHealthLevel,
  observeHealthText,
  pipelineClickhouseStatus,
  pipelineIngestStatus,
  pipelineStageTone,
  pipelineSyslogStatus,
  quietFlowForMs,
  quietFlowLabel,
  queueTone,
  QUIET_FLOW_MS,
  retentionConfirmCopy,
  retentionCutLine,
  retentionDecreaseCuts,
  ruCardinal,
  scrubBackupText,
} from './systemFormat';

describe('systemFormat', () => {
  it('fmtBytes formats units', () => {
    expect(fmtBytes(512)).toMatch(/Б$/);
    expect(fmtBytes(2048)).toMatch(/КБ$/);
    expect(fmtBytes(2 * 1024 * 1024)).toMatch(/МБ$/);
    expect(fmtBytes(2 * 1024 * 1024 * 1024)).toMatch(/ГБ$/);
  });

  it('queueTone thresholds', () => {
    expect(queueTone(0, 0)).toBe('ok');
    expect(queueTone(50, 100)).toBe('ok');
    expect(queueTone(75, 100)).toBe('warn');
    expect(queueTone(90, 100)).toBe('bad');
  });

  it('dropsTone thresholds', () => {
    expect(dropsTone(0, 0)).toBe('ok');
    expect(dropsTone(1, 0)).toBe('warn');
    expect(dropsTone(50, 50)).toBe('bad');
  });

  it('drops breakdown is visible copy not title-only', () => {
    expect(dropsBreakdownLabel(1.2, 0, 0.5)).toMatch(/приём/);
    expect(dropsBreakdownLabel(1.2, 0, 0.5)).toMatch(/буфер/);
    expect(dropsBreakdownLabel(1.2, 0, 0.5)).toMatch(/syslog/);
    expect(dropsBreakdownLabel(0, 0, 0)).toBe('');
  });

  it('scrubs backup jargon including cyrillic stems', () => {
    expect(scrubBackupText('каталог бэкапа не меняется')).toMatch(/снимка/);
    expect(scrubBackupText('live tables')).toMatch(/рабочие данные/);
  });

  it('observe KPI hints stay human-readable', () => {
    expect(OBSERVE_KPI_HINT.buffer).toMatch(/памяти приёма/i);
    expect(OBSERVE_KPI_HINT.pipeline).toMatch(/Syslog/i);
    expect(OBSERVE_KPI_HINT.activeParts).toMatch(/ClickHouse/i);
  });

  it('capacityTone thresholds', () => {
    expect(capacityTone(50)).toBe('ok');
    expect(capacityTone(90)).toBe('warn');
    expect(capacityTone(125)).toBe('bad');
  });

  it('profile load strip hides idle capacity', () => {
    expect(PROFILE_LOAD_STRIP_MIN_PCT).toBe(50);
    expect(showProfileLoadStrip(0, 0)).toBe(false);
    expect(showProfileLoadStrip(1000, 0)).toBe(false);
    expect(showProfileLoadStrip(1000, 49)).toBe(false);
    expect(showProfileLoadStrip(1000, 50)).toBe(true);
    expect(showProfileLoadStrip(1000, 95)).toBe(true);
  });

  it('pipelineIngestStatus', () => {
    expect(pipelineIngestStatus({}, {}, 0)).toBe('ok');
    expect(pipelineIngestStatus({ drops_per_sec: 1 }, {}, 0)).toBe('warn');
    expect(pipelineIngestStatus({ drops_per_sec: 100 }, {}, 0)).toBe('bad');
    expect(pipelineIngestStatus({}, {}, 0.9)).toBe('bad');
    expect(pipelineIngestStatus({}, { buffered_lines: 20000 }, 0)).toBe('warn');
  });

  it('pipelineSyslogStatus', () => {
    expect(pipelineSyslogStatus({}, undefined, 0, 0)).toBe('warn');
    expect(pipelineSyslogStatus({ udp_processed: 0, tcp_processed: 0 }, 1, 0, 0)).toBe('warn');
    expect(pipelineSyslogStatus({ udp_processed: 4 }, 1, 0, 0)).toBe('ok');
    expect(pipelineSyslogStatus({}, 0, 0, 0)).toBe('bad');
    expect(pipelineSyslogStatus({ dropped_total: 1 }, 1, 0, 0)).toBe('warn');
    expect(pipelineSyslogStatus({}, 1, 0, 1)).toBe('warn');
    expect(pipelineSyslogStatus({}, 1, 0, 100)).toBe('bad');
    expect(pipelineSyslogStatus({ queued: 80 }, 1, 50, 0)).toBe('warn');
    expect(pipelineSyslogStatus({ queued: 90 }, 1, 50, 0)).toBe('bad');
  });

  it('pipelineStageTone demotes idle green when flow is quiet', () => {
    expect(pipelineStageTone('ok', true)).toBe('quiet');
    expect(pipelineStageTone('', true)).toBe('quiet');
    expect(pipelineStageTone('warn', true)).toBe('warn');
    expect(pipelineStageTone('bad', true)).toBe('bad');
    expect(pipelineStageTone('ok', false)).toBe('ok');
  });

  it('edges agg copy stays human-readable', () => {
    expect(edgesAggBadge({ state: 'ready' })).toBe('готово');
    expect(edgesAggBadge({ state: 'running', phase: 'backfill' })).toBe('в работе, заполнение');
    expect(edgesMapSourceLabel('edges_daily')).toBe('суточные сводки');
    expect(edgesMapSourceLabel('traffic_logs')).toBe('подробные логи');
    expect(edgesAggHint({ state: 'ready', message: 'up to date' })).toMatch(/суточные/i);
    expect(edgesAggHint({ state: 'running', phase: 'schema' })).toMatch(/подробных логах/i);
  });

  it('overview health and capacity copy stays human-readable', () => {
    expect(healthStateLabel('up')).toBe('работает');
    expect(healthStateLabel('down')).toBe('недоступен');
    expect(healthStateLabel('stopped')).toBe('остановлен');
    expect(healthStateLabel('unknown')).toBe('неизвестно');
    expect(containerLabel('backend')).toBe('Сервер, контейнер');
    expect(containerLabel('syslog-ng')).toBe('Syslog, контейнер');
    expect(serviceShortLabel('backend')).toBe('Сервер');
    expect(serviceShortLabel('syslog-ng')).toBe('Syslog');
    expect(containerRunState(null)).toBe('unknown');
    expect(containerRunState({ mem_bytes: 10 })).toBe('up');
    expect(containerRunState({ mem_bytes: 0 })).toBe('down');
    expect(pipelineClickhouseStatus({ up: 1 }, {})).toBe('ok');
    expect(pipelineClickhouseStatus({ up: 0 }, {})).toBe('bad');
    expect(pipelineClickhouseStatus({}, {})).toBe('');
    expect(pipelineClickhouseStatus({}, { traffic_logs: { row_count: 3 } })).toBe('ok');
    expect(linkErrorMessage(new TypeError('Failed to fetch'), 'Ошибка')).toBe('Нет связи с сервером');
    expect(healthPillView('warn', [{ target: 'tls', message: 'HTTPS включён, а сертификат на диске отсутствует' }])).toEqual({
      text: 'Сертификат HTTPS',
      title: 'HTTPS включён, а сертификат на диске отсутствует',
      href: '/tls',
    });
    expect(healthPillView('warn', [{ message: 'Диск заполнен' }, { message: 'Очередь растёт' }]).text).toBe(
      '2 предупреждения',
    );
    expect(healthPillView('warn', [{ target: 'tls', message: 'сертификат' }]).title).not.toMatch(/\[warn\]/);
    expect(ruCardinal(1, 'предупреждение', 'предупреждения', 'предупреждений')).toBe('1 предупреждение');
    expect(ruCardinal(2, 'предупреждение', 'предупреждения', 'предупреждений')).toBe('2 предупреждения');
    expect(ruCardinal(5, 'предупреждение', 'предупреждения', 'предупреждений')).toBe('5 предупреждений');
    expect(capacityHint(130)).toMatch(/выше лимита/i);
    expect(capacityHint(95)).toMatch(/близка к лимиту/i);
    expect(legacySystemTabPath('security')).toBe('/system/security');
    expect(legacySystemTabPath('audit')).toBe('/system/security');
    expect(legacySystemTabPath('backup')).toBe('/system/backup');
    expect(legacySystemTabPath('overview')).toBeNull();
    expect(isObserveTab('pipeline')).toBe(true);
    expect(isObserveTab('backup')).toBe(false);
    expect(isObservePeriod('7d')).toBe(true);
    expect(isObservePeriod('2h')).toBe(false);
    expect(buildSystemObserveSearch('overview', '1h')).toBe('?tab=overview');
    expect(buildSystemObserveSearch('overview', '7d')).toBe('?tab=overview');
    expect(buildSystemObserveSearch('pipeline', '7d')).toBe('?tab=pipeline');
    expect(buildSystemObserveSearch('charts', '7d')).toBe('?tab=charts&period=7d');
    expect(systemObserveSearchMatches('', 'overview', '1h')).toBe(true);
    expect(systemObserveSearchMatches('tab=overview&period=7d', 'overview', '7d')).toBe(false);
    expect(systemObserveSearchMatches('tab=pipeline', 'pipeline', '1h')).toBe(true);
    expect(systemObserveSearchMatches('tab=charts&period=7d', 'charts', '7d')).toBe(true);
    expect(systemObserveSearchMatches('', 'pipeline', '1h')).toBe(false);
    expect(systemChartsShareUrl('7d', { origin: 'https://ex', pathname: '/system' })).toBe(
      'https://ex/system?tab=charts&period=7d',
    );
    expect(systemHistoryToCsv(undefined)).toBe('t\n');
    expect(
      systemHistoryToCsv({
        'pipeline.rate.events_per_sec': [
          { t: '2026-12-15T10:00:00Z', v: 1 },
          { t: '2026-12-15T10:01:00Z', v: 2 },
        ],
        'pipeline.ingest.lag_sec': [{ t: '2026-12-15T10:00:00Z', v: 0.5 }],
      }),
    ).toBe(
      't,pipeline.ingest.lag_sec,pipeline.rate.events_per_sec\n' +
        '2026-12-15T10:00:00Z,0.5,1\n' +
        '2026-12-15T10:01:00Z,,2\n',
    );
  });

  it('quiet flow uses 5 min threshold and does not cry wolf', () => {
    const now = Date.parse('2026-12-14T16:40:00Z');
    expect(QUIET_FLOW_MS).toBe(5 * 60 * 1000);
    expect(latestConnectorEventMs([{ last_event_at: '2026-12-14T16:30:00Z' }])).toBe(
      Date.parse('2026-12-14T16:30:00Z'),
    );
    expect(
      isFlowQuiet({
        eps: 12,
        connectors: [{ last_event_at: '2026-12-14T16:00:00Z' }],
        nowMs: now,
      }),
    ).toBe(false);
    expect(
      isFlowQuiet({
        eps: 0,
        connectors: [{ last_event_at: '2026-12-14T16:36:00Z' }],
        nowMs: now,
      }),
    ).toBe(false);
    expect(
      isFlowQuiet({
        eps: 0,
        connectors: [{ last_event_at: '2026-12-14T16:34:00Z' }],
        nowMs: now,
      }),
    ).toBe(true);
    expect(isFlowQuiet({ eps: 0, connectors: [], uptimeSec: 120, nowMs: now })).toBe(false);
    expect(isFlowQuiet({ eps: 0, connectors: [], uptimeSec: 400, nowMs: now })).toBe(true);
    expect(quietFlowForMs({ connectors: [{ last_event_at: '2026-12-14T16:30:00Z' }], nowMs: now })).toBe(
      10 * 60 * 1000,
    );
    expect(quietFlowLabel(30_000)).toBe('Поток тихий');
    expect(quietFlowLabel(12 * 60_000)).toBe('Поток тихий · нет событий 12 мин');
    expect(quietFlowLabel(3 * 3600_000)).toBe('Поток тихий · нет событий 3 ч');
    expect(fmtLag(null)).toBe('не применим');
    expect(fmtLag(null, { flowQuiet: true })).toBe('не применим');
    expect(fmtLag(null, { eps: 0 })).toBe('не применим');
    expect(fmtLag(null, { eps: 12 })).toBe('<1 с');
    expect(fmtLag(null, { eps: 12, scrapeOk: false })).toBe('не снимается');
    expect(fmtLag(1.7, { flowQuiet: true })).toBe('не применим');
    expect(ingestLagScrapeOk({ state_text: 'running' })).toBe(true);
    expect(ingestLagScrapeOk({ state_text: 'error' })).toBe(false);
    expect(ingestLagScrapeOk({ last_error: 'timeout' })).toBe(false);
    expect(observeHealthLevel({ statsReady: false, alerts: [], flowQuiet: true })).toBe('');
    expect(observeHealthLevel({ statsReady: true, alerts: [{ level: 'error' }], flowQuiet: true })).toBe(
      'bad',
    );
    expect(observeHealthLevel({ statsReady: true, alerts: [{ level: 'warn' }], flowQuiet: true })).toBe(
      'quiet',
    );
    expect(observeHealthLevel({ statsReady: true, alerts: [{ level: 'warn' }], flowQuiet: false })).toBe(
      'warn',
    );
    expect(observeHealthLevel({ statsReady: true, alerts: [], flowQuiet: true })).toBe('quiet');
    expect(observeHealthLevel({ statsReady: true, alerts: [], flowQuiet: false })).toBe('ok');
    expect(observeHealthText('quiet', { quietForMs: 12 * 60_000 })).toMatch(/Поток тихий/);
    expect(observeHealthText('ok')).toBe('Система в норме');
    expect(healthPillView('ok', []).text).toBe(observeHealthText('ok'));
    expect(observeHealthText('bad', { alertCount: 2 })).toBe('2 проблемы');
  });

  it('retention decrease cuts drive confirm copy', () => {
    const cuts = retentionDecreaseCuts(
      { traffic_logs_days: 30, edges_days: 14, parse_errors_days: 30, system_metrics_days: 90 },
      { traffic_logs_days: 90, edges_days: 14, parse_errors_days: 30, system_metrics_days: 90 },
    );
    expect(cuts).toEqual([
      { key: 'traffic_logs_days', label: 'логи трафика', from: 90, to: 30 },
    ]);
    expect(retentionDecreaseCuts(
      { traffic_logs_days: 120, edges_days: 30, parse_errors_days: 30, system_metrics_days: 90 },
      { traffic_logs_days: 90, edges_days: 14, parse_errors_days: 30, system_metrics_days: 90 },
    )).toEqual([]);
    expect(retentionCutLine(cuts[0]!)).toBe('логи трафика: 90 → 30 дн.');
    const copy = retentionConfirmCopy(cuts);
    expect(copy.title).toMatch(/срок хранения/i);
    expect(copy.confirmLabel).toBe('Удалить старые и сохранить');
    expect(copy.lead).toMatch(/нельзя отменить/i);
    expect(copy.lines).toEqual(['логи трафика: 90 → 30 дн.']);
  });
});
