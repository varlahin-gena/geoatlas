import { ruCardinal } from '@/lib/format';
import type { BackupCatalog, BackupEntry, BackupSchedule } from './systemTypes';

export const ATTACH_HINT =
  'Копия на карте отдельно от рабочих данных: приём логов не останавливается.';

export const RESTORE_SUMMARY = 'Аварийное восстановление на сервере (затрёт текущие данные)';

export const RESTORE_BODY =
  'Полное восстановление из интерфейса недоступно: оно заменяет рабочие таблицы ClickHouse. На сервере выполните скрипт с именем снимка.';

const RESTORE_EXAMPLE = './scripts/restore-clickhouse.sh <имя>';

export function restoreCommand(name?: string): string {
  const id = (name || '').trim();
  return id ? `./scripts/restore-clickhouse.sh ${id}` : RESTORE_EXAMPLE;
}

export const HOUR_OPTIONS = Array.from({ length: 24 }, (_, i) => i);
export const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, i) => i);

export function formatBackupState(state?: string): string {
  switch ((state || '').toLowerCase()) {
    case 'idle':
      return 'Ожидает';
    case 'running':
      return 'Выполняется';
    case 'ok':
      return 'Готово';
    case 'error':
      return 'Ошибка';
    default:
      return state || 'н/д';
  }
}

/** Row state vs map attachment — same vocabulary as the status grid. */
export function formatAttachState(attached?: boolean): string {
  return attached ? 'Подключена к карте' : 'Не подключена';
}

export function createDisabledReason(cat: BackupCatalog | null | undefined): string | null {
  if (!cat) return 'Список копий ещё не загружен';
  if (cat.dir_ready === false) return 'Каталог копий не смонтирован — создать снимок нельзя';
  if (cat.enabled === false) return 'На сервере BACKUP_ENABLED=0 — создание выключено';
  return null;
}

function isNewestBackup(list: BackupEntry[], name: string): boolean {
  if (list.length === 0) return false;
  return list[0]?.name === name;
}

function isSoleBackup(list: BackupEntry[]): boolean {
  return list.length === 1;
}

export function deleteNeedsTypedConfirm(list: BackupEntry[], entry: BackupEntry): boolean {
  return isSoleBackup(list) || isNewestBackup(list, entry.name);
}

export function createConfirmCopy(): { title: string; message: string; confirmLabel: string } {
  return {
    title: 'Создать снимок?',
    message:
      'Снимок ClickHouse нельзя отменить из интерфейса — дождитесь окончания. Приём логов не останавливается.',
    confirmLabel: 'Создать копию',
  };
}

export function attachConfirmCopy(name: string): { title: string; message: string; confirmLabel: string } {
  return {
    title: 'Подключить снимок?',
    message: `«${name}» откроется отдельно от рабочих данных: приём логов не затронется. На карте выберите источник «Резервная копия».`,
    confirmLabel: 'Подключить',
  };
}

export function detachConfirmCopy(name: string): { title: string; message: string; confirmLabel: string } {
  return {
    title: 'Отключить снимок?',
    message: `«${name}»: временные таблицы просмотра будут удалены. Рабочие данные и файл на диске останутся.`,
    confirmLabel: 'Отключить',
  };
}

/** Typed confirm for sole/newest delete — short token, not the snapshot id. */
export const DELETE_CONFIRM_TOKEN = 'УДАЛИТЬ';

export function deleteConfirmCopy(
  entry: BackupEntry,
  list: BackupEntry[],
): {
  title: string;
  message: string;
  confirmLabel: string;
  requireConfirm: boolean;
  confirmToken: string;
  snapshotName: string;
} {
  const sole = isSoleBackup(list);
  const newest = isNewestBackup(list, entry.name);
  const extra = sole
    ? ' Это единственная копия на диске.'
    : newest
      ? ' Это самый новый снимок.'
      : '';
  return {
    title: 'Удалить снимок с диска?',
    message: `«${entry.name}»: удаление необратимо.${extra} Восстановить файл из UI нельзя.`,
    confirmLabel: 'Удалить с диска',
    requireConfirm: sole || newest,
    confirmToken: DELETE_CONFIRM_TOKEN,
    snapshotName: entry.name,
  };
}

export type BackupHealthTone = 'ok' | 'warn' | 'bad' | 'neutral' | 'busy';

export type BackupHealthExtra = {
  nowMs?: number;
  runningForMs?: number;
};

/** Elapsed copy for a running snapshot job. */
export function formatBackupElapsedMs(ms: number | undefined | null): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return '';
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec} с`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return s ? `${m} мин ${s} с` : `${m} мин`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm ? `${h} ч ${rm} мин` : `${h} ч`;
}

function backupRunningMs(
  startedAt: unknown,
  nowMs?: number,
  fallbackMs?: number,
): number | undefined {
  if (fallbackMs != null && Number.isFinite(fallbackMs) && fallbackMs >= 0) return fallbackMs;
  if (startedAt == null || startedAt === '') return undefined;
  const t = startedAt instanceof Date ? startedAt.getTime() : Date.parse(String(startedAt));
  if (!Number.isFinite(t) || t <= 0) return undefined;
  return Math.max(0, (nowMs ?? Date.now()) - t);
}

export function backupHealth(
  cat: BackupCatalog | null | undefined,
  savedSched: BackupSchedule,
  dirty: boolean,
  backups: BackupEntry[],
  loadError?: string | null,
  extra?: BackupHealthExtra,
): { tone: BackupHealthTone; text: string } {
  if (!cat) {
    if (loadError) {
      return {
        tone: 'bad',
        text: loadError.trim() || 'Не удалось загрузить список копий',
      };
    }
    return { tone: 'neutral', text: 'Статус копий ещё не загружен' };
  }
  const state = String(cat.status?.state ?? '').toLowerCase();
  const statusMsg = typeof cat.status?.message === 'string' ? cat.status.message : '';
  if (state === 'running') {
    const started = cat.status?.started_at ?? cat.status?.startedAt;
    const elapsed = formatBackupElapsedMs(backupRunningMs(started, extra?.nowMs, extra?.runningForMs));
    return {
      tone: 'busy',
      text: elapsed ? `Идёт создание снимка · ${elapsed}` : 'Идёт создание снимка…',
    };
  }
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
  const countLabel = ruCardinal(backups.length, 'снимок', 'снимка', 'снимков');
  if (dirty) {
    return { tone: 'warn', text: `Есть ${countLabel} · черновик расписания не сохранён` };
  }
  if (savedSched.enabled) {
    return {
      tone: 'ok',
      text: `Есть ${countLabel} · расписание включено`,
    };
  }
  return {
    tone: 'warn',
    text: `Есть ${countLabel} · только вручную (расписание выкл)`,
  };
}
