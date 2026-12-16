import type { TlsCertInfo, TlsStatus } from '@/api/system';

export const UPLOAD_LEAD =
  'fullchain.pem — сертификат и цепочка; privkey.pem — закрытый ключ. После проверки пары подтвердите сохранение: файлы запишутся на диск и прокси перезапустится.';

export const FULLCHAIN_TIP =
  'Нужен fullchain (лист + промежуточные), не только leaf-сертификат.';

export const SAVE_DISABLED_HINT = 'Выберите оба файла и дождитесь проверки пары';

export const APPLY_CONFIRM =
  'Прокси будет перезапущен с сертификатами с диска. Браузер может на секунды потерять HTTPS — держите HTTP или консоль наготове.';

export const SAVE_CONFIRM =
  'Пара будет записана в certs/ на сервере. Предыдущие PEM сохранятся как *.bak (если были). Затем прокси перезапустится — вход по HTTPS может кратко оборваться.';

export const RECOVERY_HINT =
  'Если UI не открылся после применения: зайдите по HTTP (если режим не «только HTTPS»), восстановите fullchain.pem.bak / privkey.pem.bak на хосте или положите прежние PEM в certs/ и перезапустите frontend.';

const TLS_API_ERRORS: Record<string, string> = {
  'current password is incorrect': 'Текущий пароль неверный',
  'current_password is required': 'Введите текущий пароль',
  'tls storage unavailable': 'Каталог сертификатов недоступен для записи',
  'tls service unavailable': 'Сервис TLS недоступен',
  unauthorized: 'Сессия истекла. Войдите снова',
};

export function tlsApiErrorRu(message: string): string {
  const key = message.trim().toLowerCase();
  if (TLS_API_ERRORS[key]) return TLS_API_ERRORS[key];
  if (key.includes('invalid pem') || key.includes('private key does not match')) {
    return 'Некорректная PEM-пара: проверьте сертификат и ключ';
  }
  if (key.includes('already expired')) return 'Сертификат уже истёк';
  const raw = message.trim();
  if (!raw) return 'Не удалось выполнить операцию TLS';
  if (/^[A-Za-z]/.test(raw) && !/[а-яА-ЯёЁ]/.test(raw)) {
    return `Не удалось выполнить операцию TLS (${raw})`;
  }
  return raw;
}

export function isReauthPasswordMessage(message: string): boolean {
  return message.trim().toLowerCase() === 'current password is incorrect';
}

export function httpsModeLabel(raw?: string): string {
  const v = (raw || 'auto').trim().toLowerCase();
  if (v === '0' || v === 'false' || v === 'no' || v === 'off') return 'выкл (только HTTP)';
  if (v === '1' || v === 'true' || v === 'yes' || v === 'on') return 'вкл';
  return 'авто (вкл., если есть оба PEM)';
}

export function httpsModeIsOff(raw?: string): boolean {
  return ['0', 'false', 'no', 'off'].includes(String(raw || '').trim().toLowerCase());
}

/** HTTPS config on (or auto) but no usable cert on disk. */
export function httpsMissingCertWarn(status: TlsStatus | null | undefined): boolean {
  if (!status?.configured) return false;
  if (httpsModeIsOff(status.https_enabled)) return false;
  return !status.cert_present || !status.key_present || !status.cert;
}

export function canApplyTls(status: TlsStatus | null | undefined): boolean {
  return Boolean(status?.configured && status.cert_present && status.key_present);
}

export function filePresenceLabel(present: boolean): string {
  return present ? 'есть' : 'нет';
}

export function shortFingerprint(fp?: string | null): string {
  const raw = (fp || '').replace(/\s+/g, '');
  if (raw.length <= 16) return raw || 'н/д';
  return `${raw.slice(0, 8)}…${raw.slice(-8)}`;
}

export function openHttpsHref(port?: string): string {
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  const p = String(port || '443').trim() || '443';
  if (!host) return '';
  return p === '443' ? `https://${host}/` : `https://${host}:${p}/`;
}

export function certSummaryLines(cert: TlsCertInfo | null | undefined): string[] {
  if (!cert) return [];
  const lines = [
    `Субъект: ${cert.subject || 'н/д'}`,
    `Издатель: ${cert.issuer || 'н/д'}`,
  ];
  if (cert.not_after) {
    const days = cert.days_left != null ? ` (${cert.days_left} дн.)` : '';
    lines.push(`До: ${cert.not_after}${days}`);
  }
  if (cert.fingerprint_sha256) {
    lines.push(`SHA-256: ${shortFingerprint(cert.fingerprint_sha256)}`);
  }
  if (cert.self_signed) lines.push('Самоподписанный');
  if (cert.sans?.length) {
    lines.push(`SAN: ${cert.sans.slice(0, 6).join(', ')}${cert.sans.length > 6 ? '…' : ''}`);
  }
  return lines;
}

function httpRedirectOn(status: TlsStatus | null | undefined): boolean {
  return String(status?.http_redirect ?? '1').trim() !== '0';
}

export function healthHeadline(status: TlsStatus | null | undefined): {
  tone: 'ok' | 'warn' | 'bad' | 'neutral';
  text: string;
} {
  if (!status?.configured) {
    return { tone: 'bad', text: 'Каталог сертификатов не подключён' };
  }
  if (httpsMissingCertWarn(status)) {
    if (httpRedirectOn(status)) {
      return {
        tone: 'bad',
        text: 'HTTPS и редирект включены, а PEM на диске нет — клиенты по HTTPS могут не открыть UI; HTTP может быть единственным входом',
      };
    }
    return {
      tone: 'warn',
      text: 'HTTPS в конфигурации включён, а сертификат на диске отсутствует или не читается',
    };
  }
  if (status.cert?.self_signed) {
    return { tone: 'warn', text: 'Установлен самоподписанный сертификат' };
  }
  if (status.cert?.days_left != null && status.cert.days_left <= 30) {
    return {
      tone: 'warn',
      text: `Сертификат истекает через ${status.cert.days_left} дн.`,
    };
  }
  if (status.cert_present && status.key_present && status.cert) {
    return { tone: 'ok', text: 'Пара PEM на диске, сертификат прочитан' };
  }
  return { tone: 'neutral', text: 'Ожидание загрузки сертификата' };
}
