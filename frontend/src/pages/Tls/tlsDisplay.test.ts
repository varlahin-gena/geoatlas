import { describe, expect, it } from 'vitest';
import {
  canApplyTls,
  filePresenceLabel,
  healthHeadline,
  httpsMissingCertWarn,
  httpsModeLabel,
  isReauthPasswordMessage,
  shortFingerprint,
  tlsApiErrorRu,
} from './tlsDisplay';

describe('tlsDisplay', () => {
  it('maps API errors and reauth', () => {
    expect(tlsApiErrorRu('current password is incorrect')).toBe('Текущий пароль неверный');
    expect(isReauthPasswordMessage('current password is incorrect')).toBe(true);
    expect(tlsApiErrorRu('invalid pem: private key does not match certificate')).toMatch(/PEM/i);
  });

  it('labels HTTPS mode without raw config leak', () => {
    expect(httpsModeLabel('1')).toBe('вкл');
    expect(httpsModeLabel('auto')).toMatch(/авто/i);
  });

  it('warns when HTTPS on but cert missing', () => {
    expect(
      httpsMissingCertWarn({
        configured: true,
        https_enabled: '1',
        cert_present: false,
        key_present: false,
      }),
    ).toBe(true);
    expect(
      httpsMissingCertWarn({
        configured: true,
        https_enabled: 'off',
        cert_present: false,
      }),
    ).toBe(false);
  });

  it('blocks Apply without both files', () => {
    expect(canApplyTls({ configured: true, cert_present: true, key_present: false })).toBe(false);
    expect(canApplyTls({ configured: true, cert_present: true, key_present: true })).toBe(true);
  });

  it('formats presence and fingerprint', () => {
    expect(filePresenceLabel(true)).toBe('есть');
    expect(filePresenceLabel(false)).toBe('нет');
    expect(shortFingerprint('AABBCCDDEEFF00112233445566778899')).toBe('AABBCCDD…66778899');
  });

  it('builds health headline', () => {
    expect(
      healthHeadline({
        configured: true,
        https_enabled: '1',
        http_redirect: '1',
        cert_present: false,
        key_present: false,
      }).tone,
    ).toBe('bad');
    expect(
      healthHeadline({
        configured: true,
        https_enabled: '1',
        http_redirect: '0',
        cert_present: false,
        key_present: false,
      }).tone,
    ).toBe('warn');
    expect(
      healthHeadline({
        configured: true,
        https_enabled: 'auto',
        cert_present: true,
        key_present: true,
        cert: { subject: 'CN=x', days_left: 90 },
      }).tone,
    ).toBe('ok');
  });
});
