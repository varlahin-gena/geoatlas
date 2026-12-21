import type { AuditEvent } from '@/api/systemTypes';
import type { LoginPolicy } from '@/api/system';
import { ROLE_ADMIN, ROLE_DASHBOARD, ROLE_OPERATOR, type UserRole } from '@/api/types';
import { roleLabelRu } from '@/auth/roles';
import { formatAuditRow } from '@/lib/auditFormat';
import { fmtDate, ruCardinal } from '@/lib/format';

/** Scope line under the page title. */
export const SECURITY_PAGE_SUBTITLE =
  'Кто вошёл, блокировка подбора пароля и состояние HTTPS.';

export const SESSION_TTL_LEAD =
  'Обычный вход длится 12 часов с момента входа: активность его не продлевает. Видеостена не истекает, пока вход не завершат.';

export const LOCKOUTS_EMPTY = 'Блокировок нет.';

export const THREATS_EMPTY = 'Отклонённых запросов нет.';

export const CSRF_HELP = 'Поддельный запрос — обращение с чужого сайта без нашего токена.';

export const JOURNAL_TITLE = 'Журнал входов';

export const JOURNAL_HINT = 'Удачные и неудачные входы, смена пароля, завершение сессий.';

export const HTTPS_CARD_TITLE = 'Сертификаты HTTPS';

export const HTTPS_OPEN_LABEL = 'Открыть сертификаты';

type JournalEventOption = { action: string; label: string };

/** Filter groups for the security journal (login events + perimeter). Default stays «все». */
export const JOURNAL_EVENT_GROUPS: ReadonlyArray<{
  label: string;
  options: ReadonlyArray<JournalEventOption>;
}> = [
  {
    label: 'Входы',
    options: [
      { action: 'auth.login.success', label: 'Вход' },
      { action: 'auth.login.failed', label: 'Неверный пароль' },
      { action: 'auth.logout', label: 'Выход' },
      { action: 'auth.session.revoke', label: 'Завершение входа' },
      { action: 'auth.session.revoke_all', label: 'Завершение всех входов' },
    ],
  },
  {
    label: 'Пароли и политика',
    options: [
      { action: 'auth.password.change', label: 'Смена пароля' },
      { action: 'auth.password.reset', label: 'Сброс пароля' },
      { action: 'auth.login_policy.update', label: 'Защита от подбора пароля' },
    ],
  },
  {
    label: 'Периметр',
    options: [
      { action: 'security.csrf.reject', label: 'Поддельный запрос' },
      { action: 'security.proxy_gate.reject', label: 'Доступ через прокси' },
      { action: 'security.api_rate_limit', label: 'Слишком частые запросы' },
    ],
  },
];

const LEGACY_ROLES: Record<string, string> = {
  admin: 'администратор',
  viewer: 'просмотр',
  readonly: 'только чтение',
};

export function securityRoleLabel(role?: string): string {
  const key = (role || '').trim().toLowerCase();
  if (!key) return 'н/д';
  if (key === ROLE_ADMIN || key === ROLE_OPERATOR || key === ROLE_DASHBOARD) {
    return roleLabelRu(key as UserRole);
  }
  return LEGACY_ROLES[key] || role || key;
}

export function isVideoWall(role?: string): boolean {
  return (role || '').trim().toLowerCase() === ROLE_DASHBOARD;
}

function ruNoun(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(Math.trunc(n));
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** «ещё 11 ч» / «ещё 40 мин». Hours from 60 minutes up. */
export function remainPhrase(ms: number): string {
  if (ms <= 0) return 'истекла';
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return 'ещё меньше минуты';
  if (minutes < 60) return `ещё ${minutes} мин`;
  const hours = Math.max(1, Math.round(minutes / 60));
  if (hours < 48) return `ещё ${hours} ч`;
  const days = Math.max(1, Math.round(hours / 24));
  return `ещё ${days} д`;
}

export function sessionExpiryParts(
  session: { role?: string; expires_at?: string },
  now = Date.now(),
): { absolute: string; relative: string } {
  if (isVideoWall(session.role)) return { absolute: 'не истекает', relative: '' };
  const absolute = fmtDate(session.expires_at);
  if (absolute === 'н/д') return { absolute, relative: '' };
  const end = new Date(String(session.expires_at)).getTime();
  const ms = end - now;
  if (ms <= 0) return { absolute, relative: 'истекла' };
  return { absolute, relative: remainPhrase(ms) };
}

export function lockoutUntilLabel(until?: string, now = Date.now()): string {
  const absolute = fmtDate(until);
  if (absolute === 'н/д') return absolute;
  const ms = new Date(String(until)).getTime() - now;
  if (ms <= 0) return `${absolute} · уже можно войти`;
  return `${absolute} · ${remainPhrase(ms)}`;
}

export function asOfStamp(date: Date): string {
  const time = date.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  return `на ${time}`;
}

export function policySentence(p: LoginPolicy): string {
  const fails = Number.isFinite(p.max_fails) ? Math.trunc(p.max_fails) : 0;
  const windowMin = Number.isFinite(p.window_sec) ? Math.max(0, Math.round(p.window_sec / 60)) : 0;
  const lockMin = Number.isFinite(p.lockout_sec) ? Math.max(0, Math.round(p.lockout_sec / 60)) : 0;
  return `${fails} ${ruNoun(fails, 'ошибка', 'ошибки', 'ошибок')} за ${windowMin} мин → блок ${lockMin} мин`;
}

export function samePolicy(a: LoginPolicy, b: LoginPolicy): boolean {
  return a.max_fails === b.max_fails && a.window_sec === b.window_sec && a.lockout_sec === b.lockout_sec;
}

/** Hour-long window, hour-long lock, or the minimum attempt count. */
export function policyIsExtreme(p: LoginPolicy): boolean {
  const windowMin = p.window_sec / 60;
  const lockMin = p.lockout_sec / 60;
  return p.max_fails <= 3 || windowMin >= 60 || lockMin >= 60;
}

export type PolicyField = 'max_fails' | 'window' | 'lockout';

export function policyFieldErrors(p: LoginPolicy): Partial<Record<PolicyField, string>> {
  const out: Partial<Record<PolicyField, string>> = {};
  if (!Number.isInteger(p.max_fails) || p.max_fails < 3 || p.max_fails > 100) {
    out.max_fails = 'От 3 до 100 попыток';
  }
  const windowMin = p.window_sec / 60;
  if (!Number.isInteger(windowMin) || windowMin < 1 || windowMin > 1440) {
    out.window = 'Окно от 1 до 1440 минут';
  }
  const lockMin = p.lockout_sec / 60;
  if (!Number.isInteger(lockMin) || lockMin < 1 || lockMin > 1440) {
    out.lockout = 'Блокировка от 1 до 1440 минут';
  }
  return out;
}

export function policyApiError(message: string): { field: PolicyField | null; text: string } {
  const m = message.toLowerCase();
  if (m.includes('max_fails')) return { field: 'max_fails', text: 'От 3 до 100 попыток' };
  if (m.includes('window_sec')) return { field: 'window', text: 'Окно от 1 до 1440 минут' };
  if (m.includes('lockout_sec')) return { field: 'lockout', text: 'Блокировка от 1 до 1440 минут' };
  return { field: null, text: message };
}

export function policyInMinutes(p: LoginPolicy): LoginPolicy {
  return {
    ...p,
    window_sec: Math.max(60, Math.round((p.window_sec || 60) / 60) * 60),
    lockout_sec: Math.max(60, Math.round((p.lockout_sec || 60) / 60) * 60),
  };
}

export type SessionSort = 'seen' | 'expiry';

function stamp(iso?: string): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function expirySortKey(session: { role?: string; expires_at?: string }): number {
  if (isVideoWall(session.role) || !session.expires_at) return Number.POSITIVE_INFINITY;
  const t = stamp(session.expires_at);
  return t || Number.POSITIVE_INFINITY;
}

export function sortSessions<T extends { role?: string; expires_at?: string; last_seen_at?: string }>(
  sessions: readonly T[],
  sort: SessionSort,
): T[] {
  return [...sessions].sort((a, b) => {
    if (sort === 'expiry') {
      const ae = expirySortKey(a);
      const be = expirySortKey(b);
      if (ae !== be) return ae < be ? -1 : 1;
    }
    return stamp(b.last_seen_at) - stamp(a.last_seen_at);
  });
}

export type SessionGroup<T> = { username: string; sessions: T[] };

export function groupSessionsByUser<T extends { username?: string }>(sessions: readonly T[]): SessionGroup<T>[] {
  const order: string[] = [];
  const map = new Map<string, T[]>();
  for (const session of sessions) {
    const username = session.username?.trim() || 'н/д';
    const list = map.get(username);
    if (list) list.push(session);
    else {
      map.set(username, [session]);
      order.push(username);
    }
  }
  return order.map((username) => ({ username, sessions: map.get(username)! }));
}

/** Identity line for a session group: «cursor · 3 входа». */
export function sessionGroupHeading(username: string, count: number): string {
  return `${username} · ${ruCardinal(count, 'вход', 'входа', 'входов')}`;
}

export function isCurrentSession(
  sessionId: string | undefined,
  currentSessionId: string | undefined,
): boolean {
  const a = (sessionId || '').trim();
  const b = (currentSessionId || '').trim();
  return a.length > 0 && a === b;
}

export function revokeSessionCopy(
  session: { username: string; ip?: string; created_at?: string; user_agent?: string },
  _self: boolean,
  current = false,
): { title: string; message: string } {
  const facts = revokeSessionFacts(session);
  const factBit = facts ? ` (${facts})` : '';
  return {
    title: `Завершить вход «${session.username}»?`,
    message: current
      ? `Это вход в этом браузере${factBit}: вы выйдете и увидите страницу входа.`
      : `Этот вход сразу перестанет действовать${factBit}.`,
  };
}

function revokeSessionFacts(session: {
  ip?: string;
  created_at?: string;
  user_agent?: string;
}): string {
  const ip = session.ip?.trim();
  const when = fmtDate(session.created_at);
  const device = shortUserAgent(session.user_agent);
  return [ip ? `адрес ${ip}` : '', when !== 'н/д' ? `вошёл ${when}` : '', device !== 'н/д' ? device : '']
    .filter(Boolean)
    .join(', ');
}

export function revokeUserCopy(username: string, count: number, self: boolean): { title: string; message: string } {
  const n = Math.max(0, count);
  const noun = ruCardinal(n, 'вход', 'входа', 'входов');
  const closed =
    n % 10 === 1 && n % 100 !== 11
      ? `Будет закрыт ${noun}`
      : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)
        ? `Будут закрыты ${noun}`
        : `Будет закрыто ${noun}`;
  return {
    title: `Завершить все входы ${username}?`,
    message: self
      ? `${closed}, включая вход в этом браузере. Вы увидите страницу входа.`
      : `${closed}.`,
  };
}

export function revokeButtonLabel(username: string, ip?: string, createdAt?: string): string {
  const where = ip?.trim() ? `, ${ip.trim()}` : '';
  const when = createdAt ? `, ${fmtDate(createdAt)}` : '';
  return `Завершить вход ${username}${where}${when}`;
}

export function revokedSessionsToast(count: number): string {
  return `Закрыто входов: ${count}`;
}

export function shortUserAgent(ua?: string): string {
  const s = (ua || '').trim();
  if (!s) return 'н/д';
  const browser = browserLabel(s);
  const os = osLabel(s);
  if (browser && os) return `${browser}, ${os}`;
  if (browser || os) return browser || os;
  return s.length > 48 ? `${s.slice(0, 45)}…` : s;
}

function browserLabel(ua: string): string {
  const edge = ua.match(/Edg\/(\d+)/);
  if (edge) return `Edge ${edge[1]}`;
  const opera = ua.match(/(?:OPR|Opera)\/(\d+)/);
  if (opera) return `Opera ${opera[1]}`;
  const firefox = ua.match(/Firefox\/(\d+)/);
  if (firefox) return `Firefox ${firefox[1]}`;
  const chrome = ua.match(/Chrome\/(\d+)/);
  if (chrome) return `Chrome ${chrome[1]}`;
  const safari = ua.match(/Version\/(\d+).*Safari\//);
  if (safari) return `Safari ${safari[1]}`;
  return '';
}

function osLabel(ua: string): string {
  const android = ua.match(/Android (\d+)/);
  if (android) return `Android ${android[1]}`;
  if (/iPhone|iPad|iPod/.test(ua)) {
    const ios = ua.match(/OS (\d+)[_.]/);
    return ios ? `iOS ${ios[1]}` : 'iOS';
  }
  if (/Windows/.test(ua)) return 'Windows';
  if (/Mac OS X/.test(ua)) return 'macOS';
  if (/Linux/.test(ua)) return 'Linux';
  return '';
}

export const THREAT_DEFS = [
  {
    key: 'csrf_reject',
    label: 'Поддельный запрос',
    action: 'security.csrf.reject',
    help: CSRF_HELP,
  },
  {
    key: 'proxy_gate',
    label: 'Доступ через прокси',
    action: 'security.proxy_gate.reject',
    help: 'Запрос пришёл через запрещённый прокси.',
  },
  {
    key: 'api_rate_limit',
    label: 'Слишком частые запросы',
    action: 'security.api_rate_limit',
    help: 'Слишком много обращений за короткое время.',
  },
] as const;

type ThreatKey = (typeof THREAT_DEFS)[number]['key'];

export type ThreatWindow = Partial<Record<ThreatKey, number>>;

export function activeThreats(day?: ThreatWindow, week?: ThreatWindow): (typeof THREAT_DEFS)[number][] {
  return THREAT_DEFS.filter((row) => (day?.[row.key] || 0) + (week?.[row.key] || 0) > 0);
}

const JOURNAL_COLUMN_DETAIL_KEYS = ['sid', 'ip', 'username', 'user', 'actor'] as const;

/** Journal «Подробности»: skip ids and fields already in neighbouring columns. */
export function auditDetailsForCell(item: Pick<AuditEvent, 'action' | 'details'>): string {
  const details = item.details;
  if (!details) return '—';
  const rest: Record<string, unknown> = { ...details };
  for (const key of JOURNAL_COLUMN_DETAIL_KEYS) delete rest[key];
  if (!Object.keys(rest).length) return '—';
  const text = formatAuditRow({ ...item, details: rest });
  return !text || text === 'н/д' ? '—' : text;
}
