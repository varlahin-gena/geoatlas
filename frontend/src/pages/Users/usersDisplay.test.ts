import { describe, expect, it } from 'vitest';
import {
  EMPTY_USERS_COPY,
  FIRST_LOGIN_LABEL,
  LOGIN_HINT,
  NEXT_LOGIN_LABEL,
  SELF_ROW_HINT,
  disableConfirmTitle,
  enableBlockHint,
  fmtUserCreated,
  passwordResetToast,
  roleChangeNeedsConfirm,
  roleConfirmTitle,
  userApiErrorField,
  userApiErrorRu,
  isUsersRowTarget,
  userCreatedToast,
  userFacingError,
} from './usersDisplay';

describe('user API errors', () => {
  it('translates common auth strings and points them at a field', () => {
    expect(userApiErrorRu('user already exists')).toBe('Такой логин уже есть');
    expect(userApiErrorField('user already exists')).toBe('username');
    expect(userApiErrorRu('invalid password')).toMatch(/минимум 10/);
    expect(userApiErrorField('Invalid Password')).toBe('password');
    expect(userApiErrorRu('current password is incorrect')).toBe('Текущий пароль неверный');
    expect(userApiErrorField('current password is incorrect')).toBe('currentPassword');
    expect(userApiErrorRu('cannot remove or demote the last administrator')).toMatch(/последнего/);
    expect(userApiErrorField('cannot remove or demote the last administrator')).toBe('role');
    expect(userApiErrorRu('cannot disable your own account')).toMatch(/собственную/);
    expect(userApiErrorField('cannot disable your own account')).toBeNull();
  });

  it('leaves unknown text unchanged', () => {
    expect(userApiErrorRu('something else')).toBe('something else');
    expect(userFacingError(new Error('user not found'))).toBe('Учётка не найдена');
  });

  it('maps network failures to Russian offline copy', () => {
    expect(userFacingError(new TypeError('Failed to fetch'))).toBe(
      'Нет связи с сервером. Повторите запрос.',
    );
    expect(userFacingError(new Error('NetworkError when attempting to fetch resource.'))).toMatch(
      /Нет связи/,
    );
  });
});

describe('users copy', () => {
  it('names create and reset toasts and the disable confirm', () => {
    expect(userCreatedToast('operator1')).toBe('Учётка operator1 создана');
    expect(passwordResetToast('admin')).toBe('Пароль admin сброшен');
    expect(disableConfirmTitle('wall')).toBe('wall не сможет войти');
    expect(EMPTY_USERS_COPY).toBe('Создайте учётку оператору или на видеостену.');
    expect(NEXT_LOGIN_LABEL).toMatch(/смену при следующем входе/);
    expect(FIRST_LOGIN_LABEL).toMatch(/Смена пароля при первом входе/);
    expect(LOGIN_HINT).toMatch(/2–64/);
    expect(SELF_ROW_HINT).toMatch(/роль и включение/);
  });

  it('asks before elevating or demoting an administrator', () => {
    expect(roleChangeNeedsConfirm('operator', 'administrator')).toBe(true);
    expect(roleChangeNeedsConfirm('administrator', 'dashboard')).toBe(true);
    expect(roleChangeNeedsConfirm('operator', 'dashboard')).toBe(false);
    expect(roleConfirmTitle('alice', 'operator', 'administrator')).toBe(
      'Сделать alice администратором?',
    );
    expect(roleConfirmTitle('bob', 'administrator', 'operator')).toBe('Снять админку с bob?');
  });

  it('explains why enable is blocked for last admin only (self uses SELF_ROW_HINT)', () => {
    expect(enableBlockHint(true, false)).toBeNull();
    expect(enableBlockHint(false, true)).toMatch(/администратор/);
    expect(enableBlockHint(false, false)).toBeNull();
  });
});

describe('isUsersRowTarget', () => {
  it('matches the profile ?user= query, ignoring case', () => {
    expect(isUsersRowTarget('Admin', 'admin')).toBe(true);
    expect(isUsersRowTarget('  operator ', 'operator')).toBe(true);
    expect(isUsersRowTarget('', 'admin')).toBe(false);
    expect(isUsersRowTarget(null, 'admin')).toBe(false);
    expect(isUsersRowTarget('other', 'admin')).toBe(false);
  });
});

describe('fmtUserCreated', () => {
  it('drops seconds and hides unset timestamps', () => {
    expect(fmtUserCreated('0001-01-01T00:00:00Z')).toBe('н/д');
    expect(fmtUserCreated('')).toBe('н/д');
    expect(fmtUserCreated(null)).toBe('н/д');
    const formatted = fmtUserCreated('2026-09-08T10:00:30Z');
    expect(formatted).toMatch(/2026/);
    expect(formatted).not.toMatch(/\d{2}:\d{2}:\d{2}/);
  });
});
