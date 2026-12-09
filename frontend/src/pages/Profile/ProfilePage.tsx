import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { changePassword } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { roleHintRu, roleLabelRu } from '@/auth/roles';
import { themeLabel, type Theme } from '@/auth/theme';
import { AdminLayout } from '@/components/AdminLayout';
import { AuthPasswordField } from '@/components/AuthPasswordField';
import { useDirtyNavigationGuard } from '@/hooks/useDirtyNavigationGuard';
import {
  MAP_GROUP_BY_KEYS,
  MAP_GROUP_BY_LABELS,
  type MapGroupBy,
} from '@/lib/mapGrouping';
import { PASSWORD_RULE_HINT, validatePasswordClient } from '@/lib/passwordPolicy';
import {
  GROUP_DEFAULT_HINT,
  PASSWORD_LEAVE_WARN,
  PASSWORD_SAVED,
  PROFILE_EMPTY,
  SESSION_END_WARN,
  mapPasswordApiError,
  prefsSaveError,
  profileUsersHref,
  type PasswordErrorField,
} from './profileDisplay';
import '@/styles/auth-form.css';
import './profile.css';

type PrefNote = { tone: 'ok' | 'err'; text: string; undo?: string };

const RULE_ID = 'profile-password-rule';
const WARN_ID = 'profile-session-warn';

export default function ProfilePage() {
  const { user, isAdmin, themePreference, mapGroupBy, setTheme, setMapGroupBy, refresh } =
    useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [newTouched, setNewTouched] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);
  const [apiError, setApiError] = useState<{ field: PasswordErrorField; text: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [pwdBusy, setPwdBusy] = useState(false);
  const [themeBusy, setThemeBusy] = useState(false);
  const [groupBusy, setGroupBusy] = useState(false);
  const [themeNote, setThemeNote] = useState<PrefNote | null>(null);
  const [groupNote, setGroupNote] = useState<PrefNote | null>(null);

  const passwordDirty = currentPassword.length > 0 || newPassword.length > 0 || confirm.length > 0;
  useDirtyNavigationGuard(passwordDirty, PASSWORD_LEAVE_WARN);

  useEffect(() => {
    document.title = 'ГеоАтлас: Профиль';
  }, []);

  const newPasswordHint = useMemo(() => {
    if (!newTouched || !newPassword) return null;
    return validatePasswordClient(newPassword, user?.username);
  }, [newPassword, newTouched, user?.username]);

  const confirmHint = useMemo(() => {
    if (!confirmTouched || !confirm) return null;
    if (newPassword !== confirm) return 'Пароли не совпадают';
    return null;
  }, [confirm, confirmTouched, newPassword]);

  const newApi = apiError?.field === 'new' ? apiError.text : '';
  const currentApi = apiError?.field === 'current' ? apiError.text : '';
  const formApi = apiError?.field === 'form' ? apiError.text : '';
  const newErr = newPasswordHint || newApi;
  const newDescribed = [RULE_ID, newErr ? 'profileNew-error' : ''].filter(Boolean).join(' ');

  function clearPasswordFeedback() {
    setApiError(null);
    setSaved(false);
  }

  async function onSavePassword(e: FormEvent) {
    e.preventDefault();
    setNewTouched(true);
    setConfirmTouched(true);
    setApiError(null);
    setSaved(false);
    if (newPassword !== confirm) return;
    if (validatePasswordClient(newPassword, user?.username)) return;
    setPwdBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      await refresh();
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      setNewTouched(false);
      setConfirmTouched(false);
      setSaved(true);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : err instanceof Error ? err.message : '';
      setApiError(mapPasswordApiError(message));
    } finally {
      setPwdBusy(false);
    }
  }

  async function onThemeChange(next: Theme) {
    if (next === themePreference || themeBusy) return;
    const prev = themePreference;
    setThemeBusy(true);
    setThemeNote(null);
    try {
      await setTheme(next);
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
      await setMapGroupBy(next);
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

  return (
    <AdminLayout title="Профиль" className="ga-profile">
      <div className="profile-page">
        <div className="profile-lead">
          <section className="profile-card" aria-labelledby="profile-password-title">
            <h2 id="profile-password-title" className="profile-card-title">
              Пароль
            </h2>
            <form className="profile-form" onSubmit={onSavePassword}>
              <p id={WARN_ID} className="profile-warn">
                {SESSION_END_WARN}
              </p>
              <p id={RULE_ID} className="profile-rule">
                {PASSWORD_RULE_HINT}
              </p>
              <div className="profile-field-block">
                <AuthPasswordField
                  id="profileCurrent"
                  variant="field"
                  label="Текущий пароль"
                  name="current-password"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  disabled={pwdBusy}
                  ariaInvalid={Boolean(currentApi)}
                  ariaDescribedBy={currentApi ? 'profileCurrent-error' : undefined}
                  onChange={(v) => {
                    setCurrentPassword(v);
                    clearPasswordFeedback();
                  }}
                />
                {currentApi ? (
                  <p id="profileCurrent-error" className="field-error" role="alert">
                    {currentApi}
                  </p>
                ) : null}
              </div>
              <div className="profile-field-block">
                <AuthPasswordField
                  id="profileNew"
                  variant="field"
                  label="Новый пароль"
                  name="new-password"
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  disabled={pwdBusy}
                  ariaInvalid={Boolean(newErr)}
                  ariaDescribedBy={newDescribed}
                  onChange={(v) => {
                    setNewPassword(v);
                    if (!newTouched) setNewTouched(true);
                    clearPasswordFeedback();
                  }}
                  onBlur={() => setNewTouched(true)}
                />
                {newErr ? (
                  <p
                    id="profileNew-error"
                    className="field-error"
                    role={newApi && !newPasswordHint ? 'alert' : undefined}
                  >
                    {newErr}
                  </p>
                ) : null}
              </div>
              <div className="profile-field-block">
                <AuthPasswordField
                  id="profileConfirm"
                  variant="field"
                  label="Повторите новый пароль"
                  name="confirm-password"
                  autoComplete="new-password"
                  required
                  value={confirm}
                  disabled={pwdBusy}
                  ariaInvalid={Boolean(confirmHint)}
                  ariaDescribedBy={confirmHint ? 'profileConfirm-error' : undefined}
                  onChange={(v) => {
                    setConfirm(v);
                    if (!confirmTouched) setConfirmTouched(true);
                    clearPasswordFeedback();
                  }}
                  onBlur={() => setConfirmTouched(true)}
                />
                {confirmHint ? (
                  <p id="profileConfirm-error" className="field-error">
                    {confirmHint}
                  </p>
                ) : null}
              </div>
              <button
                type="submit"
                className="btn primary"
                disabled={
                  pwdBusy ||
                  !currentPassword ||
                  !newPassword ||
                  !confirm ||
                  Boolean(newPasswordHint) ||
                  Boolean(confirmHint)
                }
                aria-busy={pwdBusy}
                aria-describedby={WARN_ID}
              >
                {pwdBusy ? 'Сохранение…' : 'Сменить пароль'}
              </button>
              {saved ? (
                <p className="profile-status" role="status">
                  {PASSWORD_SAVED}
                </p>
              ) : null}
              {formApi ? (
                <p className="profile-status is-error" role="alert">
                  {formApi}
                </p>
              ) : null}
            </form>
          </section>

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
