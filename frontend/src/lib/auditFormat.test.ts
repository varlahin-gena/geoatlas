import { describe, expect, it } from 'vitest';
import { collapseDRHistory, formatDRMessage, formatDRStatus } from './auditFormat';

describe('formatDRStatus', () => {
  it('maps job statuses to RU', () => {
    expect(formatDRStatus('started')).toBe('Запуск');
    expect(formatDRStatus('succeeded')).toBe('Успех');
    expect(formatDRStatus('failed')).toBe('Ошибка');
    expect(formatDRStatus('running')).toBe('Выполняется');
  });
});

describe('formatDRMessage', () => {
  it('maps backup job strings to RU', () => {
    expect(formatDRMessage({ message: 'backup created' })).toBe('снимок создан');
    expect(formatDRMessage({ message: 'backup started' })).toBe('создание запущено');
    expect(formatDRMessage({ message: 'backup attached' })).toBe('снимок подключён');
    expect(formatDRMessage({ message: 'backup deleted' })).toBe('снимок удалён');
    expect(
      formatDRMessage({
        action: 'backup.schedule.update',
        meta: { timezone: 'Europe/Moscow', enabled: true },
      }),
    ).toMatch(/пояс:/);
  });
});

describe('collapseDRHistory', () => {
  it('drops started when a terminal row exists for the same job', () => {
    const items = [
      { action: 'backup.create', target: 'a', status: 'started' as const, message: 'backup started' },
      { action: 'backup.create', target: 'a', status: 'succeeded' as const, message: 'backup created' },
      { action: 'backup.create', target: 'b', status: 'started' as const, message: 'backup started' },
    ];
    expect(collapseDRHistory(items).map((i) => `${i.target}:${i.status}`)).toEqual([
      'a:succeeded',
      'b:started',
    ]);
  });
});
