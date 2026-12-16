import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  createUser,
  deleteUser,
  listUsers,
  resetUserPassword,
  updateUserEnabled,
  updateUserFullName,
  updateUserRole,
  type UserRow,
} from '@/api/users';
import { useAuth } from '@/auth/AuthContext';
import type { UserRole } from '@/api/types';
import { ROLE_ADMIN, ROLE_OPERATOR } from '@/api/types';
import { ROLE_GLOSS_RU, USER_ROLE_OPTIONS, roleLabelRu } from '@/auth/roles';
import { SettingsLayout } from '@/components/SettingsLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { AuthPasswordField } from '@/components/AuthPasswordField';
import { ReauthField, ReauthModal } from '@/components/ReauthModal';
import { useDialogDismiss } from '@/components/useDialogDismiss';
import { useToast } from '@/components/Toast';
import { PASSWORD_RULE_HINT, validatePasswordClient } from '@/lib/passwordPolicy';
import {
  EMPTY_USERS_COPY,
  FIRST_LOGIN_LABEL,
  LOGIN_HINT,
  NEXT_LOGIN_LABEL,
  SELF_DELETE_HINT,
  SELF_ROW_HINT,
  disableConfirmTitle,
  enableBlockHint,
  fmtUserCreated,
  passwordResetToast,
  roleChangeNeedsConfirm,
  roleConfirmTitle,
  userApiErrorField,
  userApiErrorRu,
  userCreatedToast,
  userFacingError,
  isUsersRowTarget,
  type UserFormField,
} from './usersDisplay';
import './users.css';

/** Directory can take 15–20s on appliance; don't flash false «stuck» at 5s. */
const USERS_TABLE_STUCK_MS = 25_000;

type FieldError = { field: UserFormField; text: string } | null;

function isEnabled(u: UserRow): boolean {
  return u.enabled !== false;
}

function sameUser(a?: string, b?: string): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

function clearField(current: FieldError, field: UserFormField): FieldError {
  return current?.field === field ? null : current;
}

export default function UsersPage() {
  const { user: me, refresh } = useAuth();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const focusUser = (searchParams.get('user') || '').trim();
  const focusRowRef = useRef<HTMLTableRowElement | null>(null);
  const scrolledFor = useRef('');
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<FieldError>(null);
  const [fio, setFio] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(ROLE_OPERATOR);
  const [mustReset, setMustReset] = useState(true);
  const [resetTarget, setResetTarget] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetPass, setResetPass] = useState('');
  const [resetMust, setResetMust] = useState(true);
  const [resetError, setResetError] = useState<FieldError>(null);
  const [reauthPassword, setReauthPassword] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleteReauth, setDeleteReauth] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [enableBusy, setEnableBusy] = useState<string | null>(null);
  const [disablePrompt, setDisablePrompt] = useState<string | null>(null);
  const [disableError, setDisableError] = useState('');
  const [fioBusy, setFioBusy] = useState<string | null>(null);
  const [fioDrafts, setFioDrafts] = useState<Record<string, string>>({});
  const [rolePending, setRolePending] = useState<{ username: string; role: UserRole } | null>(null);
  const [rolePrompt, setRolePrompt] = useState<{
    username: string;
    from: UserRole;
    to: UserRole;
  } | null>(null);
  const [rolePromptError, setRolePromptError] = useState('');
  const [roleError, setRoleError] = useState<{ username: string; text: string } | null>(null);
  const loadSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    try {
      const data = await listUsers();
      if (seq !== loadSeq.current) return;
      const nextUsers = data.users || [];
      setUsers(nextUsers);
      setFioDrafts((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const row of nextUsers) {
          const draft = next[row.username];
          if (draft !== undefined && draft === (row.full_name || '')) {
            delete next[row.username];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setError('');
    } catch (e) {
      if (seq !== loadSeq.current) return;
      setError(userFacingError(e));
    } finally {
      if (seq === loadSeq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'ГеоАтлас: Пользователи';
    void load();
  }, [load]);

  useEffect(() => {
    if (!focusUser || loading) return;
    const key = focusUser.toLowerCase();
    if (scrolledFor.current === key) return;
    const row = focusRowRef.current;
    if (!row) return;
    scrolledFor.current = key;
    row.scrollIntoView({ block: 'center' });
  }, [focusUser, loading, users]);

  const enabledAdminCount = useMemo(
    () => users.filter((u) => u.role === ROLE_ADMIN && isEnabled(u)).length,
    [users],
  );

  function resetCreateForm() {
    setUsername('');
    setPassword('');
    setFio('');
    setRole(ROLE_OPERATOR);
    setMustReset(true);
    setCreateError(null);
  }

  function closeCreate() {
    if (createBusy) return;
    setCreateOpen(false);
    resetCreateForm();
  }

  function closeReset() {
    if (resetBusy) return;
    setResetTarget(null);
    setResetPass('');
    setResetMust(true);
    setReauthPassword('');
    setResetError(null);
  }

  function closeDisable() {
    if (enableBusy) return;
    setDisablePrompt(null);
    setDisableError('');
  }

  function closeRolePrompt() {
    if (rolePending) return;
    setRolePrompt(null);
    setRolePromptError('');
  }

  const createRef = useDialogDismiss<HTMLFormElement>(createOpen, createBusy, closeCreate);
  const resetRef = useDialogDismiss<HTMLFormElement>(!!resetTarget, resetBusy, closeReset);
  const disableRef = useDialogDismiss<HTMLFormElement>(!!disablePrompt, !!enableBusy, closeDisable);
  const rolePromptRef = useDialogDismiss<HTMLFormElement>(!!rolePrompt, !!rolePending, closeRolePrompt);

  function openCreate() {
    resetCreateForm();
    setCreateOpen(true);
  }

  function openReset(name: string) {
    setResetTarget(name);
    setResetPass('');
    setResetMust(true);
    setReauthPassword('');
    setResetError(null);
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!/^[A-Za-z0-9._-]{2,64}$/.test(username)) {
      setCreateError({ field: 'username', text: userApiErrorRu('invalid username') });
      return;
    }
    const policyErr = validatePasswordClient(password, username);
    if (policyErr) {
      setCreateError({ field: 'password', text: policyErr });
      return;
    }
    setCreateBusy(true);
    setCreateError(null);
    try {
      await createUser({
        username,
        password,
        role,
        full_name: fio,
        must_reset_password: mustReset,
      });
      toast(userCreatedToast(username), 'success');
      resetCreateForm();
      setCreateOpen(false);
      void load();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Ошибка';
      const field = userApiErrorField(raw);
      const text = userFacingError(err);
      if (field) setCreateError({ field, text });
      else toast(text, 'error');
    } finally {
      setCreateBusy(false);
    }
  }

  async function onReset(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    const policyErr = validatePasswordClient(resetPass, resetTarget);
    if (policyErr) {
      setResetError({ field: 'password', text: policyErr });
      return;
    }
    const name = resetTarget;
    setResetBusy(true);
    setResetError(null);
    try {
      await resetUserPassword(name, {
        password: resetPass,
        must_reset_password: resetMust,
        current_password: reauthPassword,
      });
      toast(passwordResetToast(name), 'success');
      setResetTarget(null);
      setResetPass('');
      setResetMust(true);
      setReauthPassword('');
      setResetError(null);
      void load();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Ошибка';
      const field = userApiErrorField(raw);
      const text = userFacingError(err);
      if (field === 'password' || field === 'currentPassword') setResetError({ field, text });
      else toast(text, 'error');
    } finally {
      setResetBusy(false);
    }
  }

  function onRoleChange(u: UserRow, next: string) {
    const opt = USER_ROLE_OPTIONS.find((item) => item.value === next);
    if (!opt || opt.value === u.role || rolePending || rolePrompt) return;
    if (u.role === ROLE_ADMIN && opt.value !== ROLE_ADMIN && isEnabled(u) && enabledAdminCount <= 1) {
      setRoleError({
        username: u.username,
        text: 'Должен остаться хотя бы один активный администратор',
      });
      return;
    }
    setRoleError(null);
    if (roleChangeNeedsConfirm(u.role, opt.value, ROLE_ADMIN)) {
      setRolePromptError('');
      setRolePrompt({ username: u.username, from: u.role, to: opt.value });
      return;
    }
    void commitRole(u.username, opt.value);
  }

  async function commitRole(username: string, next: UserRole) {
    setRolePending({ username, role: next });
    setRolePromptError('');
    try {
      await updateUserRole(username, next);
      setUsers((list) =>
        list.map((row) => (row.username === username ? { ...row, role: next } : row)),
      );
      toast(`Роль ${username} обновлена`, 'success');
      setRolePrompt(null);
      void load();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Ошибка';
      const text = userFacingError(err);
      if (rolePrompt?.username === username) {
        setRolePromptError(text);
      } else if (userApiErrorField(raw) === 'role') {
        setRoleError({ username, text });
      } else {
        toast(text, 'error');
      }
      void load();
    } finally {
      setRolePending(null);
    }
  }

  function onToggleEnabled(u: UserRow, next: boolean) {
    const isSelf = sameUser(me?.username, u.username);
    if (!next && isSelf) return;
    if (!next && u.role === ROLE_ADMIN && isEnabled(u) && enabledAdminCount <= 1) return;
    if (!next) {
      setDisableError('');
      setDisablePrompt(u.username);
      return;
    }
    void commitEnabled(u.username, true);
  }

  async function commitEnabled(name: string, next: boolean) {
    setEnableBusy(name);
    setDisableError('');
    try {
      await updateUserEnabled(name, next);
      setUsers((list) => list.map((row) => (row.username === name ? { ...row, enabled: next } : row)));
      toast(next ? `Учётка ${name} включена` : `Учётка ${name} выключена`, 'success');
      setDisablePrompt(null);
      void load();
    } catch (err) {
      const text = userFacingError(err);
      if (!next && disablePrompt === name) setDisableError(text);
      else toast(text, 'error');
      void load();
    } finally {
      setEnableBusy(null);
    }
  }

  function onFioDraft(username: string, value: string, server: string) {
    setFioDrafts((prev) => {
      if (value === server) {
        if (prev[username] === undefined) return prev;
        const next = { ...prev };
        delete next[username];
        return next;
      }
      if (prev[username] === value) return prev;
      return { ...prev, [username]: value };
    });
  }

  async function onFioCommit(u: UserRow) {
    const server = u.full_name || '';
    const value = fioDrafts[u.username] !== undefined ? fioDrafts[u.username] : server;
    if (value === server) {
      setFioDrafts((prev) => {
        if (prev[u.username] === undefined) return prev;
        const next = { ...prev };
        delete next[u.username];
        return next;
      });
      return;
    }
    setFioBusy(u.username);
    try {
      await updateUserFullName(u.username, value);
      setUsers((list) =>
        list.map((row) => (row.username === u.username ? { ...row, full_name: value } : row)),
      );
      setFioDrafts((prev) => {
        const next = { ...prev };
        delete next[u.username];
        return next;
      });
      if (sameUser(me?.username, u.username)) void refresh();
      toast(`ФИО ${u.username} сохранено`, 'success');
      void load();
    } catch (err) {
      toast(userFacingError(err), 'error');
    } finally {
      setFioBusy(null);
    }
  }

  return (
    <SettingsLayout title="Пользователи" plainTitle>
      <div className="page-content-inner narrow">
        <p className="page-lead">
          Учётные записи входа в интерфейс. Выключенная запись не входит в систему; должен остаться
          хотя бы один активный администратор.
        </p>

        <div className="page-actions">
          <button type="button" className="btn primary" onClick={openCreate}>
            Создать
          </button>
        </div>

        <div className="card users-card">
          <details className="users-role-gloss">
            <summary>Что означают роли</summary>
            <p id="users-role-gloss">{ROLE_GLOSS_RU}</p>
          </details>
          <div className="table-wrap">
            <table className="users-table">
              <thead>
                <tr>
                  <th scope="col">ФИО</th>
                  <th scope="col">Логин</th>
                  <th scope="col">Роль</th>
                  <th scope="col">Включена</th>
                  <th scope="col">Создана</th>
                  <th scope="col">
                    <span className="visually-hidden">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading || error ? (
                  <TableLoadRows
                    cols={6}
                    rows={4}
                    loading={loading}
                    error={error || undefined}
                    onRetry={() => void load()}
                    stuckAfterMs={USERS_TABLE_STUCK_MS}
                  />
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty">
                      <EmptyState
                        compact
                        title="Нет пользователей"
                        description={EMPTY_USERS_COPY}
                        action={
                          <button type="button" className="btn primary" onClick={openCreate}>
                            Создать пользователя
                          </button>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isSelf = sameUser(me?.username, u.username);
                    const enabled = isEnabled(u);
                    const lastActiveAdmin = u.role === ROLE_ADMIN && enabled && enabledAdminCount <= 1;
                    const blockHint = enableBlockHint(isSelf, lastActiveAdmin);
                    const shownRole =
                      rolePending?.username === u.username ? rolePending.role : u.role;
                    const roleBusy = rolePending?.username === u.username;
                    const serverFio = u.full_name || '';
                    const fioValue =
                      fioDrafts[u.username] !== undefined ? fioDrafts[u.username] : serverFio;
                    const fioDirty = fioValue !== serverFio;
                    const fioSaving = fioBusy === u.username;
                    const targeted = isUsersRowTarget(focusUser, u.username);
                    const rowClass =
                      [enabled ? '' : 'users-row-disabled', targeted ? 'users-row-target' : '']
                        .filter(Boolean)
                        .join(' ') || undefined;
                    return (
                      <tr
                        key={u.username}
                        ref={targeted ? focusRowRef : undefined}
                        className={rowClass}
                      >
                        <td data-label="ФИО">
                          <div className="users-fio-cell">
                            <input
                              className="users-fio-input"
                              value={fioValue}
                              maxLength={200}
                              placeholder="ФИО"
                              aria-label={`ФИО ${u.username}`}
                              aria-busy={fioSaving || undefined}
                              readOnly={fioSaving}
                              onChange={(e) => onFioDraft(u.username, e.target.value, serverFio)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && fioDirty && !fioSaving) {
                                  e.preventDefault();
                                  void onFioCommit(u);
                                }
                              }}
                            />
                            {fioSaving ? (
                              <span className="users-save-status" role="status">
                                Сохранение…
                              </span>
                            ) : fioDirty ? (
                              <button
                                type="button"
                                className="btn ghost users-fio-save"
                                onClick={() => void onFioCommit(u)}
                              >
                                Сохранить
                              </button>
                            ) : null}
                          </div>
                        </td>
                        <td data-label="Логин">
                          <span className="users-login-cell">
                            <b title={u.username}>{u.username}</b>
                            {isSelf || u.must_reset_password ? (
                              <span className="users-login-badges">
                                {isSelf ? <span className="badge">Вы</span> : null}
                                {u.must_reset_password ? (
                                  <span className="badge reset">смена при входе</span>
                                ) : null}
                              </span>
                            ) : null}
                            {isSelf ? (
                              <span id={`users-self-hint-${u.username}`} className="users-block-hint">
                                {SELF_ROW_HINT}
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td data-label="Роль">
                          <div className="users-role-cell">
                            <select
                              disabled={isSelf || rolePending !== null || rolePrompt !== null}
                              value={shownRole}
                              aria-label={`Роль ${u.username}`}
                              aria-busy={roleBusy || undefined}
                              aria-describedby={
                                isSelf
                                  ? `users-role-gloss users-self-hint-${u.username}`
                                  : 'users-role-gloss'
                              }
                              onChange={(e) => onRoleChange(u, e.target.value)}
                            >
                              {USER_ROLE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {roleBusy ? (
                              <span className="users-save-status" role="status">
                                Сохранение…
                              </span>
                            ) : null}
                            {roleError?.username === u.username ? (
                              <span className="field-error" role="alert">
                                {roleError.text}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td data-label="Включена">
                          <div className="users-enable-cell">
                            <div className="users-enable-line">
                              <label className="users-switch">
                                <input
                                  type="checkbox"
                                  role="switch"
                                  checked={enabled}
                                  disabled={
                                    enableBusy === u.username ||
                                    isSelf ||
                                    (enabled && !!blockHint)
                                  }
                                  aria-label={
                                    enabled ? `Выключить ${u.username}` : `Включить ${u.username}`
                                  }
                                  aria-describedby={
                                    isSelf
                                      ? `users-self-hint-${u.username}`
                                      : blockHint
                                        ? `enable-hint-${u.username}`
                                        : undefined
                                  }
                                  onChange={(e) => onToggleEnabled(u, e.target.checked)}
                                />
                                <span className="users-switch-ui" aria-hidden="true" />
                              </label>
                              <span
                                className={`users-enable-label${enabled ? '' : ' is-off'}`}
                              >
                                {enabled ? 'Входит' : 'Не входит'}
                              </span>
                            </div>
                            {blockHint ? (
                              <span id={`enable-hint-${u.username}`} className="users-block-hint">
                                {blockHint}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td data-label="Создана" className="users-date">
                          {fmtUserCreated(u.created_at)}
                        </td>
                        <td className="actions">
                          <div className="users-row-actions">
                            <button
                              type="button"
                              className="btn ghost users-reset-btn"
                              onClick={() => openReset(u.username)}
                            >
                              Сбросить пароль
                            </button>
                            <button
                              type="button"
                              className="btn ghost danger"
                              disabled={isSelf}
                              title={isSelf ? SELF_DELETE_HINT : undefined}
                              aria-label={
                                isSelf
                                  ? `${SELF_DELETE_HINT} (${u.username})`
                                  : `Удалить ${u.username}`
                              }
                              onClick={() => {
                                setDeleteError('');
                                setDeleteReauth('');
                                setDeleteTarget(u.username);
                              }}
                            >
                              Удалить
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {createOpen ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeCreate();
          }}
        >
          <form
            ref={createRef}
            className="modal users-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-user-title"
            onSubmit={(e) => void onCreate(e)}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="create-user-title">Создать учётную запись</h3>
            <div className="field">
              <label htmlFor="cFio">ФИО</label>
              <input
                id="cFio"
                maxLength={200}
                value={fio}
                autoFocus
                data-autofocus=""
                onChange={(e) => setFio(e.target.value)}
                placeholder="Иванов Иван Иванович"
                disabled={createBusy}
              />
            </div>
            <div className="field">
              <label htmlFor="cUser">Логин</label>
              <input
                id="cUser"
                required
                aria-invalid={createError?.field === 'username' || undefined}
                aria-describedby={
                  createError?.field === 'username' ? 'cUser-error' : 'cUser-hint'
                }
                value={username}
                disabled={createBusy}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setCreateError((err) => clearField(err, 'username'));
                }}
              />
              <span id="cUser-hint" className="field-hint">
                {LOGIN_HINT}
              </span>
              {createError?.field === 'username' ? (
                <span id="cUser-error" className="field-error" role="alert">
                  {createError.text}
                </span>
              ) : null}
            </div>
            <AuthPasswordField
              id="cPass"
              label="Пароль"
              variant="field"
              required
              autoComplete="new-password"
              ariaInvalid={createError?.field === 'password'}
              ariaDescribedBy={createError?.field === 'password' ? 'cPass-error' : 'cPass-hint'}
              value={password}
              disabled={createBusy}
              onChange={(value) => {
                setPassword(value);
                setCreateError((err) => clearField(err, 'password'));
              }}
            />
            <span id="cPass-hint" className="field-hint">
              {PASSWORD_RULE_HINT}
            </span>
            {createError?.field === 'password' ? (
              <span id="cPass-error" className="field-error" role="alert">
                {createError.text}
              </span>
            ) : null}
            <div className="field">
              <label htmlFor="cRole">Роль</label>
              <select
                id="cRole"
                value={role}
                disabled={createBusy}
                aria-describedby="create-role-gloss"
                aria-invalid={createError?.field === 'role' || undefined}
                onChange={(e) => {
                  setRole(e.target.value as UserRole);
                  setCreateError((err) => clearField(err, 'role'));
                }}
              >
                {USER_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <span id="create-role-gloss" className="field-hint">
                {USER_ROLE_OPTIONS.find((opt) => opt.value === role)?.hint ?? ''}
              </span>
              {createError?.field === 'role' ? (
                <span className="field-error" role="alert">
                  {createError.text}
                </span>
              ) : null}
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={mustReset}
                disabled={createBusy}
                onChange={(e) => setMustReset(e.target.checked)}
              />
              <span>{FIRST_LOGIN_LABEL}</span>
            </label>
            <div className="modal-actions">
              <button type="button" className="btn" disabled={createBusy} onClick={closeCreate}>
                Отмена
              </button>
              <button type="submit" className="btn primary" disabled={createBusy}>
                {createBusy ? 'Создание…' : 'Создать'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {resetTarget ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeReset();
          }}
        >
          <form
            ref={resetRef}
            className="modal users-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-user-title"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void onReset(e)}
          >
            <h3 id="reset-user-title">
              Сброс пароля: <span>{resetTarget}</span>
            </h3>
            <AuthPasswordField
              id="rPass"
              label="Новый пароль"
              variant="field"
              required
              autoComplete="new-password"
              ariaInvalid={resetError?.field === 'password'}
              ariaDescribedBy={resetError?.field === 'password' ? 'rPass-error' : 'rPass-hint'}
              value={resetPass}
              disabled={resetBusy}
              onChange={(value) => {
                setResetPass(value);
                setResetError((err) => clearField(err, 'password'));
              }}
            />
            <span id="rPass-hint" className="field-hint">
              {PASSWORD_RULE_HINT}
            </span>
            {resetError?.field === 'password' ? (
              <span id="rPass-error" className="field-error" role="alert">
                {resetError.text}
              </span>
            ) : null}
            <label className="checkbox">
              <input
                type="checkbox"
                checked={resetMust}
                disabled={resetBusy}
                onChange={(e) => setResetMust(e.target.checked)}
              />
              <span>{NEXT_LOGIN_LABEL}</span>
            </label>
            <ReauthField
              id="resetReauthPassword"
              value={reauthPassword}
              error={resetError?.field === 'currentPassword' ? resetError.text : undefined}
              onChange={(value) => {
                setReauthPassword(value);
                setResetError((err) => clearField(err, 'currentPassword'));
              }}
            />
            <div className="modal-actions">
              <button type="button" className="btn" disabled={resetBusy} onClick={closeReset}>
                Отмена
              </button>
              <button type="submit" className="btn primary" disabled={resetBusy}>
                {resetBusy ? 'Сохранение…' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {disablePrompt ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDisable();
          }}
        >
          <form
            ref={disableRef}
            className="modal users-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="disable-user-title"
            onSubmit={(e) => {
              e.preventDefault();
              void commitEnabled(disablePrompt, false);
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="disable-user-title">{disableConfirmTitle(disablePrompt)}</h3>
            <p className="hint">Включить обратно можно сразу, отдельным действием.</p>
            {disableError ? (
              <p className="field-error" role="alert">
                {disableError}
              </p>
            ) : null}
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                data-autofocus=""
                disabled={!!enableBusy}
                onClick={closeDisable}
              >
                Отмена
              </button>
              <button type="submit" className="btn danger" disabled={!!enableBusy}>
                {enableBusy ? 'Выключение…' : 'Выключить'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {rolePrompt ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeRolePrompt();
          }}
        >
          <form
            ref={rolePromptRef}
            className="modal users-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="role-confirm-title"
            onSubmit={(e) => {
              e.preventDefault();
              void commitRole(rolePrompt.username, rolePrompt.to);
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="role-confirm-title">
              {roleConfirmTitle(rolePrompt.username, rolePrompt.from, rolePrompt.to, ROLE_ADMIN)}
            </h3>
            <p className="hint">
              {rolePrompt.to === ROLE_ADMIN
                ? 'Администратор настраивает систему и управляет доступом.'
                : `Роль станет: ${roleLabelRu(rolePrompt.to)}.`}
            </p>
            {rolePromptError ? (
              <p className="field-error" role="alert">
                {rolePromptError}
              </p>
            ) : null}
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                data-autofocus=""
                disabled={!!rolePending}
                onClick={closeRolePrompt}
              >
                Отмена
              </button>
              <button type="submit" className="btn primary" disabled={!!rolePending}>
                {rolePending ? 'Сохранение…' : 'Подтвердить'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <ReauthModal
        open={!!deleteTarget}
        danger
        title={`Удалить пользователя «${deleteTarget ?? ''}»?`}
        message="Учётная запись будет удалена без возможности восстановления."
        confirmLabel="Удалить"
        busy={deleteBusy}
        password={deleteReauth}
        error={deleteError}
        onPasswordChange={(value) => {
          setDeleteReauth(value);
          setDeleteError('');
        }}
        onCancel={() => {
          if (deleteBusy) return;
          setDeleteTarget(null);
          setDeleteReauth('');
          setDeleteError('');
        }}
        onConfirm={() => {
          if (!deleteTarget) return;
          const name = deleteTarget;
          void (async () => {
            setDeleteBusy(true);
            try {
              await deleteUser(name, deleteReauth);
              toast(`Учётка ${name} удалена`, 'success');
              setDeleteTarget(null);
              setDeleteReauth('');
              setDeleteError('');
              void load();
            } catch (err) {
              const raw = err instanceof Error ? err.message : 'Ошибка';
              const text = userFacingError(err);
              if (userApiErrorField(raw) === 'currentPassword') setDeleteError(text);
              else toast(text, 'error');
            } finally {
              setDeleteBusy(false);
            }
          })();
        }}
      />
    </SettingsLayout>
  );
}
