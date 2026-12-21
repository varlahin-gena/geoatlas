import { FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  attachBackup,
  createBackup,
  deleteBackup,
  detachBackup,
  fetchBackups,
  fetchDRHistory,
  putBackupSchedule,
} from '@/api/system';
import { ContentSkeleton, EmptyState } from '@/components/Skeleton';
import { useDialogDismiss } from '@/components/useDialogDismiss';
import { useToast } from '@/components/Toast';
import { auditActionLabel, collapseDRHistory, formatDRMessage, formatDRStatus } from '@/lib/auditFormat';
import { copyText } from '@/lib/clipboard';
import { fmtDate, fmtNumber } from '@/lib/format';
import { usePolling } from '@/lib/usePolling';
import {
  ATTACH_HINT,
  HOUR_OPTIONS,
  MINUTE_OPTIONS,
  RESTORE_BODY,
  RESTORE_SUMMARY,
  attachConfirmCopy,
  backupHealth,
  createConfirmCopy,
  createDisabledReason,
  deleteConfirmCopy,
  detachConfirmCopy,
  formatAttachState,
  formatBackupState,
  restoreCommand,
} from './backupDisplay';
import { fmtBytes, linkErrorMessage, scrubBackupText } from './systemFormat';
import type { BackupCatalog, BackupEntry, BackupSchedule, DREvent } from './systemTypes';

const TZ_PRESETS: { id: string; name: string }[] = [
  { id: 'Europe/Moscow', name: 'Москва' },
  { id: 'UTC', name: 'UTC' },
  { id: 'Europe/Berlin', name: 'Берлин' },
  { id: 'Asia/Yekaterinburg', name: 'Екатеринбург' },
];

function tzLabel(id: string, name?: string): string {
  const title = name || TZ_PRESETS.find((z) => z.id === id)?.name || id;
  try {
    const off = new Intl.DateTimeFormat('ru-RU', { timeZone: id, timeZoneName: 'shortOffset' })
      .formatToParts(new Date())
      .find((p) => p.type === 'timeZoneName')?.value;
    return off ? `${title}, ${off}` : title;
  } catch {
    return title;
  }
}

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function formatBackupMessage(message?: string, state?: string): string {
  const m = (message || '').trim();
  const st = (state || '').toLowerCase();
  if (!m) {
    if (st === 'idle' || st === '') return 'Задание не запускалось';
    return 'н/д';
  }
  const map: Record<string, string> = {
    'not started': 'Задание не запускалось',
    starting: 'Запуск…',
    unavailable: 'Недоступно',
  };
  const mapped = map[m.toLowerCase()] || m;
  // Idle + «не запускался» → one sentence (F9).
  if (st === 'idle' && /не запускал/i.test(mapped)) return 'Задание не запускалось';
  return scrubBackupText(mapped);
}

function normalizeSched(s: BackupSchedule | undefined | null): BackupSchedule {
  return {
    enabled: !!s?.enabled,
    hour: s?.hour ?? 2,
    minute: s?.minute ?? 30,
    timezone: (s?.timezone || 'Europe/Moscow').trim(),
    keep: s?.keep ?? 7,
    include_edges: s?.include_edges !== false,
    include_auth: s?.include_auth !== false,
    updated_at: s?.updated_at,
    last_run_at: s?.last_run_at,
    last_run_date: s?.last_run_date,
  };
}

function scheduleSignature(s: BackupSchedule): string {
  return [
    s.enabled ? '1' : '0',
    String(s.hour ?? 0),
    String(s.minute ?? 0),
    (s.timezone || '').trim(),
    String(s.keep ?? 7),
    s.include_edges ? '1' : '0',
    s.include_auth ? '1' : '0',
  ].join('|');
}

function formatLocalTime(s: BackupSchedule): string {
  const zone = s.timezone || 'UTC';
  return `${pad2(s.hour ?? 0)}:${pad2(s.minute ?? 0)}, ${tzLabel(zone)}`;
}

type Pending =
  | { kind: 'create' }
  | { kind: 'attach'; entry: BackupEntry }
  | { kind: 'detach'; entry: BackupEntry }
  | { kind: 'delete'; entry: BackupEntry };

export function SystemBackupTab() {
  const { toast, dismiss } = useToast();
  const navigate = useNavigate();
  const [cat, setCat] = useState<BackupCatalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyName, setBusyName] = useState<string | null>(null);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [savedSched, setSavedSched] = useState<BackupSchedule>(normalizeSched(null));
  const [sched, setSched] = useState<BackupSchedule>(normalizeSched(null));
  const [tzCustom, setTzCustom] = useState(false);
  const [history, setHistory] = useState<DREvent[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState('');
  const [runStartedAt, setRunStartedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const loadErrorToastId = useRef<string | null>(null);
  const schedEnabledLabelId = useId();
  const schedTimeLabelId = useId();
  const schedEdgesLabelId = useId();
  const schedAuthLabelId = useId();
  const schedKeepLabelId = useId();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchBackups();
      const historyRes = await fetchDRHistory({ limit: 50 });
      setCat(data);
      setHistory(historyRes.items || []);
      const next = normalizeSched(data.schedule);
      setSavedSched(next);
      setSched(next);
      setTzCustom(!TZ_PRESETS.some((z) => z.id === (next.timezone || '')));
      setLoadError(null);
      if (loadErrorToastId.current) {
        dismiss(loadErrorToastId.current);
        loadErrorToastId.current = null;
      }
    } catch (e) {
      const msg = linkErrorMessage(e, 'Не удалось загрузить список копий');
      setLoadError(msg);
      const id = toast(msg, 'error');
      if (id) loadErrorToastId.current = id;
    } finally {
      setLoading(false);
    }
  }, [toast, dismiss]);

  useEffect(() => {
    void load();
  }, [load]);

  usePolling(
    async () => {
      await load();
    },
    3000,
    cat?.status?.state === 'running',
    { runImmediately: false },
  );

  const dirty = useMemo(
    () => scheduleSignature(sched) !== scheduleSignature(savedSched),
    [sched, savedSched],
  );

  const scheduleActive = !!cat?.enabled && !!cat?.dir_ready && !!savedSched.enabled && !dirty;
  const schedulePausedByEnv = !!savedSched.enabled && cat?.enabled === false;
  const backups: BackupEntry[] = cat?.backups || [];
  const catalogBlock = createDisabledReason(cat);
  const draftBlock = dirty ? 'Сначала сохраните или отмените черновик расписания' : null;
  const createBlock = catalogBlock || draftBlock;
  const status = cat?.status;
  const jobRunning = status?.state === 'running' || creating;
  const running = jobRunning || busyName !== null;
  useEffect(() => {
    setRunStartedAt((prev) => (jobRunning ? prev ?? Date.now() : null));
  }, [jobRunning]);
  useEffect(() => {
    if (!jobRunning) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [jobRunning]);
  const health = backupHealth(cat, savedSched, dirty, backups, loadError, {
    nowMs,
    runningForMs: runStartedAt != null ? nowMs - runStartedAt : undefined,
  });
  const visibleHistory = useMemo(() => collapseDRHistory(history), [history]);
  const newestName = backups[0]?.name || '';
  const restoreCmd = restoreCommand(newestName);

  const deleteCopy = pending?.kind === 'delete' ? deleteConfirmCopy(pending.entry, backups) : null;
  const confirmMeta =
    pending?.kind === 'create'
      ? createConfirmCopy()
      : pending?.kind === 'attach'
        ? attachConfirmCopy(pending.entry.name)
        : pending?.kind === 'detach'
          ? detachConfirmCopy(pending.entry.name)
          : deleteCopy
            ? {
                title: deleteCopy.title,
                message: deleteCopy.message,
                confirmLabel: deleteCopy.confirmLabel,
              }
            : null;

  const startCreate = async () => {
    setCreating(true);
    try {
      await createBackup();
      toast('Резервное копирование запущено', 'success');
      await load();
    } catch (e) {
      toast(linkErrorMessage(e, 'Не удалось запустить копирование'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const saveSchedule = async () => {
    setSavingSchedule(true);
    try {
      const res = await putBackupSchedule({
        enabled: !!sched.enabled,
        hour: Number(sched.hour) || 0,
        minute: Number(sched.minute) || 0,
        timezone: (sched.timezone || 'UTC').trim(),
        keep: Number(sched.keep) || 7,
        include_edges: !!sched.include_edges,
        include_auth: !!sched.include_auth,
      });
      const applied = normalizeSched(res.schedule || sched);
      setSavedSched(applied);
      setSched(applied);
      setTzCustom(!TZ_PRESETS.some((z) => z.id === (applied.timezone || '')));
      toast(
        applied.enabled
          ? `Расписание применено: ежедневно в ${formatLocalTime(applied)}`
          : 'Расписание применено: автоматическое копирование выключено',
        'success',
      );
      await load();
    } catch (e) {
      toast(linkErrorMessage(e, 'Не удалось сохранить расписание'), 'error');
    } finally {
      setSavingSchedule(false);
    }
  };

  const saveScheduleRef = useRef(saveSchedule);
  saveScheduleRef.current = saveSchedule;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return;
      if (!cat || !dirty || savingSchedule) return;
      e.preventDefault();
      void saveScheduleRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cat, dirty, savingSchedule]);

  async function runPending() {
    if (!pending) return;
    if (pending.kind === 'create') {
      setPending(null);
      await startCreate();
      return;
    }
    if (pending.kind === 'delete' && deleteCopy?.requireConfirm) {
      if (deleteTyped.trim() !== deleteCopy.confirmToken) return;
    }
    setConfirmBusy(true);
    setBusyName(pending.entry.name);
    try {
      if (pending.kind === 'attach') {
        await attachBackup(pending.entry.name);
        toast('Снимок на карте — источник «Резервная копия»', 'success', {
          action: {
            label: 'Открыть карту',
            onClick: () => navigate('/?source=backup'),
          },
        });
      } else if (pending.kind === 'detach') {
        await detachBackup(pending.entry.name);
        toast('Отключение запущено', 'success');
      } else {
        await deleteBackup(pending.entry.name);
        toast('Резервная копия удалена', 'success');
      }
      setPending(null);
      setDeleteTyped('');
      await load();
    } catch (e) {
      const fallback =
        pending.kind === 'attach'
          ? 'Не удалось подключить'
          : pending.kind === 'detach'
            ? 'Не удалось отключить'
            : 'Не удалось удалить';
      toast(linkErrorMessage(e, fallback), 'error');
    } finally {
      setConfirmBusy(false);
      setBusyName(null);
    }
  }

  async function copySnapshotName(name: string) {
    const ok = await copyText(name);
    toast(ok ? 'Имя снимка скопировано' : 'Не удалось скопировать', ok ? 'success' : 'error');
  }

  async function copyRestoreCmd() {
    const ok = await copyText(restoreCmd);
    toast(ok ? 'Команда скопирована' : 'Не удалось скопировать', ok ? 'success' : 'error');
  }

  function requestAttach(entry: BackupEntry) {
    const current = (cat?.attached || '').trim();
    if (current && current !== entry.name) {
      setDeleteTyped('');
      setPending({ kind: 'attach', entry });
      return;
    }
    void attachDirect(entry);
  }

  async function attachDirect(entry: BackupEntry) {
    setBusyName(entry.name);
    try {
      await attachBackup(entry.name);
      toast('Снимок на карте — источник «Резервная копия»', 'success', {
        action: {
          label: 'Отменить',
          onClick: () => {
            void (async () => {
              try {
                await detachBackup(entry.name);
                toast('Подключение отменено', 'info');
                await load();
              } catch (err) {
                toast(linkErrorMessage(err, 'Не удалось отключить'), 'error');
              }
            })();
          },
        },
      });
      await load();
    } catch (e) {
      toast(linkErrorMessage(e, 'Не удалось подключить'), 'error');
    } finally {
      setBusyName(null);
    }
  }

  return (
    <div className="backup-page" role="region" aria-label="Резервные копии">
      <section className="card card-compact">
        <div className="backup-card-head">
          <h2 className="card-title">Резервное копирование</h2>
          <button
            type="button"
            className={dirty ? 'btn' : 'btn primary'}
            disabled={running || !!createBlock}
            title={createBlock || undefined}
            onClick={() => setPending({ kind: 'create' })}
          >
            {status?.state === 'running' || creating ? 'Выполняется…' : 'Создать копию'}
          </button>
        </div>
        {status?.state === 'running' || creating ? (
          <p className="hint" role="status">
            Создание снимка нельзя отменить из интерфейса — дождитесь окончания. Остальные копии можно
            подключать и удалять.
          </p>
        ) : null}
        <p className={`backup-health is-${health.tone}`} role="status" aria-live="polite">
          {health.text}
        </p>
        {catalogBlock ? (
          <p className="backup-banner" role="status">
            {catalogBlock}
          </p>
        ) : draftBlock ? (
          <p className="backup-draft-hint" role="status">
            {draftBlock}
          </p>
        ) : null}

        <div className="backup-paths">
          <div className="backup-path is-safe">
            <h4 className="backup-path-title">Просмотр на карте</h4>
            <p className="hint">
              {ATTACH_HINT}{' '}
              <Link to={cat?.attached ? '/?source=backup' : '/'}>Открыть карту</Link>.
            </p>
          </div>
          <div className="backup-path is-danger">
            <h4 className="backup-path-title">{RESTORE_SUMMARY}</h4>
            <details className="details-toggle">
              <summary>Как восстановить на сервере</summary>
              <p className="hint">{RESTORE_BODY}</p>
              <p className="hint">
                Команда:{' '}
                <code>{restoreCmd}</code>{' '}
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => void copyRestoreCmd()}
                >
                  Скопировать
                </button>
              </p>
            </details>
          </div>
        </div>

        {loading && !cat ? <ContentSkeleton label="Загрузка…" /> : null}
        {!loading && !cat && loadError ? (
          <EmptyState
            compact
            title={loadError}
            action={
              <button type="button" className="btn" onClick={() => void load()}>
                Повторить
              </button>
            }
          />
        ) : null}
        {cat ? (
          <details className="details-toggle backup-status-details">
            <summary>Подробности статуса</summary>
            <div className="kv-grid cols-2">
              {(() => {
                const stateRaw = typeof status?.state === 'string' ? status.state : undefined;
                const msgRaw = typeof status?.message === 'string' ? status.message : undefined;
                const msg = formatBackupMessage(msgRaw, stateRaw);
                const idleUnstarted = msg === 'Задание не запускалось';
                const lastSnapAt = backups[0]?.created_at;
                const idleLabel =
                  idleUnstarted && lastSnapAt
                    ? `Последний снимок ${fmtDate(lastSnapAt, savedSched.timezone || sched.timezone, { zoneName: false })}`
                    : idleUnstarted
                      ? msg
                      : `${formatBackupState(stateRaw)}${status?.name ? `, ${String(status.name)}` : ''}`;
                return (
                  <>
                    <div className="kv-row">
                      <span className="k">Статус задания</span>
                      <span className="v">{idleLabel}</span>
                    </div>
                    {!idleUnstarted ? (
                      <div className="kv-row">
                        <span className="k">Сообщение</span>
                        <span className="v">{msg}</span>
                      </div>
                    ) : null}
                  </>
                );
              })()}
              <div className="kv-row">
                <span className="k">Каталог</span>
                <span className="v">{cat.dir_ready ? 'готов' : 'не смонтирован'}</span>
              </div>
              <div className="kv-row">
                <span className="k">Политика</span>
                <span className="v">
                  {dirty ? (
                    <>черновик ниже · сохранено: хранить {fmtNumber(cat.keep)} снимков</>
                  ) : (
                    <>
                      хранить {fmtNumber(cat.keep)} снимков · сводки для карты{' '}
                      {cat.include_edges ? 'вкл' : 'выкл'} · учётные данные{' '}
                      {cat.include_auth ? 'вкл' : 'выкл'}
                    </>
                  )}
                </span>
              </div>
              <div className="kv-row">
                <span className="k">Подключён к карте</span>
                <span className="v">{cat.attached ? <code>{cat.attached}</code> : 'нет'}</span>
              </div>
              <div className="kv-row">
                <span className="k">Расписание</span>
                <span className="v">
                  {schedulePausedByEnv ? (
                    <>в настройках включено, но на сервере копирование выключено</>
                  ) : dirty ? (
                    <>есть несохранённые изменения</>
                  ) : savedSched.enabled ? (
                    <>
                      <strong>включено</strong>, ежедневно {formatLocalTime(savedSched)}
                    </>
                  ) : (
                    <strong>выключено</strong>
                  )}
                </span>
              </div>
              <div className="kv-row">
                <span className="k">Следующий запуск</span>
                <span className="v">
                  {scheduleActive && cat.next_run_at
                    ? fmtDate(cat.next_run_at, savedSched.timezone)
                    : '—'}
                </span>
              </div>
            </div>
            {cat.hint ? <p className="hint">{scrubBackupText(cat.hint)}</p> : null}
          </details>
        ) : null}
      </section>

      <section className="card card-compact">
        <h2 className="card-title">Список копий</h2>
        <p className="hint">
          Файлы только на сервере. Время — {tzLabel(savedSched.timezone || sched.timezone || 'Europe/Moscow')}.
        </p>
        {loading && !cat ? (
          <ContentSkeleton label="Загрузка списка…" />
        ) : !cat && loadError ? (
          <EmptyState
            compact
            title={loadError}
            description="Список копий неизвестен — повторите загрузку."
            action={
              <button type="button" className="btn" onClick={() => void load()}>
                Повторить
              </button>
            }
          />
        ) : backups.length === 0 ? (
          <EmptyState
            compact
            title="Пока нет резервных копий"
            description="Создайте снимок вручную или включите расписание ниже."
          />
        ) : (
          <div className="table-wrap">
            <table className="auth-fails-table">
              <thead>
                <tr>
                  <th scope="col">Имя</th>
                  <th scope="col">Создан</th>
                  <th scope="col">Источник</th>
                  <th scope="col">Размер</th>
                  <th scope="col" title="Снимок пользователей и сессий, не таблицы трафика">
                    Учётные данные
                  </th>
                  <th scope="col">Состояние</th>
                  <th scope="col">Действия</th>
                </tr>
              </thead>
              <tbody>
                {backups.map((b) => {
                  const rowBusy = busyName === b.name;
                  const sourceLabel =
                    b.source === 'manual'
                      ? 'вручную'
                      : b.source === 'schedule'
                        ? 'по расписанию'
                        : '—';
                  return (
                    <tr key={b.name}>
                      <td>
                        <code>{b.name}</code>{' '}
                        <button
                          type="button"
                          className="btn ghost sm"
                          disabled={rowBusy}
                          onClick={() => void copySnapshotName(b.name)}
                        >
                          Копировать
                        </button>
                      </td>
                      <td>
                        {b.created_at
                          ? fmtDate(b.created_at, savedSched.timezone || sched.timezone, {
                              zoneName: false,
                            })
                          : '—'}
                      </td>
                      <td>{sourceLabel}</td>
                      <td>{fmtBytes(b.size_bytes || 0)}</td>
                      <td>{b.has_auth ? 'да' : 'нет'}</td>
                      <td>{formatAttachState(!!b.attached)}</td>
                      <td>
                        <div className="backup-row-actions">
                          {b.attached ? (
                            <button
                              type="button"
                              className="btn"
                              disabled={rowBusy}
                              onClick={() => {
                                setDeleteTyped('');
                                setPending({ kind: 'detach', entry: b });
                              }}
                            >
                              Отключить
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn primary"
                              disabled={rowBusy}
                              onClick={() => requestAttach(b)}
                            >
                              Подключить
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn danger ghost"
                            disabled={rowBusy || !!b.attached}
                            onClick={() => {
                              if (b.attached) return;
                              setDeleteTyped('');
                              setPending({ kind: 'delete', entry: b });
                            }}
                            aria-describedby={b.attached ? `del-reason-${b.name}` : undefined}
                          >
                            Удалить
                          </button>
                          {b.attached ? (
                            <span className="field-hint" id={`del-reason-${b.name}`}>
                              Сначала отключите
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card card-compact">
        <div className="backup-card-head">
          <h2 className="card-title">Расписание и политика</h2>
          <span
            className={`profile-badge backup-sched-badge${
              dirty || schedulePausedByEnv ? ' is-warn' : savedSched.enabled ? ' is-on' : ''
            }`}
            title={
              dirty
                ? 'Изменения ещё не сохранены'
                : schedulePausedByEnv
                  ? 'BACKUP_ENABLED=0 блокирует создание'
                  : savedSched.enabled
                    ? 'Копирование по расписанию включено'
                    : 'Копирование по расписанию выключено'
            }
          >
            {dirty
              ? 'не сохранено'
              : schedulePausedByEnv
                ? 'пауза на сервере'
                : savedSched.enabled
                  ? 'расписание вкл'
                  : 'расписание выкл'}
          </span>
        </div>
        <p className="hint">
          Ежедневный снимок в выбранном поясе — рядом с ручным «Создать копию». В этом же поясе
          «Следующий запуск» и время в списке.
        </p>
        {loading && !cat ? <ContentSkeleton label="Загрузка расписания…" /> : null}
        {!loading && !cat && loadError ? (
          <EmptyState
            compact
            title="Расписание недоступно"
            description="Пока список копий не загружен, правки расписания отключены — иначе можно перезаписать настройки сервера значениями по умолчанию."
            action={
              <button type="button" className="btn" onClick={() => void load()}>
                Повторить
              </button>
            }
          />
        ) : null}
        {cat ? (
          <>
        {schedulePausedByEnv ? (
          <p className="backup-banner" role="status">
            Расписание в UI включено, но сервер не создаёт снимки, пока не снимут паузу{' '}
            <code>BACKUP_ENABLED</code>. Сохранить правки можно; они заработают после включения.
          </p>
        ) : null}
        <p className="hint" style={{ marginTop: 8 }}>
          {dirty ? (
            <>Есть несохранённые правки: нажмите «Сохранить», чтобы применить.</>
          ) : savedSched.updated_at ? (
            <>
              Применено: {fmtDate(savedSched.updated_at, savedSched.timezone)}
              {savedSched.enabled
                ? `, ${formatLocalTime(savedSched)}, хранить ${fmtNumber(savedSched.keep)}`
                : ', автоматическое копирование выключено'}
            </>
          ) : (
            <>Из этого экрана ещё не сохраняли: действуют настройки сервера по умолчанию.</>
          )}
        </p>
        <div className="kv-grid cols-2" style={{ marginTop: 12 }}>
          <div className="kv-row">
            <span className="k" id={schedEnabledLabelId}>
              По расписанию
            </span>
            <span className="v">
              <label className="toggle" style={{ margin: 0 }}>
                <input
                  type="checkbox"
                  checked={!!sched.enabled}
                  aria-labelledby={schedEnabledLabelId}
                  onChange={(e) => setSched((s) => ({ ...s, enabled: e.target.checked }))}
                />
                <span aria-hidden="true">{sched.enabled ? 'вкл' : 'выкл'}</span>
              </label>
            </span>
          </div>
          <div className="kv-row">
            <span className="k" id={schedTimeLabelId}>
              Время
            </span>
            <span className="v">
              <span className="backup-time-selects">
                <select
                  aria-labelledby={schedTimeLabelId}
                  aria-label="Час"
                  value={sched.hour ?? 0}
                  onChange={(e) =>
                    setSched((s) => ({
                      ...s,
                      hour: Math.min(23, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                >
                  {HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {pad2(h)}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true">:</span>
                <select
                  aria-label="Минута"
                  value={sched.minute ?? 0}
                  onChange={(e) =>
                    setSched((s) => ({
                      ...s,
                      minute: Math.min(59, Math.max(0, Number(e.target.value) || 0)),
                    }))
                  }
                >
                  {MINUTE_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {pad2(m)}
                    </option>
                  ))}
                </select>
              </span>
            </span>
          </div>
          <div className="kv-row">
            <span className="k">Часовой пояс</span>
            <span className="v">
              {tzCustom ? (
                <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    style={{ minWidth: 200 }}
                    value={sched.timezone || ''}
                    onChange={(e) => setSched((s) => ({ ...s, timezone: e.target.value }))}
                    placeholder="напр. Asia/Tomsk"
                    aria-label="Часовой пояс"
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setTzCustom(false);
                      setSched((s) => ({ ...s, timezone: 'Europe/Moscow' }));
                    }}
                  >
                    Из списка
                  </button>
                </span>
              ) : (
                <select
                  value={sched.timezone || 'Europe/Moscow'}
                  aria-label="Часовой пояс"
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v === '__custom__') {
                      setTzCustom(true);
                      return;
                    }
                    setSched((s) => ({ ...s, timezone: v }));
                  }}
                >
                  {TZ_PRESETS.map((tz) => (
                    <option key={tz.id} value={tz.id}>
                      {tzLabel(tz.id, tz.name)}
                    </option>
                  ))}
                  <option value="__custom__">Другой…</option>
                </select>
              )}
            </span>
          </div>
          <div className="kv-row">
            <span className="k" id={schedKeepLabelId}>
              Хранить снимков
            </span>
            <span className="v">
              <input
                type="number"
                min={1}
                max={90}
                value={sched.keep ?? 7}
                aria-labelledby={schedKeepLabelId}
                onChange={(e) =>
                  setSched((s) => ({
                    ...s,
                    keep: Math.min(90, Math.max(1, Number(e.target.value) || 1)),
                  }))
                }
              />
              <span className="backup-keep-suffix">снимков</span>
            </span>
          </div>
          <div className="kv-row">
            <span className="k" id={schedEdgesLabelId}>
              Сводки для карты
            </span>
            <span className="v">
              <label className="toggle" style={{ margin: 0 }}>
                <input
                  type="checkbox"
                  checked={!!sched.include_edges}
                  aria-labelledby={schedEdgesLabelId}
                  onChange={(e) => setSched((s) => ({ ...s, include_edges: e.target.checked }))}
                />
                <span aria-hidden="true">{sched.include_edges ? 'вкл' : 'выкл'}</span>
              </label>
              <span className="field-hint">Дуги и связи карты, не сырые логи</span>
            </span>
          </div>
          <div className="kv-row">
            <span className="k" id={schedAuthLabelId}>
              Учётные данные
            </span>
            <span className="v">
              <label className="toggle" style={{ margin: 0 }}>
                <input
                  type="checkbox"
                  checked={!!sched.include_auth}
                  aria-labelledby={schedAuthLabelId}
                  onChange={(e) => setSched((s) => ({ ...s, include_auth: e.target.checked }))}
                />
                <span aria-hidden="true">{sched.include_auth ? 'вкл' : 'выкл'}</span>
              </label>
              <span className="field-hint">Пользователи и сессии, не таблицы трафика</span>
            </span>
          </div>
          <div className="kv-row">
            <span className="k">Последний запуск</span>
            <span className="v">
              {sched.last_run_at
                ? fmtDate(sched.last_run_at, savedSched.timezone || sched.timezone, {
                    zoneName: false,
                  })
                : sched.last_run_date
                  ? sched.last_run_date
                  : '—'}
            </span>
          </div>
        </div>
        <div className="backup-card-actions">
          <button
            type="button"
            className={dirty ? 'btn primary' : 'btn'}
            disabled={savingSchedule || !dirty}
            title="Ctrl+S"
            onClick={() => void saveSchedule()}
          >
            {savingSchedule ? 'Сохранение…' : 'Сохранить'}
          </button>
          {dirty ? (
            <button
              type="button"
              className="btn"
              disabled={savingSchedule}
              onClick={() => {
                setSched(savedSched);
                setTzCustom(!TZ_PRESETS.some((z) => z.id === (savedSched.timezone || '')));
              }}
            >
              Отменить
            </button>
          ) : null}
        </div>
          </>
        ) : null}
      </section>

      <details className="card card-compact backup-history">
        <summary className="backup-history-summary">
          История операций{' '}
          <span className="hint">
            последние 50 · {tzLabel(savedSched.timezone || sched.timezone || 'Europe/Moscow')}
          </span>
        </summary>
        {!visibleHistory.length ? (
          <EmptyState
            compact
            title="Событий пока нет"
            description="Здесь появятся создание, подключение, удаление копий и изменения расписания."
          />
        ) : (
          <div className="table-wrap">
            <table className="auth-fails-table">
              <thead>
                <tr>
                  <th scope="col">Время</th>
                  <th scope="col">Кто</th>
                  <th scope="col">Действие</th>
                  <th scope="col">Цель</th>
                  <th scope="col">Статус</th>
                  <th scope="col">Сообщение</th>
                </tr>
              </thead>
              <tbody>
                {visibleHistory.map((item, idx) => (
                  <tr key={`${item.timestamp || 't'}-${item.action || 'a'}-${idx}`}>
                    <td>
                      {fmtDate(item.timestamp, savedSched.timezone || sched.timezone, {
                        zoneName: false,
                      })}
                    </td>
                    <td>{item.actor || 'система'}</td>
                    <td title={item.action || undefined}>{auditActionLabel(item.action)}</td>
                    <td>{item.target || '—'}</td>
                    <td>{formatDRStatus(item.status)}</td>
                    <td>{scrubBackupText(formatDRMessage(item))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>

      <BackupConfirmDialog
        open={!!pending && !!confirmMeta}
        title={confirmMeta?.title || ''}
        message={confirmMeta?.message || ''}
        confirmLabel={confirmMeta?.confirmLabel || 'Подтвердить'}
        danger={pending?.kind === 'delete'}
        busy={confirmBusy}
        requireConfirm={pending?.kind === 'delete' ? !!deleteCopy?.requireConfirm : false}
        confirmToken={deleteCopy?.confirmToken || ''}
        snapshotName={deleteCopy?.snapshotName || ''}
        typedName={deleteTyped}
        onTypedNameChange={setDeleteTyped}
        onCancel={() => {
          if (confirmBusy) return;
          setPending(null);
          setDeleteTyped('');
        }}
        onConfirm={() => {
          void runPending();
        }}
      />
    </div>
  );
}

function BackupConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  danger,
  busy,
  requireConfirm,
  confirmToken,
  snapshotName,
  typedName,
  onTypedNameChange,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  busy: boolean;
  requireConfirm?: boolean;
  confirmToken?: string;
  snapshotName?: string;
  typedName: string;
  onTypedNameChange: (v: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const titleId = useId();
  const bodyId = useId();
  const ref = useDialogDismiss<HTMLFormElement>(open, busy, onCancel);
  if (!open) return null;
  const token = (confirmToken || '').trim();
  const confirmOk = !requireConfirm || typedName.trim() === token;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!confirmOk || busy) return;
    onConfirm();
  }

  return (
    <div
      className="modal-backdrop show"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <form
        ref={ref}
        className="modal security-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId}>{title}</h3>
        <p id={bodyId} className="hint">
          {message}
        </p>
        {requireConfirm && token ? (
          <div className="field backup-delete-confirm">
            {snapshotName ? (
              <p className="hint backup-delete-snapshot">
                Снимок: <code>{snapshotName}</code>{' '}
                <button
                  type="button"
                  className="btn ghost sm"
                  disabled={busy}
                  onClick={() => {
                    void navigator.clipboard?.writeText(snapshotName);
                  }}
                >
                  Скопировать имя
                </button>
              </p>
            ) : null}
            <label htmlFor="backup-delete-token">
              Введите <code>{token}</code> для подтверждения
            </label>
            <input
              id="backup-delete-token"
              value={typedName}
              autoComplete="off"
              data-autofocus=""
              onChange={(e) => onTypedNameChange(e.target.value)}
            />
          </div>
        ) : null}
        <div className="modal-actions">
          <button type="button" className="btn" disabled={busy} onClick={onCancel}>
            Отмена
          </button>
          <button
            type="submit"
            className={danger ? 'btn danger' : 'btn primary'}
            disabled={busy || !confirmOk}
            data-autofocus={requireConfirm ? undefined : ''}
          >
            {busy ? 'Секунду…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
