import { MIN_PASSWORD_LEN } from '@/lib/passwordPolicy';

/** Shown when login, name, or role is missing. */
export const PROFILE_EMPTY = 'не указано';

/** This browser stays; other sessions, including the video wall, end. */
export const SESSION_END_WARN =
  'Этот браузер останется в системе. Остальные входы (в том числе видеостена) завершатся.';

/**
 * Profile stores the default used when the map opens.
 * A live override exists only as the map URL `group` param, not in
 * session or local storage, so the page does not claim the open map.
 */
export const GROUP_DEFAULT_HINT =
  'По умолчанию при следующем открытии карты. Уже открытая карта может отличаться (параметр group в URL).';

export const PASSWORD_LEAVE_WARN = 'Пароль не сохранён. Уйти со страницы?';

export const PASSWORD_SAVED = 'Пароль изменён';

export type PasswordErrorField = 'current' | 'new' | 'confirm' | 'form';

const PASSWORD_API: Record<string, { text: string; field: PasswordErrorField }> = {
  'current password is incorrect': { text: 'Неверный текущий пароль', field: 'current' },
  'invalid password': {
    text: `Пароль не подходит: минимум ${MIN_PASSWORD_LEN} символов, буква и цифра, не простой и не равен логину`,
    field: 'new',
  },
  unauthorized: { text: 'Сессия истекла. Войдите снова', field: 'form' },
  'auth not configured': { text: 'Вход на систему не настроен', field: 'form' },
  'internal error': { text: 'Не удалось сменить пароль. Повторите позже', field: 'form' },
};

/** Map change-password API `error` strings to Russian and a field. */
export function mapPasswordApiError(message: string): { text: string; field: PasswordErrorField } {
  const key = message.trim().toLowerCase();
  const hit = PASSWORD_API[key];
  if (hit) return hit;
  return { text: message.trim() || 'Не удалось сменить пароль', field: 'form' };
}

/** Preference save failures that come back as API `error` codes. */
export function prefsSaveError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message.trim() : '';
  if (!raw) return fallback;
  const key = raw.toLowerCase();
  if (key === 'invalid preferences') return 'Некорректная настройка';
  if (key === 'unauthorized') return 'Сессия истекла. Войдите снова';
  if (key === 'internal error') return fallback;
  if (/не удалось сохранить вовремя/i.test(raw)) return fallback;
  return raw;
}

/** Admin directory row for this account. */
export function profileUsersHref(username: string): string {
  return `/users?user=${encodeURIComponent(username)}`;
}
