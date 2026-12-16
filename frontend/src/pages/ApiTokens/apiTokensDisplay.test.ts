import { describe, expect, it } from 'vitest';
import {
  canDismissSecret,
  ENV_TOKENS_NEXT_STEPS,
  ENV_TOKENS_SUMMARY,
  RISK_ACK_DETAILS,
  RISK_ACK_LABEL,
  envTokenWarning,
  formatTokenDate,
  formatLastUsed,
  isReauthPasswordMessage,
  needsRiskAck,
  revokeConsequence,
  scopeSelectHint,
  tokenApiErrorRu,
  tokenIdSuffix,
} from './apiTokensDisplay';

describe('apiTokensDisplay', () => {
  it('maps reauth and name errors', () => {
    expect(tokenApiErrorRu('current password is incorrect')).toBe('Текущий пароль неверный');
    expect(isReauthPasswordMessage('current password is incorrect')).toBe(true);
    expect(tokenApiErrorRu('invalid api token name: "й"')).toMatch(/имя/i);
  });

  it('requires risk ack for ops/admin/never', () => {
    expect(needsRiskAck('read', false)).toBe(false);
    expect(needsRiskAck('read', true)).toBe(true);
    expect(needsRiskAck('ops', false)).toBe(true);
    expect(needsRiskAck('admin', false)).toBe(true);
  });

  it('gates secret dismiss', () => {
    expect(canDismissSecret(false, false)).toBe(false);
    expect(canDismissSecret(true, false)).toBe(true);
    expect(canDismissSecret(false, true)).toBe(true);
  });

  it('builds revoke truth and suffix', () => {
    expect(tokenIdSuffix('abcdef12')).toBe('ef12');
    const msg = revokeConsequence({
      id: 'aabbccdd',
      name: 'ci-bot',
      scope: 'ops',
      expires_at: undefined,
      last_used_at: undefined,
    });
    expect(msg).toContain('ci-bot');
    expect(msg).toContain('…ccdd');
    expect(msg).toMatch(/без срока|не ограничен/i);
    expect(msg).toMatch(/ещё не использовался/);
  });

  it('formats last used', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    expect(formatLastUsed(undefined, now)).toBe('ещё не использовался');
    expect(formatLastUsed('2026-12-09T11:50:00Z', now)).toBe('10 мин назад');
  });

  it('warns only when env tokens are on', () => {
    expect(envTokenWarning({ admin: false, ops: false })).toBeNull();
    expect(envTokenWarning(null)).toBeNull();
    const warn = envTokenWarning({ admin: true, ops: true });
    expect(warn).toContain('API_AUTH_TOKEN');
    expect(warn).toContain('API_OPS_TOKEN');
    expect(warn).toMatch(/нельзя/);
    expect(ENV_TOKENS_SUMMARY).toMatch(/окружения/);
    expect(ENV_TOKENS_NEXT_STEPS.length).toBeGreaterThanOrEqual(2);
    expect(ENV_TOKENS_NEXT_STEPS.join(' ')).toMatch(/перезапуст/i);
  });

  it('formats token dates without seconds', () => {
    const label = formatTokenDate('2026-12-09T10:00:30Z');
    expect(label).toMatch(/2026/);
    expect(label).not.toMatch(/\d{2}:\d{2}:\d{2}/);
  });

  it('keeps scope options short; risk ack is brief', () => {
    expect(scopeSelectHint('ops')).toBe('Операции');
    expect(scopeSelectHint('admin')).toBe('Админ');
    expect(RISK_ACK_LABEL.length).toBeLessThan(80);
    expect(RISK_ACK_DETAILS.length).toBeGreaterThan(RISK_ACK_LABEL.length);
  });
});
