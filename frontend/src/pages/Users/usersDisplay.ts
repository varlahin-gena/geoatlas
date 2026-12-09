import { MIN_PASSWORD_LEN } from '@/lib/passwordPolicy';

export const LOGIN_HINT = '2–64 символа: латиница, цифры, точка, _ и -';

export const EMPTY_USERS_COPY = 'Создайте учётку оператору или на видеостену.';

export const FIRST_LOGIN_LABEL = 'Сброс пароля при первом входе';

export const NEXT_LOGIN_LABEL = 'Потребовать смену при следующем входе';

export const SELF_ROLE_HINT = 'Свою роль здесь не меняют';

export const SELF_ENABLE_HINT = 'Свою учётку не выключают';

export const LAST_ADMIN_HINT = 'Последний активный администратор';

export const SELF_DELETE_HINT = 'Свою учётку не удаляют';

export type UserFormField = 'username' | 'password' | 'currentPassword' | 'role';

const USER_API_ERRORS: Record<string, { text: string; field: UserFormField | null }> = {
  'user already exists': { text: 'Такой логин уже есть', field: 'username' },
  'invalid username': {
    text: 'Некорректный логин: 2–64 символа, латиница, цифры, точка, _ и -',
    field: 'username',
  },
  'invalid password': {
    text: `Пароль не подходит: минимум ${MIN_PASSWORD_LEN} символов, буква и цифра, не простой и не равен логину`,
    field: 'password',
  },
  'current password is incorrect': { text: 'Текущий пароль неверный', field: 'currentPassword' },
  'cannot remove or demote the last administrator': {
    text: 'Нельзя убрать или понизить последнего администратора',
    field: 'role',
  },
  'user not found': { text: 'Учётка не найдена', field: null },
  'invalid role': { text: 'Некорректная роль', field: 'role' },
  'invalid full name': { text: 'Некорректное ФИО', field: null },
  'cannot delete your own account': { text: 'Нельзя удалить собственную учётку', field: null },
  'cannot disable your own account': { text: 'Нельзя выключить собственную учётку', field: null },
  'auth not configured': { text: 'Вход на appliance не настроен', field: null },
  'internal error': { text: 'Внутренняя ошибка. Повторите позже', field: null },
};

export function userApiErrorRu(message: string): string {
  const hit = USER_API_ERRORS[message.trim().toLowerCase()];
  return hit?.text ?? message;
}

export function userApiErrorField(message: string): UserFormField | null {
  const hit = USER_API_ERRORS[message.trim().toLowerCase()];
  return hit?.field ?? null;
}

export function userFacingError(err: unknown, fallback = 'Ошибка'): string {
  const raw = err instanceof Error ? err.message : fallback;
  return userApiErrorRu(raw || fallback);
}

export function enableBlockHint(isSelf: boolean, lastActiveAdmin: boolean): string | null {
  if (isSelf) return SELF_ENABLE_HINT;
  if (lastActiveAdmin) return LAST_ADMIN_HINT;
  return null;
}

export function disableConfirmTitle(username: string): string {
  return `${username} не сможет войти`;
}

export function userCreatedToast(username: string): string {
  return `Учётка ${username} создана`;
}

export function passwordResetToast(username: string): string {
  return `Пароль ${username} сброшен`;
}

/** `?user=` from Profile: highlight that directory row. */
export function isUsersRowTarget(queryUser: string | null | undefined, username: string): boolean {
  const q = (queryUser || '').trim().toLowerCase();
  const name = username.trim().toLowerCase();
  return q.length > 0 && q === name;
}

/** Directory timestamp without seconds. */
export function fmtUserCreated(iso: unknown): string {
  if (!iso) return 'н/д';
  try {
    const d = new Date(String(iso));
    if (Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1970) return 'н/д';
    return d
      .toLocaleString('ru-RU', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      })
      .replace(/(\d{1,2}:\d{2}):\d{2}/, '$1');
  } catch {
    return String(iso);
  }
}
