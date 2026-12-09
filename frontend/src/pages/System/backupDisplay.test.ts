import { describe, expect, it } from 'vitest';
import {
  backupHealth,
  createDisabledReason,
  deleteNeedsTypedConfirm,
  formatAttachState,
  formatBackupState,
} from './backupDisplay';
import type { BackupEntry } from './systemTypes';

const entry = (name: string): BackupEntry => ({ name });

describe('backupDisplay', () => {
  it('formats states', () => {
    expect(formatBackupState('running')).toBe('выполняется');
    expect(formatAttachState(false)).toBe('на диске');
    expect(formatAttachState(true)).toBe('подключён');
  });

  it('explains disabled create', () => {
    expect(createDisabledReason({ dir_ready: false, enabled: true })).toMatch(/не смонтирован/);
    expect(createDisabledReason({ dir_ready: true, enabled: false })).toMatch(/BACKUP_ENABLED/);
    expect(createDisabledReason({ dir_ready: true, enabled: true })).toBeNull();
  });

  it('requires typed delete for sole or newest', () => {
    const list = [entry('new'), entry('old')];
    expect(deleteNeedsTypedConfirm(list, list[0]!)).toBe(true);
    expect(deleteNeedsTypedConfirm(list, list[1]!)).toBe(false);
    expect(deleteNeedsTypedConfirm([entry('only')], entry('only'))).toBe(true);
  });

  it('builds health strip', () => {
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
  });
});
