import type { AnomalyEvent } from '@/api/anomalies';
import { fmtDate, fmtNumber, ruCardinal } from '@/lib/format';
import { buildPeriodQuery } from '@/pages/Map/mapConstants';
import { anomalyMapToView } from '@/pages/Map/useMapAnomalies';
import { MAP_VIEW_DEFAULTS, serializeMapViewSearch } from '@/pages/Map/mapQuery';

export type AnomalySortKey = 'detected_at' | 'event_count' | 'severity' | 'code';
export type AnomalySortDir = 'asc' | 'desc';

function severityRank(severity?: string): number {
  switch (severity) {
    case 'high':
      return 3;
    case 'warn':
      return 2;
    case 'info':
      return 1;
    default:
      return 0;
  }
}

export type AnomalyDescriptionParts = {
  subject: string;
  detail?: string;
  delta?: string;
};

export const ANOMALY_CODE_OPTIONS = [
  { value: '', label: 'Все типы' },
  { value: 'port_scan', label: 'Сканирование портов' },
  { value: 'horizontal_scan', label: 'Обход подсети' },
  { value: 'blocked_surge', label: 'Резкий рост блокировок' },
  { value: 'byte_surge', label: 'Резкий рост трафика' },
  { value: 'beaconing', label: 'Регулярные короткие сессии' },
  { value: 'lateral_fanout', label: 'Обход хостов предприятия' },
  { value: 'new_country_dst', label: 'Новая страна' },
  { value: 'rep_new_peer', label: 'Контакт с отмеченным адресом' },
  { value: 'hunt_threshold', label: 'Охота превысила порог' },
] as const;

export function sinceIsoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000).toISOString();
}

export function relTime(iso?: string): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const sec = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (sec < 60) return `${sec} с назад`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} мин назад`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} ч назад`;
  return `${Math.round(h / 24)} дн назад`;
}

/** Day and clock in the operator's zone: `14.12 13:51`. Relative age stays beside it. */
export function anomalyDetectedClock(iso?: string): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Name a row by what it shows, so checkboxes and assignees are not thirteen copies of the type. */
export function anomalyRowName(item: AnomalyEvent): string {
  const subject = formatAnomalyDescription(item).subject.trim();
  if (subject && subject !== 'н/д') return subject;
  const code = eventCodeLabel(item);
  const clock = anomalyDetectedClock(item.detected_at);
  return [code, clock].filter(Boolean).join(', ') || 'алерт';
}

export function anomalyCodeLabel(code?: string): string {
  switch (code) {
    case 'port_scan':
      return 'Сканирование портов';
    case 'horizontal_scan':
      return 'Обход подсети';
    case 'blocked_surge':
      return 'Резкий рост блокировок';
    case 'byte_surge':
      return 'Резкий рост трафика';
    case 'beaconing':
      return 'Регулярные короткие сессии';
    case 'lateral_fanout':
      return 'Обход хостов предприятия';
    case 'new_country_dst':
      return 'Новая страна';
    case 'rep_new_peer':
      return 'Контакт с отмеченным адресом';
    case 'hunt_threshold':
      return 'Охота превысила порог';
    default:
      return code || '';
  }
}

export function eventCodeLabel(item: AnomalyEvent): string {
  return item.code_label || anomalyCodeLabel(item.code);
}

export function severityLabel(severity?: string): string {
  switch (severity) {
    case 'high':
      return 'Важно';
    case 'warn':
      return 'Внимание';
    case 'info':
      return 'Справка';
    default:
      return severity || 'н/д';
  }
}

export function anomalyMapHref(item: AnomalyEvent): string {
  // Keep the current map default period (1d) when opening from the list —
  // do not shrink to the alert's linked window.
  const partial = anomalyMapToView(item, MAP_VIEW_DEFAULTS.period);
  const sp = serializeMapViewSearch({ ...MAP_VIEW_DEFAULTS, ...partial });
  if (item.fingerprint) {
    sp.set('alert', item.fingerprint);
  }
  const qs = sp.toString();
  return qs ? `/?${qs}` : '/';
}

/** Window length is the journal's range, not a filter. Limit, type, search, «Мои», and closed alerts are. */
export function anomalyFiltersActive(opts: {
  severity?: string;
  code?: string;
  search?: string;
  mineOnly?: boolean;
  includeAcked?: boolean;
  limit?: string;
}): boolean {
  return (
    Boolean(opts.severity || opts.code || (opts.search || '').trim() || opts.mineOnly) ||
    Boolean(opts.includeAcked) ||
    (opts.limit || '100') !== '100'
  );
}

export type AnomalySeverityCounts = {
  high: number;
  warn: number;
  info: number;
  open: number;
};

/** Open rows only, so a local search can drive the same chips as the table. */
export function countOpenAnomalies(rows: AnomalyEvent[]): AnomalySeverityCounts {
  const counts: AnomalySeverityCounts = { high: 0, warn: 0, info: 0, open: 0 };
  for (const row of rows) {
    if (row.acknowledged) continue;
    counts.open += 1;
    if (row.severity === 'high') counts.high += 1;
    else if (row.severity === 'warn') counts.warn += 1;
    else if (row.severity === 'info') counts.info += 1;
  }
  return counts;
}

/** Search status: keep the period total visible when the local query hides rows. */
export function anomalySearchCountLabel(periodTotal: number, shown: number): string {
  if (periodTotal !== shown) {
    return `В периоде: ${fmtNumber(periodTotal)}, по поиску: ${fmtNumber(shown)}`;
  }
  return `Среди показанных: ${fmtNumber(shown)}`;
}

function pushSearchText(value: unknown, out: string[], depth = 0) {
  if (depth > 5 || out.length > 80) return;
  if (typeof value === 'string') {
    const text = value.trim();
    if (text) out.push(text);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) pushSearchText(item, out, depth + 1);
    return;
  }
  if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) {
      pushSearchText(item, out, depth + 1);
    }
  }
}

/** Endpoints from an opened «Связи» panel, so a peer address can be found after it was loaded. */
export function peerLinesSearchText(
  lines: Array<{
    src?: string;
    dst?: string;
    src_label?: string;
    dst_label?: string;
    device?: string;
  }>,
): string {
  const parts: string[] = [];
  for (const line of lines) {
    if (line.src) parts.push(line.src);
    if (line.dst) parts.push(line.dst);
    if (line.src_label) parts.push(line.src_label);
    if (line.dst_label) parts.push(line.dst_label);
    if (line.device) parts.push(line.device);
  }
  return parts.join(' ');
}

export function matchesAnomalySearch(
  item: AnomalyEvent,
  query: string,
  peerText = '',
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const desc = formatAnomalyDescription(item);
  const parts: string[] = [];
  pushSearchText(
    [
      item.title,
      item.code,
      item.code_label,
      item.src_ip,
      item.dst_ip,
      item.src_country,
      item.dst_country,
      item.src_city,
      item.dst_city,
      item.device,
      item.assigned_to,
      item.ack_by,
      item.map?.q,
      item.map?.country,
      desc.subject,
      desc.detail,
      desc.delta,
      item.detail,
      peerText,
    ],
    parts,
  );
  return parts.join(' ').toLowerCase().includes(q);
}

function detailRecord(item: AnomalyEvent): Record<string, unknown> | undefined {
  const d = item.detail;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return undefined;
  return d as Record<string, unknown>;
}

function detailString(detail: Record<string, unknown> | undefined, key: string): string {
  const v = detail?.[key];
  return typeof v === 'string' ? v.trim() : '';
}

function detailNumber(detail: Record<string, unknown> | undefined, key: string): number | undefined {
  const v = detail?.[key];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function stripCodePrefix(title: string, codeLabel: string): string {
  const t = title.trim();
  const label = codeLabel.trim();
  if (!t || !label) return t;
  if (t.toLowerCase().startsWith(label.toLowerCase())) {
    return t.slice(label.length).replace(/^[\s.:·•—\-–]+/u, '').trim();
  }
  return t;
}

/** Structured description for the table: place / range / surge delta. */
export function formatAnomalyDescription(item: AnomalyEvent): AnomalyDescriptionParts {
  const detail = detailRecord(item);
  const code = (item.code || '').trim();
  const network = detailString(detail, 'network') || (item.device || '').trim();
  const label = detailString(detail, 'label');
  const curr =
    detailNumber(detail, 'blocked_current') ??
    detailNumber(detail, 'bytes_current') ??
    detailNumber(detail, 'current');
  const prev =
    detailNumber(detail, 'blocked_previous') ??
    detailNumber(detail, 'bytes_previous') ??
    detailNumber(detail, 'previous');
  const windowMin = detailNumber(detail, 'window_minutes');

  if (code === 'blocked_surge' || code === 'byte_surge') {
    const subject = label || network || stripCodePrefix(item.title || '', eventCodeLabel(item)) || 'н/д';
    const detailLine = label && network && label !== network ? network : undefined;
    let delta: string | undefined;
    if (curr !== undefined && prev !== undefined) {
      const win = windowMin && windowMin > 0 ? ` за ${windowMin} мин` : '';
      delta = `${fmtNumber(curr)}${win}, было ${fmtNumber(prev)}`;
    }
    return { subject, detail: detailLine, delta };
  }

  if (wantsGeoLead(code, item, detail)) {
    const lead = geoLead(item, detail);
    if (lead) return lead;
  }

  const raw =
    stripCodePrefix(item.title || '', eventCodeLabel(item)) ||
    item.title?.trim() ||
    'н/д';
  return splitEventCount(raw);
}

const SPECIALIZED_CODES = new Set([
  'port_scan',
  'horizontal_scan',
  'beaconing',
  'lateral_fanout',
  'hunt_threshold',
  'rep_new_peer',
]);

function joinPlace(city?: string | null, country?: string | null, extra?: string): string {
  const fromFields = [city, country].map((p) => (p || '').trim()).filter(Boolean).join(', ');
  return fromFields || (extra || '').trim();
}

function hasGeoPlace(item: AnomalyEvent, detail: Record<string, unknown> | undefined): boolean {
  return Boolean(
    joinPlace(item.src_city, item.src_country, detailString(detail, 'src_country')) ||
      joinPlace(item.dst_city, item.dst_country, detailString(detail, 'dst_country')),
  );
}

function wantsGeoLead(
  code: string,
  item: AnomalyEvent,
  detail: Record<string, unknown> | undefined,
): boolean {
  if (code === 'new_country_dst') return true;
  if (!code || SPECIALIZED_CODES.has(code)) return false;
  return hasGeoPlace(item, detail);
}

function eventCountLine(item: AnomalyEvent, detail: Record<string, unknown> | undefined): string | undefined {
  const n = item.event_count ?? detailNumber(detail, 'events');
  if (n === undefined || n <= 0) return undefined;
  return `${fmtNumber(n)} событий`;
}

function normCountPhrase(value: string): string {
  return value.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Middot title fragment such as «4 событий за час», if the title has one. */
function titleCountPhrase(item: AnomalyEvent): string | undefined {
  const raw = stripCodePrefix(item.title || '', eventCodeLabel(item));
  const parts = raw.split(/\s*·\s*/).map((p) => p.trim()).filter(Boolean);
  return parts.find((p) => /\d/.test(p) && /событ/i.test(p));
}

/**
 * Geo headline delta. A bare «N событий» that repeats `event_count` (already in
 * the Событий meta) is omitted; a richer phrase («за час») stays.
 */
function geoDelta(
  item: AnomalyEvent,
  detail: Record<string, unknown> | undefined,
): string | undefined {
  const counted = item.event_count;
  const bare =
    counted !== undefined && counted > 0 ? normCountPhrase(`${fmtNumber(counted)} событий`) : '';
  const phrase = titleCountPhrase(item);
  if (phrase) {
    if (bare && normCountPhrase(phrase) === bare) return undefined;
    return phrase;
  }
  const line = eventCountLine(item, detail);
  if (!line) return undefined;
  if (bare && normCountPhrase(line) === bare) return undefined;
  return line;
}

/** Address → country for new-country and other geo alerts; count stays off the subject. */
function geoLead(
  item: AnomalyEvent,
  detail: Record<string, unknown> | undefined,
): AnomalyDescriptionParts | undefined {
  const src = (item.src_ip || detailString(detail, 'src_ip')).trim();
  const dst = (item.dst_ip || detailString(detail, 'dst_ip')).trim();
  const srcPlace = joinPlace(item.src_city, item.src_country, detailString(detail, 'src_country'));
  const dstPlace = joinPlace(item.dst_city, item.dst_country, detailString(detail, 'dst_country'));
  let subject = '';
  let extra: string | undefined;
  if (src && dstPlace) {
    subject = `${src} → ${dstPlace}`;
    if (dst) extra = dst;
  } else if (dst && srcPlace) {
    subject = `${srcPlace} → ${dst}`;
  } else if (src && srcPlace) {
    subject = `${src} → ${srcPlace}`;
  } else if (dst && dstPlace) {
    subject = `${dst} → ${dstPlace}`;
  } else {
    return undefined;
  }
  const delta = geoDelta(item, detail);
  return { subject, ...(extra ? { detail: extra } : {}), ...(delta ? { delta } : {}) };
}

function looksLikeAddr(value: string): boolean {
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) || (value.includes(':') && !value.includes(' '));
}

/** Pull «N событий…» out of a middot title so it is not the subject. */
function splitEventCount(subject: string): AnomalyDescriptionParts {
  const parts = subject.split(/\s*·\s*/).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return { subject };
  const idx = parts.findIndex((p) => /\d/.test(p) && /событ/i.test(p));
  if (idx < 0) return { subject: parts.join(' · ') };
  const delta = parts[idx];
  const rest = parts.filter((_, i) => i !== idx);
  let next = rest.join(' · ');
  if (rest.length >= 2 && looksLikeAddr(rest[0])) {
    next = `${rest[0]} → ${rest.slice(1).join(' · ')}`;
  }
  return { subject: next || subject, delta };
}

export function anomalyActionLabel(action?: string): string {
  const raw = (action || '').trim();
  if (!raw) return 'н/д';
  switch (raw.toLowerCase()) {
    case 'allow':
    case 'allowed':
    case 'accept':
    case 'permit':
    case 'pass':
      return 'Разрешено';
    case 'drop':
    case 'deny':
    case 'block':
    case 'blocked':
      return 'Заблокировано';
    default:
      return raw;
  }
}

/** Status color for a mapped firewall action; empty when the raw value is shown as-is. */
export function anomalyActionTone(action?: string): 'allow' | 'block' | '' {
  const label = anomalyActionLabel(action);
  if (label === 'Разрешено') return 'allow';
  if (label === 'Заблокировано') return 'block';
  return '';
}

/** «1 алерт» / «2 алерта» / «5 алертов». */
export function formatAlertCountRu(n: number): string {
  const v = Math.max(0, Math.trunc(Number(n) || 0));
  const mod10 = v % 10;
  const mod100 = v % 100;
  const word =
    mod10 === 1 && mod100 !== 11
      ? 'алерт'
      : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
        ? 'алерта'
        : 'алертов';
  return `${fmtNumber(v)} ${word}`;
}

/** Human window from a map period query (`days=1`, `hours=24`) or a fallback hour count. */
export function formatPeersPeriod(periodQuery: string, hours = 0): string {
  const q = periodQuery.replace(/^[?&]+/, '').trim();
  const days = /^days=(\d+)$/.exec(q);
  if (days) {
    const n = Number(days[1]);
    if (Number.isFinite(n) && n > 0) return ruCardinal(n, 'день', 'дня', 'дней');
  }
  const hoursMatch = /^hours=(\d+)$/.exec(q);
  const h = hoursMatch ? Number(hoursMatch[1]) : hours;
  if (h === 24) return '24 часа';
  if (h === 168) return ruCardinal(7, 'день', 'дня', 'дней');
  if (h === 1) return '1 ч';
  return `${h} ч`;
}

export function anomalyPeersPeriodLabel(item: AnomalyEvent): string {
  return formatPeersPeriod(anomalyPeersPeriodQuery(item), anomalyPeersHours(item));
}

export function episodeLeadLabel(
  ep: { anchor_ip?: string; episode_id?: string; fingerprints?: string[] },
  place?: string,
): { label: string; title: string } {
  const title = (ep.episode_id || ep.fingerprints?.[0] || '').trim();
  const anchor = (ep.anchor_ip || '').trim();
  if (anchor) return { label: anchor, title };
  const where = (place || '').trim();
  if (where) return { label: where, title };
  const fp = (ep.fingerprints?.[0] || '').trim();
  if (fp) return { label: fp.length > 8 ? fp.slice(0, 8) : fp, title: title || fp };
  return { label: 'н/д', title };
}

/** Endpoint label: IP first, then city/country, then optional network fallback. */
export function anomalyEndpointLabel(
  ip?: string | null,
  city?: string | null,
  country?: string | null,
  fallback?: string | null,
): string {
  const addr = (ip || '').trim();
  if (addr) return addr;
  const place = [city, country].map((p) => (p || '').trim()).filter(Boolean).join(', ');
  if (place) return place;
  const fb = (fallback || '').trim();
  return fb || '';
}

/** Compact window label; full range stays in title. `withDay` adds the date beside a multi-day peers period. */
export function formatAnomalyWindow(
  start?: string | null,
  end?: string | null,
  opts?: { withDay?: boolean },
): { label: string; title: string } {
  const fullStart = start ? fmtDate(start) : 'н/д';
  const fullEnd = end ? fmtDate(end) : 'н/д';
  const title = `${fullStart} → ${fullEnd}`;
  if (!start && !end) return { label: 'н/д', title: '' };

  const ds = start ? new Date(start) : null;
  const de = end ? new Date(end) : null;
  const valid = (d: Date | null): d is Date => Boolean(d && !Number.isNaN(d.getTime()));
  const hm = (d: Date) => d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const dm = (d: Date) => d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' });
  if (valid(ds) && valid(de)) {
    const sameDay =
      ds.getFullYear() === de.getFullYear() &&
      ds.getMonth() === de.getMonth() &&
      ds.getDate() === de.getDate();
    if (sameDay) {
      return {
        label: opts?.withDay ? `${dm(ds)} ${hm(ds)}–${hm(de)}` : `${hm(ds)}–${hm(de)}`,
        title,
      };
    }
    return { label: `${dm(ds)} ${hm(ds)}–${dm(de)} ${hm(de)}`, title };
  }
  return { label: title, title };
}

/** Human scope line for peers panel (API path stays in title attribute). */
export function anomalyPeersScopeLabel(item: AnomalyEvent, hours: number): string {
  // Prefer human window from hours (not raw «168 ч»); period query stays on the sibling chip.
  const window = formatPeersPeriod('', hours);
  const parts = [`Связи за ${window}`];
  const q = anomalyEventsQuery(item).trim();
  if (!q) return parts[0];
  for (const token of q.split(/\s+/).filter(Boolean)) {
    const m = /^([a-z_]+):(.+)$/i.exec(token);
    if (!m) {
      parts.push(token);
      continue;
    }
    const key = m[1].toLowerCase();
    const val = m[2];
    if (key === 'city') parts.push(`город ${val}`);
    else if (key === 'src') parts.push(`источник ${val}`);
    else if (key === 'dst') parts.push(`назначение ${val}`);
    else if (key === 'country') parts.push(`страна ${val}`);
    else parts.push(`${key}:${val}`);
  }
  return parts.join(', ');
}

export function anomalyNetworkFallback(item: AnomalyEvent): string {
  const detail = detailRecord(item);
  return detailString(detail, 'network') || (item.device || '').trim();
}

export function compareAnomalies(
  a: AnomalyEvent,
  b: AnomalyEvent,
  key: AnomalySortKey,
  dir: AnomalySortDir,
): number {
  let cmp = 0;
  if (key === 'event_count') {
    cmp = (a.event_count || 0) - (b.event_count || 0);
  } else if (key === 'severity') {
    cmp = severityRank(a.severity) - severityRank(b.severity);
  } else if (key === 'code') {
    cmp = eventCodeLabel(a).localeCompare(eventCodeLabel(b), 'ru');
  } else {
    const ta = Date.parse(a.detected_at || '');
    const tb = Date.parse(b.detected_at || '');
    const na = Number.isFinite(ta) ? ta : 0;
    const nb = Number.isFinite(tb) ? tb : 0;
    cmp = na - nb;
  }
  if (cmp === 0) {
    cmp = (a.fingerprint || '').localeCompare(b.fingerprint || '');
  }
  return dir === 'asc' ? cmp : -cmp;
}

export function nextAnomalySort(
  currentKey: AnomalySortKey,
  currentDir: AnomalySortDir,
  nextKey: AnomalySortKey,
): { key: AnomalySortKey; dir: AnomalySortDir } {
  if (currentKey === nextKey) {
    return { key: currentKey, dir: currentDir === 'desc' ? 'asc' : 'desc' };
  }
  return { key: nextKey, dir: 'desc' };
}

/** Hours for GET /api/events from anomaly map.period or window. */
export function anomalyEventsHours(item: AnomalyEvent): number {
  const p = (item.map?.period || '').trim().toLowerCase();
  if (p.endsWith('d')) {
    const n = Number(p.slice(0, -1));
    if (Number.isFinite(n) && n > 0) return Math.min(24 * n, 168);
  }
  if (p.endsWith('h')) {
    const n = Number(p.slice(0, -1));
    if (Number.isFinite(n) && n > 0) return Math.min(n, 168);
  }
  if (p.endsWith('m')) {
    const n = Number(p.slice(0, -1));
    if (Number.isFinite(n) && n > 0) return Math.max(1, Math.ceil(n / 60));
  }
  return 1;
}

/**
 * Same widened period as «На карте»: map default (≥1d) plus alert age, so an
 * alert from 12h ago still loads peers instead of a narrow absolute window.
 */
export function anomalyPeersPeriodQuery(item: AnomalyEvent): string {
  const view = anomalyMapToView(item, MAP_VIEW_DEFAULTS.period);
  const period = view.period || MAP_VIEW_DEFAULTS.period;
  return buildPeriodQuery(period, '', '').replace(/^[?&]+/, '');
}

/** Display hours matching anomalyPeersPeriodQuery / map jump. */
export function anomalyPeersHours(item: AnomalyEvent): number {
  const view = anomalyMapToView(item, MAP_VIEW_DEFAULTS.period);
  const period = view.period || MAP_VIEW_DEFAULTS.period;
  return anomalyEventsHours({
    ...item,
    map: { ...(item.map || { period, group: 'ip', filter: 'all', q: '' }), period },
  });
}

export function anomalyEventsQuery(item: AnomalyEvent): string {
  const q = (item.map?.q || '').trim();
  if (q) return q;
  if (item.src_ip) return `src:${item.src_ip}`;
  if (item.dst_ip) return `dst:${item.dst_ip}`;
  return '';
}

export function investigateHref(fingerprint: string): string {
  const fp = fingerprint.trim();
  if (!fp) return '/investigate';
  return `/investigate?alert=${encodeURIComponent(fp)}`;
}

export function absoluteAppHref(pathWithQuery: string): string {
  if (typeof window === 'undefined' || !window.location?.origin) {
    return pathWithQuery;
  }
  const path = pathWithQuery.startsWith('/') ? pathWithQuery : `/${pathWithQuery}`;
  return `${window.location.origin}${path}`;
}

const PEERS_CSV_HEADERS = ['src', 'dst', 'dst_port', 'action', 'count', 'bytes_sent', 'bytes_recv'] as const;

function csvEscape(value: string | number | undefined | null): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Serialize aggregated map peers for client-side CSV download. */
export function peersLinesToCsv(
  lines: Array<{
    src?: string;
    dst?: string;
    dst_port?: number;
    last_action?: string;
    status?: string;
    count?: number;
    bytes_sent?: number;
    bytes_recv?: number;
  }>,
): string {
  const rows = [PEERS_CSV_HEADERS.join(',')];
  for (const line of lines) {
    rows.push(
      [
        csvEscape(line.src),
        csvEscape(line.dst),
        csvEscape(line.dst_port),
        csvEscape(line.last_action || line.status || ''),
        csvEscape(line.count ?? 0),
        csvEscape(line.bytes_sent ?? 0),
        csvEscape(line.bytes_recv ?? 0),
      ].join(','),
    );
  }
  return rows.join('\n') + '\n';
}

export function downloadTextFile(filename: string, contents: string, mime = 'text/csv;charset=utf-8'): void {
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

export function investigationTemplateName(item: AnomalyEvent, now = new Date()): string {
  const code = (item.code || 'alert').trim() || 'alert';
  const src = (item.src_ip || item.dst_ip || 'any').trim();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  return `IR ${code} ${src} ${y}-${m}-${d}`;
}
