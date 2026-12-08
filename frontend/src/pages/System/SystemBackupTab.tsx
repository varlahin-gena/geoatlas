import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { useToast } from '@/components/Toast';
import { auditActionLabel, formatDRMessage } from '@/lib/auditFormat';
import { fmtDate, fmtNumber } from '@/lib/format';
import { usePolling } from '@/lib/usePolling';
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

function formatBackupState(state?: string): string {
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

function formatBackupMessage(message?: string, state?: string): string {
  const m = (message || '').trim();
  if (!m) return (state || '').toLowerCase() === 'idle' ? 'Не запускался' : 'н/д';
  const map: Record<string, string> = {
    'not started': 'Не запускался',
    starting: 'запуск…',
    unavailable: 'недоступно',
  };
  return scrubBackupText(map[m.toLowerCase()] || m);
}

function formatDRStatus(status?: string): string {
  switch ((status || '').toLowerCase()) {
    case 'ok':
    case 'success':
    case 'succeeded':
      return 'успех';
    case 'failed':
    case 'error':
      return 'ошибка';
    case 'running':
      return 'выполняется';
    default:
      return status || 'н/д';
  }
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

export function SystemBackupTab() {
  const { toast } = useToast();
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

  const load = useCallback(async () => {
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
    } catch (e) {
      const msg = linkErrorMessage(e, 'Не удалось загрузить список копий');
      setLoadError(msg);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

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

  const scheduleActive =
    !!cat?.enabled && !!cat?.dir_ready && !!savedSched.enabled && !dirty;
  const schedulePausedByEnv = !!savedSched.enabled && cat?.enabled === false;

  const create = async () => {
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

  const attach = async (b: BackupEntry) => {
    if (
      !confirm(
        `Подключить «${b.name}» для просмотра на карте?\n\n` +
          `Копия откроется отдельно от живых данных: приём логов не затронется. ` +
          `На карте выберите источник «Резервная копия».`,
      )
    ) {
      return;
    }
    setBusyName(b.name);
    try {
      await attachBackup(b.name);
      toast('Подключение запущено', 'success');
      await load();
    } catch (e) {
      toast(linkErrorMessage(e, 'Не удалось подключить'), 'error');
    } finally {
      setBusyName(null);
    }
  };

  const detach = async (b: BackupEntry) => {
    if (
      !confirm(
        `Отключить «${b.name}»?\n\nВременные таблицы копии будут удалены. Живые данные и файлы резервной копии на диске останутся.`,
      )
    ) {
      return;
    }
    setBusyName(b.name);
    try {
      await detachBackup(b.name);
      toast('Отключение запущено', 'success');
      await load();
    } catch (e) {
      toast(linkErrorMessage(e, 'Не удалось отключить'), 'error');
    } finally {
      setBusyName(null);
    }
  };

  const remove = async (b: BackupEntry) => {
    if (b.attached) {
      toast('Сначала отключите копию', 'error');
      return;
    }
    if (!confirm(`Удалить резервную копию «${b.name}» с диска? Это необратимо.`)) {
      return;
    }
    setBusyName(b.name);
    try {
      await deleteBackup(b.name);
      toast('Резервная копия удалена', 'success');
      await load();
    } catch (e) {
      toast(linkErrorMessage(e, 'Не удалось удалить'), 'error');
    } finally {
      setBusyName(null);
    }
  };

  const status = cat?.status;
  const running = status?.state === 'running' || creating || busyName !== null;
  const backups: BackupEntry[] = cat?.backups || [];
  const timeValue = `${pad2(sched.hour ?? 0)}:${pad2(sched.minute ?? 0)}`;

  return (
    <div className="tab-panel active" role="tabpanel">
      <section className="card card-compact">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <h3 className="card-title" style={{ margin: 0 }}>
            Резервное копирование
          </h3>
          <button
            type="button"
            className="btn primary"
            disabled={running || cat?.enabled === false || cat?.dir_ready === false}
            onClick={() => void create()}
          >
            {status?.state === 'running' || creating ? 'Выполняется…' : 'Создать копию'}
          </button>
        </div>
        <p className="hint">
          «Подключить» открывает резервную копию на карте отдельно от живых данных.
        </p>
        <p className="hint">Полное восстановление выполняется на сервере, не из этого экрана.</p>
        <details className="details-toggle">
          <summary>Команды на сервере</summary>
          <p className="hint">
            <code>./scripts/restore-clickhouse.sh &lt;name&gt;</code>. Отключить копирование:{' '}
            <code>BACKUP_ENABLED=0</code>. При включённом расписании внешний cron{' '}
            <code>scripts/backup-clickhouse.sh</code> не обязателен.
          </p>
        </details>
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
          <div className="kv-grid cols-2">
            <div className="kv-row">
              <span className="k">Статус</span>
              <span className="v">
                {formatBackupState(
                  typeof status?.state === 'string' ? status.state : undefined,
                )}
                {status?.name ? `, ${String(status.name)}` : ''}
              </span>
            </div>
            <div className="kv-row">
              <span className="k">Сообщение</span>
              <span className="v">
                {formatBackupMessage(
                  typeof status?.message === 'string' ? status.message : undefined,
                  typeof status?.state === 'string' ? status.state : undefined,
                )}
              </span>
            </div>
            <div className="kv-row">
              <span className="k">Каталог</span>
              <span className="v">{cat.dir_ready ? 'готов' : 'не смонтирован'}</span>
            </div>
            <div className="kv-row">
              <span className="k">Политика</span>
              <span className="v">
                хранить {fmtNumber(cat.keep)}, сводки карты{' '}
                {cat.include_edges ? 'да' : 'нет'}, учётные данные{' '}
                {cat.include_auth ? 'да' : 'нет'}
              </span>
            </div>
            <div className="kv-row">
              <span className="k">Подключён</span>
              <span className="v">{cat.attached ? <code>{cat.attached}</code> : 'нет'}</span>
            </div>
            <div className="kv-row">
              <span className="k">Расписание</span>
              <span className="v">
                {schedulePausedByEnv ? (
                  <>в настройках включено, но на сервере <code>BACKUP_ENABLED=0</code></>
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
                  : 'н/д'}
              </span>
            </div>
          </div>
        ) : null}
        {cat?.hint ? <p className="hint">{scrubBackupText(cat.hint)}</p> : null}
      </section>

      <section className="card card-compact">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <h3 className="card-title" style={{ margin: 0 }}>
            Расписание и политика
          </h3>
          <span
            className="profile-badge"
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
          Ежедневное копирование в выбранном поясе: в нём же «Следующий запуск» и «Последний запуск».
        </p>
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
            <>Из UI ещё не сохраняли: действуют настройки сервера по умолчанию.</>
          )}
        </p>
        <div className="kv-grid cols-2" style={{ marginTop: 12 }}>
          <div className="kv-row">
            <span className="k">По расписанию</span>
            <span className="v">
              <label className="toggle" style={{ margin: 0 }}>
                <input
                  type="checkbox"
                  checked={!!sched.enabled}
                  onChange={(e) => setSched((s) => ({ ...s, enabled: e.target.checked }))}
                />
                <span>{sched.enabled ? 'вкл' : 'выкл'}</span>
              </label>
            </span>
          </div>
          <div className="kv-row">
            <span className="k">Время</span>
            <span className="v">
              <input
                type="time"
                value={timeValue}
                onChange={(e) => {
                  const [hh, mm] = (e.target.value || '02:30').split(':');
                  setSched((s) => ({
                    ...s,
                    hour: Math.min(23, Math.max(0, Number(hh) || 0)),
                    minute: Math.min(59, Math.max(0, Number(mm) || 0)),
                  }));
                }}
              />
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
                    placeholder="IANA, напр. Asia/Tomsk"
                    aria-label="Часовой пояс IANA"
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
                  <option value="__custom__">Другой (IANA)…</option>
                </select>
              )}
            </span>
          </div>
          <div className="kv-row">
            <span className="k">Хранить снимков</span>
            <span className="v">
              <input
                type="number"
                min={1}
                max={90}
                value={sched.keep ?? 7}
                onChange={(e) =>
                  setSched((s) => ({ ...s, keep: Math.min(90, Math.max(1, Number(e.target.value) || 1)) }))
                }
                aria-label="Сколько последних снимков хранить"
              />
            </span>
          </div>
          <div className="kv-row">
            <span className="k">Сводки для карты</span>
            <span className="v">
              <label className="toggle" style={{ margin: 0 }}>
                <input
                  type="checkbox"
                  checked={!!sched.include_edges}
                  onChange={(e) => setSched((s) => ({ ...s, include_edges: e.target.checked }))}
                />
                <span>{sched.include_edges ? 'включить' : 'не включать'}</span>
              </label>
            </span>
          </div>
          <div className="kv-row">
            <span className="k">Учётные данные</span>
            <span className="v">
              <label className="toggle" style={{ margin: 0 }}>
                <input
                  type="checkbox"
                  checked={!!sched.include_auth}
                  onChange={(e) => setSched((s) => ({ ...s, include_auth: e.target.checked }))}
                />
                <span>{sched.include_auth ? 'включить' : 'не включать'}</span>
              </label>
            </span>
          </div>
          <div className="kv-row">
            <span className="k">Последний запуск</span>
            <span className="v">
              {sched.last_run_at
                ? fmtDate(sched.last_run_at, savedSched.timezone || sched.timezone)
                : 'н/д'}
              {sched.last_run_date ? ` (${sched.last_run_date})` : ''}
            </span>
          </div>
        </div>
        <div style={{ marginTop: 12, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={dirty ? 'btn primary' : 'btn'}
            disabled={savingSchedule || cat?.enabled === false || !dirty}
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
      </section>

      <section className="card card-compact">
        <h3 className="card-title">Список копий</h3>
        <p className="hint">
          Время в поясе расписания (<code>{savedSched.timezone || sched.timezone || 'UTC'}</code>).
          «Учётные данные»: пользователи и сессии, не логи трафика.
        </p>
        {backups.length === 0 ? (
          <EmptyState
            compact
            title="Пока нет резервных копий"
            description="Создайте снимок вручную или включите расписание выше."
          />
        ) : (
          <div className="table-wrap">
            <table className="auth-fails-table">
              <thead>
                <tr>
                  <th scope="col">Имя</th>
                  <th
                    scope="col"
                    title={`Время в поясе расписания ${savedSched.timezone || sched.timezone || 'UTC'}`}
                  >
                    Создан
                  </th>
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
                  const rowBusy = running;
                  const sourceLabel =
                    b.source === 'manual'
                      ? 'вручную'
                      : b.source === 'schedule'
                        ? 'по расписанию'
                        : 'н/д';
                  return (
                    <tr key={b.name}>
                      <td>
                        <code>{b.name}</code>
                      </td>
                      <td>
                        {b.created_at
                          ? fmtDate(b.created_at, savedSched.timezone || sched.timezone)
                          : 'н/д'}
                      </td>
                      <td>{sourceLabel}</td>
                      <td>{fmtBytes(b.size_bytes || 0)}</td>
                      <td>{b.has_auth ? 'да' : 'нет'}</td>
                      <td>{b.attached ? 'подключён' : 'н/д'}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          {b.attached ? (
                            <button
                              type="button"
                              className="btn"
                              disabled={rowBusy}
                              onClick={() => void detach(b)}
                            >
                              Отключить
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn"
                              disabled={rowBusy}
                              onClick={() => void attach(b)}
                            >
                              Подключить
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn danger"
                            disabled={rowBusy || !!b.attached}
                            onClick={() => void remove(b)}
                            title={b.attached ? 'Сначала отключите' : undefined}
                          >
                            Удалить
                          </button>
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
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <h3 className="card-title" style={{ margin: 0 }}>
            История операций
          </h3>
          <span className="hint">Последние 50 событий</span>
        </div>
        {!history.length ? (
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
                {history.map((item, idx) => (
                  <tr key={`${item.timestamp || 't'}-${item.action || 'a'}-${idx}`}>
                    <td>{fmtDate(item.timestamp, savedSched.timezone || sched.timezone)}</td>
                    <td>{item.actor || 'система'}</td>
                    <td title={item.action || undefined}>{auditActionLabel(item.action)}</td>
                    <td>{item.target || 'н/д'}</td>
                    <td>{formatDRStatus(item.status)}</td>
                    <td>{scrubBackupText(formatDRMessage(item))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
