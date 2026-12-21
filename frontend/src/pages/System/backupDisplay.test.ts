import { describe, expect, it } from 'vitest';
import {
  attachConfirmCopy,
  backupHealth,
  createConfirmCopy,
  createDisabledReason,
  DELETE_CONFIRM_TOKEN,
  deleteConfirmCopy,
  deleteNeedsTypedConfirm,
  formatAttachState,
  formatBackupElapsedMs,
  formatBackupState,
  restoreCommand,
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

  it('create confirm names the uncancelable snapshot', () => {
    const copy = createConfirmCopy();
    expect(copy.title).toMatch(/снимок/i);
    expect(copy.message).toMatch(/нельзя отменить/i);
    expect(copy.confirmLabel).toBe('Создать копию');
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
        { dir_ready: true, enabled: true, status: { state: 'running' } },
        { enabled: true },
        false,
        [],
        null,
        { runningForMs: 95_000 },
      ).text,
    ).toMatch(/1 мин 35 с/);
    expect(formatBackupElapsedMs(12_000)).toBe('12 с');
    expect(formatBackupElapsedMs(3_600_000)).toBe('1 ч');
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
      ),
    ).toMatchObject({
      tone: 'warn',
      text: expect.stringMatching(/2 снимка/),
    });
  });

  it('keeps attach titles short and restore command with a live id', () => {
    const copy = attachConfirmCopy('snap-1');
    expect(copy.title).toBe('Подключить снимок?');
    expect(copy.message).toMatch(/snap-1/);
    expect(restoreCommand('snap-1')).toBe('./scripts/restore-clickhouse.sh snap-1');
    expect(deleteConfirmCopy(entry('snap-1'), [entry('snap-1')]).title).toBe('Удалить снимок с диска?');
  });
});
