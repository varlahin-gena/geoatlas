import { fmtBytes as fmtBytesShared, fmtNumber, ruCardinal } from '@/lib/format';
import type { EdgesAgg } from './systemTypes';

export { ruCardinal };

export function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** @deprecated Prefer `@/lib/format`: kept for system pages. */
export function fmtBytes(bytes: unknown): string {
  return fmtBytesShared(bytes);
}

/** Axis ticks share one unit (from max split) so labels stay ordered and readable. */
export function fmtBytesAxisTicks(splits: number[]): string[] {
  const finite = splits.filter((v) => v != null && Number.isFinite(v));
  const maxAbs = finite.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  let div = 1;
  let suffix = 'Б';
  let digits = 0;
  if (maxAbs >= 1024 * 1024 * 1024) {
    div = 1024 * 1024 * 1024;
    suffix = 'ГБ';
    digits = 2;
  } else if (maxAbs >= 1024 * 1024) {
    div = 1024 * 1024;
    suffix = 'МБ';
    digits = 1;
  } else if (maxAbs >= 1024) {
    div = 1024;
    suffix = 'КБ';
    digits = 1;
  }
  return splits.map((v) => {
    if (v == null || !Number.isFinite(v)) return '';
    if (div === 1) return `${fmtNumber(v)} ${suffix}`;
    return `${(v / div).toFixed(digits)} ${suffix}`;
  });
}

/** No ingest for this long → observe chrome shows quiet, not «в норме». Same window as connector live health. */
export const QUIET_FLOW_MS = 5 * 60 * 1000;

export type ObserveHealthLevel = 'bad' | 'warn' | 'quiet' | 'ok' | '';

/**
 * Lag copy:
 * - quiet / EPS≈0 → «не применим» (backend omits lag when there is no rate)
 * - positive EPS, missing lag → «&lt;1 с» (backlog cleared; API skips zero lag)
 * - scrape broken → «не снимается»
 */
export function fmtLag(
  sec: unknown,
  opts?: { flowQuiet?: boolean; eps?: number; scrapeOk?: boolean },
): string {
  if (opts?.flowQuiet) return 'не применим';
  if (opts?.eps != null && opts.eps <= 0) return 'не применим';
  if (sec == null || sec === '') {
    if (opts?.scrapeOk === false) return 'не снимается';
    if (opts?.eps != null && opts.eps > 0) return '<1 с';
    return 'не применим';
  }
  const s = num(sec);
  if (s < 1) return '<1 с';
  if (s < 60) return `${Math.round(s)} с`;
  if (s < 3600) return `${Math.round(s / 60)} мин`;
  return `${(s / 3600).toFixed(1)} ч`;
}

/** False when ingest health reports error / unreachable scrape. */
export function ingestLagScrapeOk(health?: Record<string, unknown> | null): boolean {
  if (!health) return true;
  const stateText = String(health.state_text ?? health.state ?? '').toLowerCase();
  if (stateText === 'error' || stateText === '-1') return false;
  const stateNum = Number(health.state);
  if (Number.isFinite(stateNum) && stateNum < 0) return false;
  if (health.last_error != null && String(health.last_error).trim() !== '') return false;
  return true;
}

/** Newest connector last_event_at as epoch ms, or null if none parse. */
export function latestConnectorEventMs(
  connectors: Array<{ last_event_at?: string }> | null | undefined,
): number | null {
  if (!connectors?.length) return null;
  let latest: number | null = null;
  for (const c of connectors) {
    const raw = c.last_event_at;
    if (raw == null || raw === '') continue;
    const t = new Date(raw).getTime();
    if (!Number.isFinite(t)) continue;
    if (latest == null || t > latest) latest = t;
  }
  return latest;
}

/**
 * True when ingest rate is ~0 and nothing arrived for QUIET_FLOW_MS
 * (or uptime passed the window with no last_event ever).
 */
export function isFlowQuiet(input: {
  eps: number;
  connectors?: Array<{ last_event_at?: string }> | null;
  uptimeSec?: number;
  nowMs?: number;
}): boolean {
  if (input.eps > 0) return false;
  const now = input.nowMs ?? Date.now();
  const latest = latestConnectorEventMs(input.connectors);
  if (latest != null) return now - latest >= QUIET_FLOW_MS;
  const uptimeMs = Math.max(0, num(input.uptimeSec) * 1000);
  return uptimeMs >= QUIET_FLOW_MS;
}

/** How long the quiet posture has held (for pill copy). */
export function quietFlowForMs(input: {
  connectors?: Array<{ last_event_at?: string }> | null;
  uptimeSec?: number;
  nowMs?: number;
}): number {
  const now = input.nowMs ?? Date.now();
  const latest = latestConnectorEventMs(input.connectors);
  if (latest != null) return Math.max(0, now - latest);
  return Math.max(0, num(input.uptimeSec) * 1000);
}

export function observeHealthLevel(input: {
  statsReady: boolean;
  alerts: Array<{ level?: string }>;
  flowQuiet: boolean;
}): ObserveHealthLevel {
  if (!input.statsReady) return '';
  // Ingest outage outranks appliance warns (TLS lives in the alert row).
  if (input.alerts.some((a) => a.level === 'error')) return 'bad';
  if (input.flowQuiet) return 'quiet';
  if (input.alerts.some((a) => a.level === 'warn')) return 'warn';
  return 'ok';
}

export type PipelineStageStatus = 'ok' | 'warn' | 'bad' | 'quiet' | '';

/** Quiet flow: keep warn/bad, demote idle green to a muted rail. */
export function pipelineStageTone(
  status: Exclude<PipelineStageStatus, 'quiet'>,
  flowQuiet: boolean,
): PipelineStageStatus {
  if (flowQuiet && (status === 'ok' || status === '')) return 'quiet';
  return status;
}

export type HealthPillAlert = {
  level?: string;
  code?: string;
  target?: string;
  message?: string;
};

export function isCertHealthAlert(alert: HealthPillAlert): boolean {
  const blob = `${alert.code || ''} ${alert.target || ''} ${alert.message || ''}`.toLowerCase();
  return blob.includes('tls') || blob.includes('certificate') || blob.includes('сертификат');
}

/** Pill copy: one TLS warning names the certificate; title is the message, not `[warn] tls:`. */
export function healthPillView(
  level: string,
  alerts: HealthPillAlert[],
): { text: string; title: string; href: string } {
  const messages = alerts.map((a) => (a.message || '').trim()).filter(Boolean);
  const fallback =
    level === 'error' ? 'Есть проблемы' : level === 'warn' ? 'Есть предупреждения' : 'Состояние системы';
  const title = messages.join('\n') || fallback;
  if (alerts.length === 1 && isCertHealthAlert(alerts[0])) {
    return { text: 'Сертификат HTTPS', title, href: '/tls' };
  }
  const n = alerts.length;
  if (level === 'error') {
    return { text: ruCardinal(n, 'проблема', 'проблемы', 'проблем'), title, href: '/system' };
  }
  if (level === 'warn') {
    return {
      text: ruCardinal(n, 'предупреждение', 'предупреждения', 'предупреждений'),
      title,
      href: '/system',
    };
  }
  return { text: observeHealthText('ok'), title, href: '/system' };
}

export function observeHealthText(
  level: ObserveHealthLevel,
  opts?: { alertCount?: number; quietForMs?: number },
): string {
  if (level === '') return 'загрузка…';
  const n = opts?.alertCount ?? 0;
  if (level === 'bad') return ruCardinal(n, 'проблема', 'проблемы', 'проблем');
  if (level === 'warn') return ruCardinal(n, 'предупреждение', 'предупреждения', 'предупреждений');
  if (level === 'quiet') return quietFlowLabel(opts?.quietForMs ?? 0);
  return 'Система в норме';
}

export function quietFlowLabel(quietForMs: number): string {
  const mins = Math.floor(quietForMs / 60_000);
  if (mins < 1) return 'Поток тихий';
  if (mins < 60) return `Поток тихий · нет событий ${mins} мин`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `Поток тихий · нет событий ${hours} ч`;
  const days = Math.floor(hours / 24);
  return `Поток тихий · нет событий ${days} д`;
}

const HEALTH_STATE_LABEL: Record<string, string> = {
  up: 'работает',
  down: 'недоступен',
  unknown: 'неизвестно',
  running: 'работает',
  idle: 'простой',
  stopped: 'остановлен',
  ok: 'в норме',
  warn: 'внимание',
  error: 'ошибка',
  degraded: 'ограничен',
};

/** Short service name (overview pairs / charts without role suffix). */
const SERVICE_SHORT_LABEL: Record<string, string> = {
  backend: 'Сервер',
  clickhouse: 'ClickHouse',
  'syslog-ng': 'Syslog',
  frontend: 'Интерфейс',
};

/** Container cgroup in legends where process context is absent. */
const CONTAINER_LABEL: Record<string, string> = {
  backend: 'Сервер, контейнер',
  clickhouse: 'ClickHouse, контейнер',
  'syslog-ng': 'Syslog, контейнер',
  frontend: 'Интерфейс, контейнер',
};

/** Health badge: up/down/running → Russian, unknown tokens pass through. */
export function healthStateLabel(raw?: string | null): string {
  if (raw == null || raw === '') return 'неизвестно';
  const key = String(raw).trim().toLowerCase();
  return HEALTH_STATE_LABEL[key] || String(raw);
}

export function serviceShortLabel(name: string): string {
  return SERVICE_SHORT_LABEL[name] || name;
}

export function containerLabel(name: string): string {
  return CONTAINER_LABEL[name] || name;
}

export function capacityHint(capPct: number): string {
  if (capPct > 125) {
    return 'Нагрузка выше лимита профиля: увеличьте профиль или снизьте входящий поток.';
  }
  return 'Нагрузка близка к лимиту профиля.';
}

export function fmtUptime(sec: unknown): string {
  const s = num(sec);
  if (s < 60) return `${Math.round(s)} с`;
  if (s < 3600) return `${Math.round(s / 60)} мин`;
  return `${(s / 3600).toFixed(1)} ч`;
}

/** Numbers stay default text until warn/bad. */
export function toneClass(kind: 'ok' | 'warn' | 'bad' | ''): string {
  return kind === 'warn' || kind === 'bad' ? kind : '';
}

export function linkErrorMessage(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : '';
  const name = err instanceof Error ? err.name : '';
  if (name === 'TypeError' || /failed to fetch|networkerror|load failed|network request failed/i.test(raw)) {
    return 'Нет связи с сервером';
  }
  return raw || fallback;
}

export function scrubBackupText(text: string): string {
  return text
    .replace(/ga_bak_\w*/gi, 'служебные таблицы')
    .replace(/\s*\*/g, '')
    .replace(/\blive\b/gi, 'рабочие данные')
    .replace(/бэкапов/gi, 'снимков')
    .replace(/бэкапы/gi, 'снимки')
    .replace(/бэкапа/gi, 'снимка')
    .replace(/бэкапу/gi, 'снимку')
    .replace(/бэкапом/gi, 'снимком')
    .replace(/бэкапе/gi, 'снимке')
    .replace(/бэкап/gi, 'снимок');
}

/** uPlot x ticks: ru-RU 24h, never en-US 12h. */
export function formatChartAxisTimes(splits: number[]): string[] {
  if (!splits.length) return [];
  const first = splits[0] ?? 0;
  const last = splits[splits.length - 1] ?? first;
  const short = last - first < 36 * 3600;
  return splits.map((ts) => {
    if (ts == null || Number.isNaN(ts)) return '';
    const d = new Date(ts * 1000);
    if (Number.isNaN(d.getTime())) return '';
    if (short) {
      return d.toLocaleTimeString('ru-RU', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleString('ru-RU', {
      hourCycle: 'h23',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  });
}

export function fmtDateTimeRu(value: unknown): string {
  if (value == null || value === '') return 'н/д';
  const d = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('ru-RU', { hourCycle: 'h23' });
}

export function queueTone(depth: number, capacity: number): 'ok' | 'warn' | 'bad' {
  if (!capacity) return 'ok';
  const r = depth / capacity;
  if (r >= 0.9) return 'bad';
  if (r >= 0.75) return 'warn';
  return 'ok';
}

export function fmtPercent(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

export function pipelineIngestStatus(
  rate: Record<string, number>,
  ingest: Record<string, number>,
  queuePct: number,
): 'ok' | 'warn' | 'bad' {
  const drops = num(rate.drops_per_sec);
  const bufDrops = num(rate.buffer_drops_per_sec);
  const dropped = num(ingest.dropped_total);
  const bufDropped = num(ingest.buffer_drops_total);
  const buffered = num(ingest.buffered_lines);
  if (drops >= 100 || bufDrops >= 100) return 'bad';
  if (queuePct >= 0.9) return 'bad';
  if (queuePct >= 0.75) return 'warn';
  if (drops > 0 || bufDrops > 0 || dropped > 0 || bufDropped > 0) return 'warn';
  if (buffered > 100000) return 'bad';
  if (buffered > 10000) return 'warn';
  if (num(ingest.circuit_open) >= 1) return 'warn';
  return 'ok';
}

function syslogCountersEmpty(syslogng: Record<string, number>): boolean {
  const processed =
    num(syslogng.udp_processed) + num(syslogng.tcp_processed) + num(syslogng.processed_total);
  return (
    processed === 0 &&
    num(syslogng.queued) === 0 &&
    num(syslogng.dropped_total) === 0 &&
    num(syslogng.events_per_sec) === 0
  );
}

export function pipelineSyslogStatus(
  syslogng: Record<string, number>,
  up: number | undefined,
  fifoSize: number,
  dropsPerSec: number,
): 'ok' | 'warn' | 'bad' {
  if (up === 0) return 'bad';
  if (dropsPerSec >= 100) return 'bad';
  if (dropsPerSec > 0) return 'warn';
  if (num(syslogng.dropped_total) > 0) return 'warn';
  const cap = fifoSize * 2;
  if (cap > 0) {
    const ratio = num(syslogng.queued) / cap;
    if (ratio >= 0.9) return 'bad';
    if (ratio >= 0.75) return 'warn';
  }
  // No scrape, or up unknown / counters never arrived — not a green idle.
  if (syslogCountersEmpty(syslogng) || (up == null && Object.keys(syslogng).length === 0)) return 'warn';
  return 'ok';
}

export function pipelineClickhouseStatus(
  health: Record<string, unknown> | undefined,
  storage: Record<string, Record<string, number>> | undefined,
): 'ok' | 'warn' | 'bad' | '' {
  const up = health?.up ?? health?.ok;
  if (up != null && up !== '') {
    const n = Number(up);
    if (Number.isFinite(n)) return n >= 1 ? 'ok' : 'bad';
  }
  if (storage?.clickhouse?.active_parts != null || storage?.traffic_logs?.row_count != null) return 'ok';
  return '';
}

export function containerRunState(stats?: {
  mem_bytes?: number;
  cpu_pct?: number;
} | null): 'up' | 'down' | 'unknown' {
  if (!stats) return 'unknown';
  if (stats.mem_bytes != null && stats.mem_bytes > 0) return 'up';
  if (stats.mem_bytes === 0) return 'down';
  if (stats.cpu_pct != null) return 'up';
  return 'unknown';
}

export function dropsTone(admPerSec: number, bufPerSec: number): 'ok' | 'warn' | 'bad' {
  const total = admPerSec + bufPerSec;
  if (total >= 100) return 'bad';
  if (total > 0) return 'warn';
  return 'ok';
}

/** Visible strip subline for Потери — only when something actually dropped. */
export function dropsBreakdownLabel(ingestPerSec: number, bufferPerSec: number, syslogPerSec: number): string {
  if (ingestPerSec <= 0 && bufferPerSec <= 0 && syslogPerSec <= 0) return '';
  return `приём ${fmtNumber(ingestPerSec)} · буфер ${fmtNumber(bufferPerSec)} · syslog ${fmtNumber(syslogPerSec)}`;
}

/** Short gloss for observe KPIs (title / aria). */
export const OBSERVE_KPI_HINT = {
  eps: 'Скорость приёма событий в секунду.',
  lag: 'Насколько приём отстаёт от реального времени.',
  queue: 'Очередь перед записью в ClickHouse (занято / лимит).',
  buffer: 'Строки логов, временно лежащие в памяти приёма.',
  drops: 'Сумма потерь: приём, буфер и syslog.',
  profile: 'Текущий EPS относительно лимита установочного профиля.',
  activeParts: 'Активные куски таблиц ClickHouse: чем больше, тем тяжелее слияние.',
  pipeline: 'Путь лога до базы: Syslog → приём → ClickHouse.',
} as const;

/** True when chart series have samples but every finite value is 0. */
export function seriesAllZero(ys: (number | null | undefined)[][]): boolean {
  let saw = false;
  for (const series of ys) {
    for (const raw of series) {
      if (raw == null) continue;
      const v = Number(raw);
      if (!Number.isFinite(v)) continue;
      saw = true;
      if (v !== 0) return false;
    }
  }
  return saw;
}

export function observePeriodMs(period: string): number {
  if (period === '6h') return 6 * 3600_000;
  if (period === '24h') return 24 * 3600_000;
  if (period === '7d') return 7 * 24 * 3600_000;
  return 3600_000;
}

/** Drop points outside the selected window so sentinel/future timestamps cannot stretch the axis. */
export function clipSeriesToPeriod(
  aligned: { xs: number[]; ys: number[][] },
  period: string,
  nowSec = Math.floor(Date.now() / 1000),
): { xs: number[]; ys: number[][] } {
  const from = nowSec - observePeriodMs(period) / 1000;
  const to = nowSec + 60;
  const keep: number[] = [];
  aligned.xs.forEach((t, i) => {
    if (t >= from && t <= to) keep.push(i);
  });
  if (keep.length === aligned.xs.length) return aligned;
  return {
    xs: keep.map((i) => aligned.xs[i]),
    ys: aligned.ys.map((series) => keep.map((i) => series[i])),
  };
}

export function seriesYMax(ys: (number | null | undefined)[][]): number {
  let m = 0;
  for (const series of ys) {
    for (const v of series) {
      if (v != null && Number.isFinite(v) && v > m) m = v;
    }
  }
  return m;
}

export function fmtDropAt(iso: unknown): string {
  if (iso == null || iso === '') return 'н/д';
  const s = String(iso);
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString('ru-RU', { hourCycle: 'h23' });
}

const EDGES_STATE_LABEL: Record<string, string> = {
  idle: 'ожидание',
  pending: 'ожидает заполнения',
  running: 'в работе',
  ready: 'готово',
  error: 'ошибка',
};

const EDGES_PHASE_LABEL: Record<string, string> = {
  schema: 'схема',
  backfill: 'заполнение',
};

const EDGES_MESSAGE_HINT: Record<string, string> = {
  'up to date': 'Сводки актуальны: карта читает суточные данные.',
  'not started': 'Подготовка сводок ещё не запускалась.',
  'traffic_logs empty': 'Сырых логов пока нет: сводки появятся после первых событий.',
};

/** Badge for Overview: human status, not raw state/phase tokens. */
export function edgesAggBadge(edges?: EdgesAgg): string {
  if (!edges) return 'н/д';
  const state = edges.state || 'idle';
  const stateLabel = EDGES_STATE_LABEL[state] || state;
  const phase = edges.phase || '';
  if (!phase || state === 'ready' || state === 'idle') return stateLabel;
  const phaseLabel = EDGES_PHASE_LABEL[phase] || phase;
  return `${stateLabel}, ${phaseLabel}`;
}

export function edgesMapSourceLabel(source?: string): string {
  if (!source) return 'н/д';
  if (source === 'edges_daily') return 'суточные сводки';
  if (source === 'traffic_logs') return 'подробные логи';
  return source;
}

export function edgesAggHint(edges?: EdgesAgg): string {
  if (!edges) return '';
  const msg = (edges.message || '').trim();
  if (msg && EDGES_MESSAGE_HINT[msg]) return EDGES_MESSAGE_HINT[msg];

  const state = edges.state || 'idle';
  const phase = edges.phase || '';
  if (state === 'running' && phase === 'schema') {
    return 'Готовится схема сводок: карта временно на подробных логах.';
  }
  if (state === 'running') {
    return 'Идёт заполнение сводок: карта пока на подробных логах.';
  }
  if (state === 'pending') {
    return 'Схема готова, заполнение истории ещё не запускалось.';
  }
  if (state === 'ready') {
    return 'Сводки готовы: карта читает суточные данные.';
  }
  if (state === 'error') {
    return msg
      ? `Ошибка подготовки сводок: ${msg}`
      : 'Ошибка подготовки сводок: перезапустите сервис или смотрите логи.';
  }
  if (msg) return msg;
  return '';
}

export function lagTone(sec: number): 'ok' | 'warn' | 'bad' | '' {
  if (!sec) return '';
  if (sec >= 60) return 'bad';
  if (sec >= 10) return 'warn';
  return 'ok';
}

export function bufferTone(n: number): 'ok' | 'warn' | 'bad' {
  if (n >= 100000) return 'bad';
  if (n >= 10000) return 'warn';
  return 'ok';
}

export function capacityTone(pct: number): 'ok' | 'warn' | 'bad' {
  if (pct >= 125) return 'bad';
  if (pct >= 90) return 'warn';
  return 'ok';
}

/** Strip KPI: hide idle 0% noise; surface once load is meaningful. */
export const PROFILE_LOAD_STRIP_MIN_PCT = 50;

export function showProfileLoadStrip(epsMax: number, capPct: number): boolean {
  return epsMax > 0 && capPct >= PROFILE_LOAD_STRIP_MIN_PCT;
}

/** Old monitoring tabs that now live on their own routes. */
export function legacySystemTabPath(tab: string | null | undefined): '/system/backup' | '/system/security' | null {
  if (tab === 'backup') return '/system/backup';
  if (tab === 'security' || tab === 'audit') return '/system/security';
  return null;
}

export type ObserveTab = 'overview' | 'pipeline' | 'charts';
export type ObservePeriod = '1h' | '6h' | '24h' | '7d';

export function isObserveTab(value: string | null | undefined): value is ObserveTab {
  return value === 'overview' || value === 'pipeline' || value === 'charts';
}

export function isObservePeriod(value: string | null | undefined): value is ObservePeriod {
  return value === '1h' || value === '6h' || value === '24h' || value === '7d';
}

/** Query string for /system observe state. `period=` only on the charts tab. */
export function buildSystemObserveSearch(tab: ObserveTab, period: string): string {
  const params = new URLSearchParams();
  params.set('tab', tab);
  if (tab === 'charts' && isObservePeriod(period) && period !== '1h') params.set('period', period);
  const q = params.toString();
  return q ? `?${q}` : '';
}

export function systemObserveSearchMatches(
  search: string,
  tab: ObserveTab,
  period: string,
): boolean {
  const cur = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const want = new URLSearchParams(buildSystemObserveSearch(tab, period).replace(/^\?/, ''));
  if ((cur.get('tab') || 'overview') !== (want.get('tab') || 'overview')) return false;
  if (tab === 'charts') {
    if ((cur.get('period') || '1h') !== (want.get('period') || '1h')) return false;
  } else if (cur.get('period')) {
    return false;
  }
  return true;
}

/** Absolute share URL for observe charts (tab + period). */
export function systemChartsShareUrl(
  period: string,
  loc: Pick<Location, 'origin' | 'pathname'> = window.location,
): string {
  return `${loc.origin}${loc.pathname}${buildSystemObserveSearch('charts', period)}`;
}

/** Wide CSV: t + one column per series key (sorted). Empty cells when a series has no point. */
export function systemHistoryToCsv(
  series: Record<string, Array<{ t?: string; v?: number }> | undefined> | null | undefined,
): string {
  const keys = Object.keys(series || {}).sort();
  if (!keys.length) return 't\n';
  const times = new Set<string>();
  const maps = keys.map((k) => {
    const m = new Map<string, string>();
    for (const p of series?.[k] || []) {
      const t = p?.t != null ? String(p.t) : '';
      if (!t) continue;
      times.add(t);
      m.set(t, String(Number(p.v) || 0));
    }
    return m;
  });
  const sorted = [...times].sort();
  const lines = [`t,${keys.join(',')}`];
  for (const t of sorted) {
    lines.push([t, ...maps.map((m) => m.get(t) ?? '')].join(','));
  }
  return `${lines.join('\n')}\n`;
}

export function downloadTextFile(
  filename: string,
  contents: string,
  mime = 'text/csv;charset=utf-8',
): void {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

const RETENTION_DAY_KEYS = [
  'traffic_logs_days',
  'edges_days',
  'parse_errors_days',
  'system_metrics_days',
] as const;

export type RetentionDayKey = (typeof RETENTION_DAY_KEYS)[number];

const RETENTION_DAY_LABELS: Record<RetentionDayKey, string> = {
  traffic_logs_days: 'логи трафика',
  edges_days: 'сводки для карты',
  parse_errors_days: 'ошибки разбора',
  system_metrics_days: 'метрики системы',
};

export type RetentionCut = {
  key: RetentionDayKey;
  label: string;
  from: number;
  to: number;
};

/** Day fields where the draft is shorter than the saved value. */
export function retentionDecreaseCuts(
  next: Partial<Record<RetentionDayKey, number>>,
  saved: Partial<Record<RetentionDayKey, number>>,
): RetentionCut[] {
  const cuts: RetentionCut[] = [];
  for (const key of RETENTION_DAY_KEYS) {
    const from = Number(saved[key] ?? 0);
    const to = Number(next[key] ?? 0);
    if (to > 0 && from > 0 && to < from) {
      cuts.push({ key, label: RETENTION_DAY_LABELS[key], from, to });
    }
  }
  return cuts;
}

export function retentionCutLine(cut: RetentionCut): string {
  return `${cut.label}: ${cut.from} → ${cut.to} дн.`;
}

export function retentionConfirmCopy(cuts: RetentionCut[]): {
  title: string;
  lead: string;
  confirmLabel: string;
  lines: string[];
} {
  return {
    title: 'Уменьшить срок хранения?',
    lead: 'Уменьшение срока удалит данные при следующей очистке в ClickHouse. Это нельзя отменить.',
    confirmLabel: 'Удалить старые и сохранить',
    lines: cuts.map(retentionCutLine),
  };
}
