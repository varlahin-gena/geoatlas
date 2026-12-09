import type { BackupCatalog, BackupEntry, BackupSchedule } from './systemTypes';

export const PAGE_LEAD =
  'Снимки ClickHouse для просмотра на карте и аварийного восстановления. Создайте копию вручную или включите ежедневное расписание — оба способа равноправны.';

export const ATTACH_HINT =
  '«Подключить» открывает снимок на карте отдельно от живых данных: приём логов не останавливается. На карте выберите источник «Резервная копия».';

export const RESTORE_SUMMARY = 'Аварийное восстановление на сервере (затрёт live)';

export const RESTORE_BODY =
  'Полный restore из UI не делается: он заменяет живые таблицы ClickHouse. На хосте: ./scripts/restore-clickhouse.sh <имя>. Отключить копирование: BACKUP_ENABLED=0. При включённом расписании внешний cron scripts/backup-clickhouse.sh не обязателен.';

export function formatBackupState(state?: string): string {
  switch ((state || '').toLowerCase()) {
    case 'idle':
      return 'Ожидает';
    case 'running':
      return 'выполняется';
    case 'ok':
      return 'готово';
    case 'error':
      return 'ошибка';
    default:
      return state || 'н/д';
  }
}

export function formatAttachState(attached?: boolean): string {
  return attached ? 'подключён' : 'на диске';
}

export function createDisabledReason(cat: BackupCatalog | null | undefined): string | null {
  if (!cat) return null;
  if (cat.dir_ready === false) return 'Каталог копий не смонтирован — создать снимок нельзя';
  if (cat.enabled === false) return 'На сервере BACKUP_ENABLED=0 — создание выключено';
  return null;
}

export function isNewestBackup(list: BackupEntry[], name: string): boolean {
  if (list.length === 0) return false;
  return list[0]?.name === name;
}

export function isSoleBackup(list: BackupEntry[]): boolean {
  return list.length === 1;
}

export function deleteNeedsTypedConfirm(list: BackupEntry[], entry: BackupEntry): boolean {
  return isSoleBackup(list) || isNewestBackup(list, entry.name);
}

export function attachConfirmCopy(name: string): { title: string; message: string; confirmLabel: string } {
  return {
    title: `Подключить «${name}»?`,
    message:
      'Копия откроется отдельно от живых данных: приём логов не затронется. На карте выберите источник «Резервная копия».',
    confirmLabel: 'Подключить',
  };
}

export function detachConfirmCopy(name: string): { title: string; message: string; confirmLabel: string } {
  return {
    title: `Отключить «${name}»?`,
    message:
      'Временные таблицы просмотра будут удалены. Живые данные и файл резервной копии на диске останутся.',
    confirmLabel: 'Отключить',
  };
}

export function deleteConfirmCopy(
  entry: BackupEntry,
  list: BackupEntry[],
): { title: string; message: string; confirmLabel: string; requireName: boolean } {
  const sole = isSoleBackup(list);
  const newest = isNewestBackup(list, entry.name);
  const extra = sole
    ? ' Это единственная копия на диске.'
    : newest
      ? ' Это самый новый снимок.'
      : '';
  return {
    title: `Удалить «${entry.name}» с диска?`,
    message: `Удаление необратимо.${extra} Восстановить файл из UI нельзя.`,
    confirmLabel: 'Удалить с диска',
    requireName: sole || newest,
  };
}

export type BackupHealthTone = 'ok' | 'warn' | 'bad' | 'neutral' | 'busy';

export function backupHealth(
  cat: BackupCatalog | null | undefined,
  savedSched: BackupSchedule,
  dirty: boolean,
  backups: BackupEntry[],
): { tone: BackupHealthTone; text: string } {
  if (!cat) return { tone: 'neutral', text: 'Статус копий ещё не загружен' };
  const state = String(cat.status?.state ?? '').toLowerCase();
  const statusMsg = typeof cat.status?.message === 'string' ? cat.status.message : '';
  if (state === 'running') return { tone: 'busy', text: 'Идёт создание снимка…' };
  if (state === 'error') {
    return {
      tone: 'bad',
      text: statusMsg
        ? `Ошибка копирования: ${statusMsg}`
        : 'Последнее копирование завершилось ошибкой',
    };
  }
  if (cat.dir_ready === false) {
    return { tone: 'bad', text: 'Каталог копий не смонтирован' };
  }
  if (cat.enabled === false) {
    return { tone: 'warn', text: 'BACKUP_ENABLED=0 — создание снимков на сервере выключено' };
  }
  if (backups.length === 0) {
    return {
      tone: 'warn',
      text: 'Снимков пока нет — создайте вручную или включите расписание',
    };
  }
  if (dirty) {
    return { tone: 'warn', text: `Есть ${backups.length} снимков · черновик расписания не сохранён` };
  }
  if (savedSched.enabled) {
    return {
      tone: 'ok',
      text: `Есть ${backups.length} снимков · расписание включено`,
    };
  }
  return {
    tone: 'ok',
    text: `Есть ${backups.length} снимков · только вручную (расписание выкл)`,
  };
}
