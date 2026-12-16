import { describe, expect, it } from 'vitest';
import { nextDestinationLabel } from './loginDisplay';

describe('nextDestinationLabel', () => {
  it('returns null for map root', () => {
    expect(nextDestinationLabel('/')).toBeNull();
    expect(nextDestinationLabel('')).toBeNull();
  });

  it('names known admin and triage routes', () => {
    expect(nextDestinationLabel('/anomalies')).toBe('Аномалии');
    expect(nextDestinationLabel('/investigate')).toBe('Разбор');
    expect(nextDestinationLabel('/investigate?alert=abc')).toBe('Разбор');
    expect(nextDestinationLabel('/system/backup')).toBe('Резервные копии');
    expect(nextDestinationLabel('/users?x=1')).toBe('Пользователи');
  });

  it('names profile and change-password', () => {
    expect(nextDestinationLabel('/profile')).toBe('Профиль');
    expect(nextDestinationLabel('/change-password?next=%2F')).toBe('Смена пароля');
  });
});
