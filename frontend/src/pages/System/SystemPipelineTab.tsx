import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, fmtNumber } from '@/lib/format';
import {
  fmtBytes,
  fmtDropAt,
  fmtLag,
  fmtPercent,
  fmtUptime,
  num,
  OBSERVE_KPI_HINT,
  pipelineStageTone,
} from './systemFormat';
import type { ConnectorPipelineRow } from '@/api/systemTypes';
import type { Retention } from './systemTypes';

const RETENTION_FIELDS = [
  ['traffic_logs_days', 'Логи трафика (дни)', 'retTrafficLogs'],
  ['edges_days', 'Сводки для карты (дни)', 'retEdges'],
  ['parse_errors_days', 'Ошибки разбора (дни)', 'retParseErrors'],
  ['system_metrics_days', 'Метрики системы (дни)', 'retSystemMetrics'],
] as const;

export function SystemPipelineTab({
  syslogEps,
  syslogStageStatus,
  syslogng,
  syslogngDropsPerSec,
  syslogngFifo,
  rate,
  ingest,
  ingestStageStatus,
  buffered,
  qDepth,
  qCap,
  queuePct,
  dropsPerSec,
  bufferDropsPerSec,
  storage,
  qBytes,
  qBytesCap,
  lastDropAt,
  parseErr1h,
  uptimeSec,
  connectors,
  retention,
  savedRetention,
  setRetention,
  saveRetention,
  chStatus,
  chContainer,
  statsReady,
  flowQuiet = false,
  lagScrapeOk = true,
}: {
  syslogEps: number;
  syslogStageStatus: 'ok' | 'warn' | 'bad' | '';
  syslogng: Record<string, number>;
  syslogngDropsPerSec: number;
  syslogngFifo: number;
  rate: Record<string, number>;
  ingest: Record<string, number>;
  ingestStageStatus: 'ok' | 'warn' | 'bad' | '';
  buffered: number;
  qDepth: number;
  qCap: number;
  queuePct: number;
  dropsPerSec: number;
  bufferDropsPerSec: number;
  storage: Record<string, Record<string, number>>;
  qBytes: number;
  qBytesCap: number;
  lastDropAt: string;
  parseErr1h: number;
  uptimeSec: number;
  connectors: ConnectorPipelineRow[];
  retention: Retention;
  savedRetention: Retention;
  setRetention: (r: Retention) => void;
  saveRetention: (e: FormEvent) => void | Promise<void>;
  chStatus: 'ok' | 'warn' | 'bad' | '';
  chContainer: 'up' | 'down' | 'unknown';
  statsReady: boolean;
  flowQuiet?: boolean;
  lagScrapeOk?: boolean;
}) {
  const syslogTone = pipelineStageTone(syslogStageStatus, flowQuiet);
  const ingestTone = pipelineStageTone(ingestStageStatus, flowQuiet);
  const chTone = pipelineStageTone(chStatus, flowQuiet);
  const ingestEps = num(rate.events_per_sec || rate.input_events_per_sec);
  /** CH write rate (same /с metaphor as Syslog/Приём). Prefer live sampler, else CH scrape. */
  const chWriteEps = num(rate.db_events_per_sec || ingest.events_per_sec_db);
  const syslogCap = syslogngFifo * 2;
  const syslogQueuePct = syslogCap > 0 ? num(syslogng.queued) / syslogCap : 0;
  const syslogProcessed = num(syslogng.udp_processed) + num(syslogng.tcp_processed);
  const syslogEmpty =
    syslogProcessed === 0 &&
    num(syslogng.queued) === 0 &&
    num(syslogng.dropped_total) === 0 &&
    num(syslogng.events_per_sec) === 0;
  const chRows = storage.traffic_logs?.row_count;
  const chContainerLabel =
    chContainer === 'up' ? 'контейнер работает' : chContainer === 'down' ? 'контейнер остановлен' : 'контейнер не измерен';
  const chProcessLabel =
    chStatus === 'ok' ? 'процесс отвечает' : chStatus === 'bad' ? 'процесс недоступен' : 'процесс не измерен';
  const chMetaParts = [
    statsReady && chRows != null ? `${fmtNumber(chRows)} строк` : null,
    chProcessLabel,
    chContainerLabel,
    statsReady && flowQuiet ? 'тихий' : null,
  ].filter(Boolean);

  const retentionDirty = RETENTION_FIELDS.some(
    ([key]) => Number(retention[key] ?? 0) !== Number(savedRetention[key] ?? 0),
  );
  const retentionSummary = RETENTION_FIELDS.map(
    ([key, label]) => `${label.replace(/ \(дни\)$/, '')}: ${Number(savedRetention[key] ?? 0)} дн.`,
  ).join(' · ');

  const ingestCritical = (
    [
      ['Лаг', fmtLag(ingest.lag_sec, { flowQuiet, eps: ingestEps, scrapeOk: lagScrapeOk })],
      [
        'Очередь',
        `${fmtNumber(qDepth)} / ${fmtNumber(qCap)}${qCap > 0 ? ` (${fmtPercent(queuePct)})` : ''}`,
      ],
      ['Буфер', fmtNumber(buffered)],
      ['Потери', `${fmtNumber(ingest.dropped_total)} (${fmtNumber(dropsPerSec)}/с)`],
      [
        'Запись в БД',
        num(ingest.circuit_open) >= 1
          ? 'на паузе'
          : flowQuiet || ingestEps <= 0
            ? 'ожидает поток'
            : 'активна',
      ],
    ] as const
  );

  const ingestDetails = (
    [
      [
        'Очередь, байты',
        qBytesCap > 0 ? `${fmtBytes(qBytes)} / ${fmtBytes(qBytesCap)}` : fmtBytes(qBytes),
      ],
      [
        'Потери буфера',
        `${fmtNumber(ingest.buffer_drops_total)} (${fmtNumber(bufferDropsPerSec)}/с)`,
      ],
      ['Последняя потеря', fmtDropAt(lastDropAt)],
      ['Принято', fmtNumber(ingest.received_total)],
      ['Записано', fmtNumber(ingest.inserted_total)],
      ['Пропущено', fmtNumber(ingest.skipped_total)],
      ['Ошибки разбора', fmtNumber(ingest.parse_errors_total)],
      ['Ошибки разбора (1 ч)', fmtNumber(parseErr1h)],
      ['Соединения', fmtNumber(ingest.connections)],
      ['Аптайм', fmtUptime(uptimeSec)],
      ['Очередь syslog', fmtNumber(syslogng.queued)],
      [
        'Потери syslog',
        `${fmtNumber(syslogng.dropped_total)} (${fmtNumber(syslogngDropsPerSec)}/с)`,
      ],
    ] as const
  );

  return (
    <>
      <div className="pipeline-dense">
      <section className="overview-block">
        <h3 className="card-title" title={OBSERVE_KPI_HINT.pipeline}>
          Конвейер
        </h3>
        <p className="hint pipeline-gloss">{OBSERVE_KPI_HINT.pipeline}</p>
        <div className="pipeline">
          <div className={`pipeline-stage${syslogTone ? ` ${syslogTone}` : ''}`}>
            <div className="stage-name">Syslog</div>
            <div className="stage-value">{statsReady ? `${fmtNumber(syslogEps)} /с` : 'н/д'}</div>
            <div className="stage-meta">
              {!statsReady ? (
                'загрузка…'
              ) : syslogEmpty ? (
                <>
                  Метрики пусты. Логи — в <a href="/dozzle/">Dozzle</a>, порты — в{' '}
                  <Link to="/connectors">Коннекторы</Link>.
                </>
              ) : (
                `всего UDP: ${fmtNumber(syslogng.udp_processed)} · всего TCP: ${fmtNumber(syslogng.tcp_processed)}`
              )}
              {num(syslogng.queued) > 0
                ? `, очередь: ${fmtNumber(syslogng.queued)}${
                    syslogCap > 0 ? ` (${fmtPercent(syslogQueuePct)})` : ''
                  }`
                : ''}
              {num(syslogng.dropped_total) > 0
                ? `, потери: ${fmtNumber(syslogng.dropped_total)} (${fmtNumber(syslogngDropsPerSec)}/с)`
                : ''}
              {statsReady && flowQuiet && !syslogEmpty ? (
                <span className="pipeline-quiet-hint"> · тихий</span>
              ) : null}
            </div>
          </div>
          <div className="pipeline-arrow">→</div>
          <div className={`pipeline-stage${ingestTone ? ` ${ingestTone}` : ''}`}>
            <div className="stage-name">Приём</div>
            <div className="stage-value">
              {statsReady ? `${fmtNumber(rate.events_per_sec || 0)} /с` : 'н/д'}
            </div>
            <div className="stage-meta">
              {!statsReady ? (
                'загрузка…'
              ) : (
                <>
                  соединения: {fmtNumber(ingest.connections)}, буфер: {fmtNumber(buffered)}, очередь:{' '}
                  {fmtNumber(qDepth)}/{fmtNumber(qCap)}
                  {qCap > 0 ? ` (${fmtPercent(queuePct)})` : ''}
                  {num(ingest.dropped_total) > 0
                    ? `, потери: ${fmtNumber(ingest.dropped_total)} (${fmtNumber(dropsPerSec)}/с)`
                    : ''}
                  {num(ingest.buffer_drops_total) > 0
                    ? `, потери буфера: ${fmtNumber(ingest.buffer_drops_total)} (${fmtNumber(bufferDropsPerSec)}/с)`
                    : ''}
                  {num(ingest.circuit_open) >= 1 ? ', запись на паузе' : ''}
                  {flowQuiet ? <span className="pipeline-quiet-hint"> · тихий</span> : null}
                </>
              )}
            </div>
          </div>
          <div className="pipeline-arrow">→</div>
          <div className={`pipeline-stage${chTone ? ` ${chTone}` : ''}`}>
            <div className="stage-name">ClickHouse</div>
            <div className="stage-value">{statsReady ? `${fmtNumber(chWriteEps)} /с` : 'н/д'}</div>
            <div className="stage-meta">{chMetaParts.join(' · ')}</div>
          </div>
        </div>
      </section>

      {connectors.length > 0 ? (
        <section className="overview-block">
          <h3 className="card-title">По коннекторам</h3>
          <ul className="connector-observe-list">
            {connectors.map((c) => {
              const drops = num(c.dropped_total);
              const authReject = num(c.auth_rejected_total);
              const hasLoss = drops > 0 || authReject > 0;
              const detailRows: Array<[string, string]> = [
                ['Принято', fmtNumber(c.received_total)],
                ['Отброшено', fmtNumber(c.dropped_total)],
                ['Отказ в приёме', fmtNumber(c.auth_rejected_total)],
              ];
              if (
                c.syslog_udp_processed != null ||
                c.syslog_tcp_processed != null ||
                c.syslog_queued != null ||
                c.syslog_dropped != null
              ) {
                detailRows.push(
                  ['Syslog UDP', fmtNumber(c.syslog_udp_processed)],
                  ['Syslog TCP', fmtNumber(c.syslog_tcp_processed)],
                  ['Очередь syslog', fmtNumber(c.syslog_queued)],
                  ['Потери syslog', fmtNumber(c.syslog_dropped)],
                );
              }
              return (
                <li
                  key={c.id}
                  className={`connector-observe-item${hasLoss ? ' has-loss' : ''}`}
                >
                  <div className="connector-observe-primary">
                    <code className="connector-observe-id">{c.id}</code>
                    <span className="connector-observe-eps">
                      {fmtNumber(c.received_per_sec)} /с
                    </span>
                    <span className="connector-observe-last">
                      {c.last_event_at ? fmtDate(c.last_event_at) : 'событий ещё не было'}
                    </span>
                    {hasLoss ? (
                      <span className="connector-observe-loss">
                        потери {fmtNumber(drops)} / отказ {fmtNumber(authReject)}
                      </span>
                    ) : null}
                  </div>
                  <details className="details-toggle" open={hasLoss}>
                    <summary>Подробности</summary>
                    <div className="kv-grid cols-2">
                      {detailRows.map(([k, v]) => (
                        <div className="kv-row" key={k}>
                          <span className="k">{k}</span>
                          <span className="v">{v}</span>
                        </div>
                      ))}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
          <p className="hint">
            Скорость коннектора — после разбора; ступень Syslog выше — сырой UDP/TCP. Порты — в{' '}
            <Link to="/connectors">Коннекторы</Link>.
          </p>
        </section>
      ) : null}

      <section className="row cols-2 pipeline-observe-row">
        <div className="overview-block">
          <h3 className="card-title">Приём логов</h3>
          <details className="details-toggle">
            <summary>Подробности</summary>
            <div className="kv-grid cols-2">
              {[...ingestCritical, ...ingestDetails].map(([k, v]) => (
                <div className="kv-row" key={k}>
                  <span className="k">{k}</span>
                  <span className="v">{v}</span>
                </div>
              ))}
            </div>
          </details>
        </div>
        <div className="overview-block">
          <h3 className="card-title">Хранилище</h3>
          <div className="kv-grid cols-2">
            <div className="kv-row">
              <span className="k">Логи трафика</span>
              <span className="v">
                {fmtNumber(storage.traffic_logs?.row_count)} /{' '}
                {fmtBytes(storage.traffic_logs?.bytes_on_disk)}
              </span>
            </div>
            <div className="kv-row">
              <span className="k" title={OBSERVE_KPI_HINT.activeParts}>
                Активные части
              </span>
              <span className="v">{fmtNumber(storage.clickhouse?.active_parts)}</span>
            </div>
            <div className="kv-row">
              <span className="k">Geo-диапазоны</span>
              <span className="v">
                {fmtNumber(storage.geo_ranges?.row_count)} диапазонов
              </span>
            </div>
          </div>
          <p className="field-hint">{OBSERVE_KPI_HINT.activeParts}</p>
        </div>
      </section>
      </div>

      <details
        className="card card-compact section-details"
        {...(retentionDirty ? { open: true } : {})}
      >
        <summary className="card-title">
          Срок хранения
          <span className="retention-summary-inline">{retentionSummary}</span>
        </summary>
        <form className="form-row" onSubmit={saveRetention}>
          {RETENTION_FIELDS.map(([key, label, id]) => (
            <div className="field" key={key}>
              <label htmlFor={id}>{label}</label>
              <input
                id={id}
                name={key}
                type="number"
                min={1}
                max={730}
                value={Number(retention[key] ?? 1)}
                onChange={(e) => setRetention({ ...retention, [key]: Number(e.target.value) })}
              />
              {Number(retention[key] ?? 0) !== Number(savedRetention[key] ?? 0) ? (
                <span className="field-hint">сейчас: {Number(savedRetention[key] ?? 0)} дн.</span>
              ) : null}
            </div>
          ))}
          <button type="submit" className={retentionDirty ? 'btn primary' : 'btn'} disabled={!retentionDirty}>
            Сохранить
          </button>
        </form>
        <p className="hint">
          При уменьшении срока старые данные удалятся при следующей очистке в ClickHouse.
          {retention.updated_at ? ` Обновлено: ${fmtDate(retention.updated_at)}` : ''}
        </p>
      </details>
    </>
  );
}
