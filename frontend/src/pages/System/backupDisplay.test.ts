import { describe, expect, it } from 'vitest';
import {
  backupHealth,
  createDisabledReason,
  DELETE_CONFIRM_TOKEN,
  deleteConfirmCopy,
  deleteNeedsTypedConfirm,
  formatAttachState,
  formatBackupState,
} from './backupDisplay';
import type { BackupEntry } from './systemTypes';

const entry = (name: string): BackupEntry => ({ name });

describe('backupDisplay', () => {
  it('formats states', () => {
    expect(formatBackupState('running')).toBe('Выполняется');
    expect(formatBackupState('idle')).toBe('Ожидает');
    expect(formatAttachState(false)).toBe('Не подключена');
    expect(formatAttachState(true)).toBe('Подключена к карте');
  });

  it('explains disabled create', () => {
    expect(createDisabledReason(null)).toMatch(/не загружен/);
    expect(createDisabledReason({ dir_ready: false, enabled: true })).toMatch(/не смонтирован/);
    expect(createDisabledReason({ dir_ready: true, enabled: false })).toMatch(/BACKUP_ENABLED/);
    expect(createDisabledReason({ dir_ready: true, enabled: true })).toBeNull();
  });

  it('requires typed delete for sole or newest', () => {
    const list = [entry('new'), entry('old')];
    expect(deleteNeedsTypedConfirm(list, list[0]!)).toBe(true);
    expect(deleteNeedsTypedConfirm(list, list[1]!)).toBe(false);
    expect(deleteNeedsTypedConfirm([entry('only')], entry('only'))).toBe(true);
    const newest = deleteConfirmCopy(list[0]!, list);
    expect(newest.requireConfirm).toBe(true);
    expect(newest.confirmToken).toBe(DELETE_CONFIRM_TOKEN);
    expect(newest.snapshotName).toBe('new');
    expect(deleteConfirmCopy(list[1]!, list).requireConfirm).toBe(false);
  });

  it('builds health strip', () => {
    expect(backupHealth(null, { enabled: false }, false, []).tone).toBe('neutral');
    expect(backupHealth(null, { enabled: false }, false, [], 'Нет связи с сервером')).toEqual({
      tone: 'bad',
      text: 'Нет связи с сервером',
    });
    expect(
      backupHealth(
        { dir_ready: true, enabled: true, status: { state: 'running' } },
        { enabled: true },
        false,
        [],
      ).tone,
    ).toBe('busy');
    expect(
      backupHealth(
        { dir_ready: true, enabled: true, backups: [] },
        { enabled: false },
        false,
        [],
      ).tone,
    ).toBe('warn');
    expect(
      backupHealth(
        { dir_ready: true, enabled: true },
        { enabled: true },
        false,
        [entry('a')],
      ).tone,
    ).toBe('ok');
    expect(
      backupHealth(
        { dir_ready: true, enabled: true },
        { enabled: false },
        false,
        [entry('a'), entry('b')],
      ).text,
    ).toMatch(/2 снимка/);
  });
});
