import type { TokenEnvStatus, TokenRow, TokenScope } from '@/api/tokens';
import { scopeLabel } from '@/lib/glossary';

export const TOKEN_NAME_HINT = 'Только латиница, 2–64 символа: буквы, цифры, пробел, точка, _ и -';

export const PAGE_LEAD = 'Именованные ключи автоматизации. Область — права API, не география карты.';

export const EMPTY_TOKENS_COPY = 'Создайте токен для интеграции или автоматизации.';

export const CREATE_ACCEL_HINT = 'Ctrl+Enter';

export const SECRET_AUTH_EXAMPLE = 'Authorization: Bearer <секрет>';

export const SECRET_WAIVE_CONFIRM = 'Секрет будет потерян. Закрыть без копирования?';

export const ROTATE_CONFIRM_LABEL = 'Заменить секрет';

export const TOKEN_API_ERROR_FALLBACK =
  'Не удалось выполнить запрос. Проверьте пароль и повторите.';

export type ExpiryPreset = 'never' | '30d' | '90d' | '365d';

export const EXPIRY_PRESET_LABELS: Record<ExpiryPreset, string> = {
  '30d': '30 дней',
  '90d': '90 дней',
  '365d': '1 год',
  never: 'без срока',
};

export const SCOPE_LADDER_HINT =
  'Админ включает операции и чтение; операции включают чтение. По умолчанию — только чтение карты на 90 дней.';

export const RISK_ACK_LABEL = 'Подтверждаю повышенный риск: шире чтения или без срока.';

export const RISK_ACK_DETAILS =
  'Такой токен останется сильным, пока его не отзовут. Храните секрет вне репозитория и журналов.';

export const SECRET_ONCE_HINT =
  'Секрет показывается один раз. Скопируйте его сейчас — после закрытия восстановить нельзя.';

export const SECRET_WAIVE_LABEL = 'Закрыть без копирования';

export const ENV_TOKENS_SUMMARY = 'Служебные токены окружения';

export const ENV_TOKENS_NEXT_STEPS = [
  'Уберите переменную из окружения службы',
  'Перезапустите службу',
  'Проверьте, что предупреждение здесь исчезло',
] as const;

const ENV_ADMIN_VARS = 'API_AUTH_TOKEN';
const ENV_OPS_VARS = 'API_OPS_TOKEN';

const TOKEN_API_ERRORS: Record<string, string> = {
  'current password is incorrect': 'Текущий пароль неверный',
  'current_password is required': 'Введите текущий пароль',
  'invalid api token name': 'Некорректное имя токена',
  'invalid api token scope': 'Некорректная область',
  'invalid api token expiry': 'Некорректный срок действия',
  'api token limit reached': 'Достигнут лимит токенов',
  'api token not found': 'Токен не найден',
  'expires_at must be RFC3339': 'Некорректная дата истечения',
  unauthorized: 'Сессия истекла. Войдите снова',
};

export function tokenApiErrorRu(message: string): string {
  const key = message.trim().toLowerCase();
  if (TOKEN_API_ERRORS[key]) return TOKEN_API_ERRORS[key];
  if (key.startsWith('invalid api token name')) return 'Некорректное имя токена';
  if (key.startsWith('invalid api token expiry')) return 'Некорректный срок действия';
  return TOKEN_API_ERROR_FALLBACK;
}

export function isReauthPasswordMessage(message: string): boolean {
  return message.trim().toLowerCase() === 'current password is incorrect';
}

export function tokenIdSuffix(id: string): string {
  const clean = id.trim();
  if (clean.length <= 4) return clean;
  return clean.slice(-4);
}

export function formatTokenExpiry(expiresAt: string | undefined | null): {
  label: string;
  never: boolean;
} {
  const raw = (expiresAt || '').trim();
  if (!raw) return { label: 'без срока', never: true };
  return { label: raw, never: false };
}

/** Directory timestamp without seconds. */
export function formatTokenDate(iso: unknown): string {
  if (!iso) return 'н/д';
  try {
    const d = new Date(String(iso));
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1970) return 'н/д';
    return d.toLocaleString('ru-RU', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    return String(iso);
  }
}

export function formatLastUsed(iso: string | undefined | null, now = Date.now()): string {
  const raw = (iso || '').trim();
  if (!raw) return 'ещё не использовался';
  const t = new Date(raw).getTime();
  if (!Number.isFinite(t) || new Date(raw).getUTCFullYear() < 1970) return 'ещё не использовался';
  const sec = Math.max(0, Math.round((now - t) / 1000));
  if (sec < 60) return 'только что';
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} мин назад`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} ч назад`;
  return `${Math.round(h / 24)} дн назад`;
}

export function scopePowers(scope: TokenScope | string): string {
  switch (scope) {
    case 'read':
      return 'чтение карты и просмотр';
    case 'ops':
      return 'чтение + приём логов и загрузки';
    case 'admin':
      return 'полный доступ к API (включая настройки)';
    default:
      return scopeLabel(scope);
  }
}

/** Option text only — powers live in the field hint (avoid duplicating option labels). */
export function scopeSelectHint(scope: TokenScope): string {
  return scopeLabel(scope);
}

export function needsRiskAck(scope: TokenScope, expiryNever: boolean): boolean {
  return scope !== 'read' || expiryNever;
}

export function revokeConsequence(
  token: Pick<TokenRow, 'name' | 'scope' | 'expires_at' | 'last_used_at' | 'id'>,
): string {
  const powers = scopePowers(token.scope);
  const used = formatLastUsed(token.last_used_at);
  const exp = formatTokenExpiry(token.expires_at);
  const life = exp.never ? 'срок не ограничен' : `истекает ${formatTokenDate(token.expires_at)}`;
  return `${token.name}: ${powers}. Последнее использование — ${used}. ${life}. Интеграции сразу получат отказ.`;
}

export function secretReceiptTitle(
  kind: 'created' | 'rotated',
  bits: { name?: string; scope?: string; expiry?: string },
): string {
  const head = kind === 'rotated' ? 'Секрет обновлён' : 'Токен создан';
  const rest = [bits.name, bits.scope, bits.expiry].filter(Boolean).join(' · ');
  return rest ? `${head} — ${rest}` : head;
}

export function rotateConfirmTitle(name: string): string {
  return `Заменить секрет «${name}»?`;
}

export function envTokenWarning(env: TokenEnvStatus | null | undefined): string | null {
  if (!env) return null;
  const parts: string[] = [];
  if (env.admin) parts.push(`${ENV_ADMIN_VARS} (админ)`);
  if (env.ops) parts.push(`${ENV_OPS_VARS} (операции)`);
  if (parts.length === 0) return null;
  const many = parts.length > 1;
  const head = many ? 'Активны токены из окружения сервера' : 'Активен токен из окружения сервера';
  const who = many ? 'Их нет' : 'Его нет';
  return `${head}: ${parts.join(' и ')}. ${who} в списке и отозвать здесь нельзя — только убрать переменную и перезапустить службу.`;
}

export function envTokensLive(env: TokenEnvStatus | null | undefined): boolean {
  return Boolean(env?.admin || env?.ops);
}

export function canDismissSecret(copied: boolean, waived: boolean): boolean {
  return copied || waived;
}
