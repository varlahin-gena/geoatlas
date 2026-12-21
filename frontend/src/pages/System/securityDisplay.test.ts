import { describe, expect, it } from 'vitest';
import {
  CSRF_HELP,
  HTTPS_CARD_TITLE,
  JOURNAL_EVENT_GROUPS,
  JOURNAL_HINT,
  LOCKOUTS_EMPTY,
  SECURITY_PAGE_SUBTITLE,
  SESSION_TTL_LEAD,
  activeThreats,
  auditDetailsForCell,
  groupSessionsByUser,
  isVideoWall,
  lockoutUntilLabel,
  policyApiError,
  policyFieldErrors,
  policyIsExtreme,
  policySentence,
  remainPhrase,
  isCurrentSession,
  revokeButtonLabel,
  revokeSessionCopy,
  revokeUserCopy,
  revokedSessionsToast,
  samePolicy,
  securityRoleLabel,
  sessionExpiryParts,
  sessionGroupHeading,
  shortUserAgent,
  sortSessions,
} from './securityDisplay';

const HOUR = 60 * 60 * 1000;

describe('security session copy', () => {
  it('names video wall and shows expiry from expires_at', () => {
    expect(securityRoleLabel('dashboard')).toBe('Видеостена');
    expect(isVideoWall('dashboard')).toBe(true);
    expect(SESSION_TTL_LEAD).toMatch(/12 часов/);
    expect(SESSION_TTL_LEAD).toMatch(/активность его не продлевает/);
    expect(SESSION_TTL_LEAD).toMatch(/Видеостена/);
    const now = Date.parse('2026-12-09T08:00:00Z');
    expect(sessionExpiryParts({ role: 'dashboard', expires_at: '2099-01-01T00:00:00Z' }, now)).toEqual({
      absolute: 'не истекает',
      relative: '',
    });
    expect(
      sessionExpiryParts({ role: 'operator', expires_at: '2026-12-09T20:00:00Z' }, now).relative,
    ).toBe('ещё 12 ч');
    expect(sessionExpiryParts({ role: 'operator', expires_at: '2026-12-09T07:00:00Z' }, now).relative).toBe(
      'истекла',
    );
    expect(remainPhrase(40 * 60 * 1000)).toBe('ещё 40 мин');
    expect(remainPhrase(90 * 60 * 1000)).toBe('ещё 2 ч');
  });

  it('groups by person and sorts by last request or expiry', () => {
    const rows = [
      { username: 'wall', role: 'dashboard', last_seen_at: '2026-12-09T10:00:00Z', expires_at: '' },
      { username: 'op', role: 'operator', last_seen_at: '2026-12-09T09:00:00Z', expires_at: '2026-12-09T12:00:00Z' },
      { username: 'op', role: 'operator', last_seen_at: '2026-12-09T11:00:00Z', expires_at: '2026-12-09T18:00:00Z' },
    ];
    const bySeen = groupSessionsByUser(sortSessions(rows, 'seen'));
    expect(bySeen.map((g) => g.username)).toEqual(['op', 'wall']);
    expect(bySeen[0]?.sessions.map((s) => s.last_seen_at)).toEqual([
      '2026-12-09T11:00:00Z',
      '2026-12-09T09:00:00Z',
    ]);
    const byExpiry = sortSessions(rows, 'expiry');
    expect(byExpiry.map((s) => s.username)).toEqual(['op', 'op', 'wall']);
    expect(byExpiry[0]?.expires_at).toBe('2026-12-09T12:00:00Z');
  });

  it('states count and this browser when revoking yourself', () => {
    expect(revokeUserCopy('admin', 2, true)).toEqual({
      title: 'Завершить все входы admin?',
      message:
        'Будут закрыты 2 входа, включая вход в этом браузере. Вы увидите страницу входа.',
    });
    expect(revokeUserCopy('op', 1, false).message).toBe('Будет закрыт 1 вход.');
    expect(sessionGroupHeading('cursor', 3)).toBe('cursor · 3 входа');
    expect(sessionGroupHeading('admin', 1)).toBe('admin · 1 вход');
    const current = revokeSessionCopy({ username: 'admin', ip: '10.0.0.8' }, true, true);
    expect(current.title).toBe('Завершить вход «admin»?');
    expect(current.message).toMatch(/Это вход в этом браузере/);
    expect(current.message).toMatch(/адрес 10\.0\.0\.8/);
    const other = revokeSessionCopy(
      {
        username: 'admin',
        ip: '10.0.0.8',
        created_at: '2026-12-21T03:00:00Z',
        user_agent:
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
      true,
      false,
    );
    expect(other.message).not.toMatch(/Если это вход/);
    expect(other.message).toMatch(/сразу перестанет действовать/);
    expect(other.message).toMatch(/вошёл/);
    expect(other.message).toMatch(/Chrome 120/);
    expect(revokeButtonLabel('cursor', '10.0.0.1', '2026-12-21T03:00:00Z')).toMatch(/cursor/);
    expect(revokeButtonLabel('cursor', '10.0.0.1', '2026-12-21T03:00:00Z')).not.toBe(
      revokeButtonLabel('cursor', '10.0.0.1', '2026-12-21T04:00:00Z'),
    );
    expect(revokedSessionsToast(3)).toBe('Закрыто входов: 3');
  });

  it('matches the current session by registry id', () => {
    expect(isCurrentSession('abc', 'abc')).toBe(true);
    expect(isCurrentSession('abc', 'xyz')).toBe(false);
    expect(isCurrentSession('', 'abc')).toBe(false);
    expect(isCurrentSession('abc', undefined)).toBe(false);
  });
});

describe('security policy and threats', () => {
  const usual = { max_fails: 10, window_sec: 60, lockout_sec: 300 };

  it('speaks the live rule and blocks a clean or extreme save in copy', () => {
    expect(policySentence(usual)).toBe('10 ошибок за 1 мин → блок 5 мин');
    expect(policySentence({ max_fails: 1, window_sec: 60, lockout_sec: 60 })).toBe(
      '1 ошибка за 1 мин → блок 1 мин',
    );
    expect(policySentence({ max_fails: 2, window_sec: 120, lockout_sec: 180 })).toBe(
      '2 ошибки за 2 мин → блок 3 мин',
    );
    expect(samePolicy(usual, { ...usual })).toBe(true);
    expect(policyIsExtreme(usual)).toBe(false);
    expect(policyIsExtreme({ ...usual, lockout_sec: 60 * 60 })).toBe(true);
    expect(policyIsExtreme({ ...usual, max_fails: 3 })).toBe(true);
    expect(policyFieldErrors({ max_fails: 2, window_sec: 30, lockout_sec: 0 }).max_fails).toMatch(/3 до 100/);
    expect(policyFieldErrors({ max_fails: 2, window_sec: 30, lockout_sec: 0 }).window).toMatch(/минут/);
    expect(policyApiError('window_sec must be 30–86400')).toEqual({
      field: 'window',
      text: 'Окно от 1 до 1440 минут',
    });
    expect(policyApiError('lockout_sec must be 30–86400').text).toMatch(/1440/);
  });

  it('collapses zero threats and keeps the CSRF phrase', () => {
    expect(activeThreats({ csrf_reject: 0 }, { csrf_reject: 0, api_rate_limit: 0 })).toEqual([]);
    expect(activeThreats({ csrf_reject: 2 }, { proxy_gate: 0 }).map((row) => row.key)).toEqual(['csrf_reject']);
    expect(CSRF_HELP).toMatch(/чужого сайта/);
    expect(LOCKOUTS_EMPTY).toBe('Блокировок нет.');
  });

  it('hides session ids and column duplicates in the journal cell', () => {
    const cell = auditDetailsForCell({
      action: 'auth.logout',
      details: { sid: 'abcdef1234567890', ip: '10.0.0.1' },
    });
    expect(cell).toBe('—');
    expect(
      auditDetailsForCell({
        action: 'auth.login.failed',
        details: { ip: '10.0.0.1', error: 'invalid_credentials' },
      }),
    ).toBe('неверный пароль');
    expect(JOURNAL_HINT).toMatch(/входы/);
    expect(SECURITY_PAGE_SUBTITLE).toMatch(/HTTPS/);
    expect(HTTPS_CARD_TITLE).toBe('Сертификаты HTTPS');
    expect(JOURNAL_EVENT_GROUPS.map((g) => g.label)).toEqual(['Входы', 'Пароли и политика', 'Периметр']);
  });
});

describe('security device and lockout labels', () => {
  it('shortens browser and OS', () => {
    expect(
      shortUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      ),
    ).toBe('Chrome 120, Windows');
    expect(
      shortUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
      ),
    ).toBe('Edge 120, Windows');
    expect(
      shortUserAgent('Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0'),
    ).toBe('Firefox 121, Linux');
    expect(shortUserAgent('')).toBe('н/д');
  });

  it('adds remaining time to the unlock moment', () => {
    const now = Date.parse('2026-12-09T08:00:00Z');
    const label = lockoutUntilLabel(new Date(now + HOUR).toISOString(), now);
    expect(label).toMatch(/ещё 1 ч/);
    expect(label).toMatch(/·/);
  });
});
