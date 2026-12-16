import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { roleHintRu, roleLabelRu } from '@/auth/roles';
import { themeLabel, type Theme } from '@/auth/theme';
import { AdminLayout } from '@/components/AdminLayout';
import {
  MAP_GROUP_BY_KEYS,
  MAP_GROUP_BY_LABELS,
  type MapGroupBy,
} from '@/lib/mapGrouping';
import {
  GROUP_DEFAULT_HINT,
  PROFILE_EMPTY,
  prefsSaveError,
  profileUsersHref,
} from './profileDisplay';
import './profile.css';

type PrefNote = { tone: 'ok' | 'err'; text: string; undo?: string };

const PREFS_TIMEOUT_MS = 12_000;

function withPrefsTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`${label}: не удалось сохранить вовремя`));
    }, PREFS_TIMEOUT_MS);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export default function ProfilePage() {
  const { user, isAdmin, themePreference, mapGroupBy, setTheme, setMapGroupBy } = useAuth();
  const [themeBusy, setThemeBusy] = useState(false);
  const [groupBusy, setGroupBusy] = useState(false);
  const [themeNote, setThemeNote] = useState<PrefNote | null>(null);
  const [groupNote, setGroupNote] = useState<PrefNote | null>(null);

  useEffect(() => {
    document.title = 'ГеоАтлас: Профиль';
  }, []);

  async function onThemeChange(next: Theme) {
    if (next === themePreference || themeBusy) return;
    const prev = themePreference;
    setThemeBusy(true);
    setThemeNote(null);
    try {
      await withPrefsTimeout(setTheme(next), 'Тема');
      setThemeNote({ tone: 'ok', text: 'Тема сохранена', undo: prev });
    } catch (err) {
      setThemeNote({ tone: 'err', text: prefsSaveError(err, 'Не удалось сохранить тему') });
    } finally {
      setThemeBusy(false);
    }
  }

  async function onGroupChange(next: MapGroupBy) {
    if (next === mapGroupBy || groupBusy) return;
    const prev = mapGroupBy;
    setGroupBusy(true);
    setGroupNote(null);
    try {
      await withPrefsTimeout(setMapGroupBy(next), 'Группировка');
      setGroupNote({ tone: 'ok', text: 'Группировка сохранена', undo: prev });
    } catch (err) {
      setGroupNote({ tone: 'err', text: prefsSaveError(err, 'Не удалось сохранить группировку') });
    } finally {
      setGroupBusy(false);
    }
  }

  const fio = (user?.full_name || '').trim();
  const username = (user?.username || '').trim();
  const role = user?.role;
  const roleHint = role ? roleHintRu(role) : '';
  const changePasswordHref = `/change-password?next=${encodeURIComponent('/profile')}`;

  return (
    <AdminLayout title="Профиль" className="ga-profile">
      <div className="profile-page">
        <div className="profile-lead">
          <section className="profile-card" aria-labelledby="profile-account-title">
            <h2 id="profile-account-title" className="profile-card-title">
              Учётная запись
            </h2>
            <dl className="profile-kv">
              <div>
                <dt>Логин</dt>
                <dd className="mono">{username || PROFILE_EMPTY}</dd>
              </div>
              <div>
                <dt>ФИО</dt>
                <dd>{fio || PROFILE_EMPTY}</dd>
              </div>
              <div>
                <dt>Роль</dt>
                <dd>
                  <span>{role ? roleLabelRu(role) : PROFILE_EMPTY}</span>
                  {roleHint ? <span className="profile-role-hint">{roleHint}</span> : null}
                </dd>
              </div>
            </dl>
            <p className="profile-note profile-card-foot">
              {isAdmin && username ? (
                <>
                  ФИО меняется в <Link to={profileUsersHref(username)}>Пользователях</Link>.
                </>
              ) : (
                'ФИО меняет администратор в разделе «Пользователи».'
              )}
            </p>
            <p className="profile-password-link">
              <Link to={changePasswordHref}>Сменить пароль…</Link>
              <span className="profile-note"> — остальные сессии (в том числе видеостена) завершатся.</span>
            </p>
          </section>
        </div>

        <section className="profile-quiet" aria-label="Настройки по умолчанию">
          <div className="profile-quiet-block">
            <h2 className="profile-quiet-title">Оформление</h2>
            <p className="profile-note">
              Тема интерфейса для этого пользователя на всех устройствах. Перекрывает тему
              браузера и ОС.
            </p>
            <div
              className="profile-choice-row"
              role="radiogroup"
              aria-label="Тема"
              aria-busy={themeBusy || undefined}
            >
              {(['light', 'dark'] as const).map((t) => (
                <label
                  key={t}
                  className={`profile-choice${themePreference === t ? ' is-active' : ''}`}
                >
                  <input
                    type="radio"
                    name="profile-theme"
                    value={t}
                    checked={themePreference === t}
                    disabled={themeBusy}
                    onChange={() => void onThemeChange(t)}
                  />
                  <span>{themeLabel(t)}</span>
                </label>
              ))}
            </div>
            <PrefStatus
              busy={themeBusy}
              note={themeNote}
              undoLabel={themeNote?.undo ? `Вернуть «${themeLabel(themeNote.undo as Theme)}»` : undefined}
              onUndo={
                themeNote?.undo
                  ? () => void onThemeChange(themeNote.undo as Theme)
                  : undefined
              }
            />
          </div>

          <div className="profile-quiet-block">
            <h2 className="profile-quiet-title">Карта</h2>
            <div className="field profile-group-field">
              <label htmlFor="profileGroupBy">Группировка дуг</label>
              <select
                id="profileGroupBy"
                value={mapGroupBy}
                disabled={groupBusy}
                aria-busy={groupBusy || undefined}
                aria-describedby="profile-group-hint"
                onChange={(e) => void onGroupChange(e.target.value as MapGroupBy)}
              >
                {MAP_GROUP_BY_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {MAP_GROUP_BY_LABELS[k]}
                  </option>
                ))}
              </select>
              <p id="profile-group-hint" className="field-hint">
                {GROUP_DEFAULT_HINT}
              </p>
            </div>
            <PrefStatus
              busy={groupBusy}
              note={groupNote}
              undoLabel={
                groupNote?.undo
                  ? `Вернуть «${MAP_GROUP_BY_LABELS[groupNote.undo as MapGroupBy] || groupNote.undo}»`
                  : undefined
              }
              onUndo={
                groupNote?.undo
                  ? () => void onGroupChange(groupNote.undo as MapGroupBy)
                  : undefined
              }
            />
          </div>
        </section>
      </div>
    </AdminLayout>
  );
}

function PrefStatus({
  busy,
  note,
  undoLabel,
  onUndo,
}: {
  busy: boolean;
  note: PrefNote | null;
  undoLabel?: string;
  onUndo?: () => void;
}) {
  if (busy) {
    return (
      <p className="profile-status is-pending" role="status">
        Сохранение…
      </p>
    );
  }
  if (!note) return null;
  const failed = note.tone === 'err';
  return (
    <p className={`profile-status${failed ? ' is-error' : ''}`} role={failed ? 'alert' : 'status'}>
      <span>{note.text}</span>
      {!failed && undoLabel && onUndo ? (
        <button type="button" className="profile-undo" onClick={onUndo}>
          {undoLabel}
        </button>
      ) : null}
    </p>
  );
}
