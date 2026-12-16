import { describe, expect, it } from 'vitest';
import {
  GROUP_DEFAULT_HINT,
  PASSWORD_LEAVE_WARN,
  PROFILE_EMPTY,
  SESSION_END_WARN,
  mapPasswordApiError,
  prefsSaveError,
  profileUsersHref,
} from './profileDisplay';

describe('mapPasswordApiError', () => {
  it('puts a wrong current password on that field in Russian', () => {
    expect(mapPasswordApiError('current password is incorrect')).toEqual({
      text: 'Неверный текущий пароль',
      field: 'current',
    });
    expect(mapPasswordApiError('Invalid Password').field).toBe('new');
    expect(mapPasswordApiError('invalid password').text).toMatch(/минимум 10/);
    expect(mapPasswordApiError('unauthorized').field).toBe('form');
    expect(mapPasswordApiError('internal error').text).toMatch(/Повторите/);
  });

  it('keeps an already readable message on the form', () => {
    expect(mapPasswordApiError('Сервер недоступен')).toEqual({
      text: 'Сервер недоступен',
      field: 'form',
    });
    expect(mapPasswordApiError('  ').text).toMatch(/Не удалось/);
  });
});

describe('profile copy', () => {
  it('states the session warning, the map default, and empty values', () => {
    expect(SESSION_END_WARN).toMatch(/Этот браузер останется/);
    expect(SESSION_END_WARN).toMatch(/видеостена/);
    expect(GROUP_DEFAULT_HINT).toMatch(/следующем открытии/);
    expect(GROUP_DEFAULT_HINT).toMatch(/group/);
    expect(PROFILE_EMPTY).toBe('не указано');
    expect(PASSWORD_LEAVE_WARN).toMatch(/не сохранён/);
  });

  it('links an admin to their own users row', () => {
    expect(profileUsersHref('admin')).toBe('/users?user=admin');
    expect(profileUsersHref('a b')).toBe('/users?user=a%20b');
  });

  it('translates preference API codes', () => {
    expect(prefsSaveError(new Error('invalid preferences'), 'нет')).toBe('Некорректная настройка');
    expect(prefsSaveError(new Error('network'), 'нет')).toBe('network');
    expect(prefsSaveError(new Error(''), 'нет')).toBe('нет');
  });
});
