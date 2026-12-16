import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { changePassword } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { AuthPasswordField } from '@/components/AuthPasswordField';
import { useToast } from '@/components/Toast';
import { safeNext } from '@/lib/format';
import { PASSWORD_RULE_HINT, validatePasswordClient } from '@/lib/passwordPolicy';
import {
  PASSWORD_SAVED,
  SESSION_END_WARN,
  mapPasswordApiError,
  type PasswordErrorField,
} from '@/pages/Profile/profileDisplay';
import '@/styles/auth-form.css';

export default function ChangePasswordPage() {
  const { user, loading, refresh } = useAuth();
  const { toast } = useToast();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'), '/');
  const mustReset = Boolean(user?.must_reset_password);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<PasswordErrorField | null>(null);
  const [busy, setBusy] = useState(false);
  const [newTouched, setNewTouched] = useState(false);
  const [confirmTouched, setConfirmTouched] = useState(false);

  useEffect(() => {
    document.body.classList.add('page-auth');
    document.title = 'ГеоАтлас: Смена пароля';
    return () => document.body.classList.remove('page-auth');
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      const ret = `/change-password?next=${encodeURIComponent(next)}`;
      navigate(`/login?next=${encodeURIComponent(ret)}`, { replace: true });
    }
  }, [user, loading, navigate, next]);

  const policyHint =
    newTouched && newPassword ? validatePasswordClient(newPassword, user?.username) : '';
  const confirmHint =
    confirmTouched && confirm && newPassword !== confirm ? 'Пароли не совпадают' : '';

  const canSubmit = Boolean(
    currentPassword &&
      newPassword &&
      confirm &&
      !policyHint &&
      !confirmHint,
  );

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setErrorField(null);
    setNewTouched(true);
    setConfirmTouched(true);
    if (newPassword !== confirm) {
      setError('Пароли не совпадают');
      setErrorField('confirm');
      return;
    }
    const policyErr = validatePasswordClient(newPassword, user?.username);
    if (policyErr) {
      setError(policyErr);
      setErrorField('new');
      return;
    }
    setBusy(true);
    try {
      await changePassword(currentPassword, newPassword);
      await refresh();
      toast(PASSWORD_SAVED, 'success');
      navigate(next, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        const mapped = mapPasswordApiError(err.message);
        setError(mapped.text);
        setErrorField(mapped.field);
      } else {
        setError('Сервер недоступен');
        setErrorField('form');
      }
    } finally {
      setBusy(false);
    }
  }

  const errorId = 'change-password-error';
  const ruleId = 'change-password-rule';
  const warnId = 'change-password-warn';
  const fieldError =
    errorField === 'new' && error
      ? error
      : errorField === 'confirm' && error
        ? error
        : errorField === 'current' && error
          ? error
          : null;

  return (
    <>
      <a className="skip-link" href="#changeForm">
        К форме смены пароля
      </a>
      <div className="auth-stack">
        <form className="auth-card" id="changeForm" onSubmit={onSubmit}>
          <div className="auth-brand">
            <img className="logo" src="/logo.png" alt="" width={48} height={48} />
            <div>
              <h1>ГеоАтлас</h1>
            </div>
          </div>

          {mustReset ? (
            <div className="auth-notice" role="status">
              Смена пароля обязательна — без неё карта и остальные разделы недоступны.
            </div>
          ) : null}

          <p id={warnId} className="auth-notice" role="status">
            {SESSION_END_WARN}
          </p>

          <div
            className={`auth-error${error && errorField === 'form' ? ' show' : ''}`}
            id={errorId}
            role="alert"
          >
            {errorField === 'form' ? error : ''}
          </div>

          <AuthPasswordField
            id="current"
            label="Текущий пароль"
            name="current-password"
            autoComplete="current-password"
            required
            disabled={busy}
            value={currentPassword}
            ariaInvalid={errorField === 'current'}
            ariaDescribedBy={
              errorField === 'current' && error ? 'change-current-error' : undefined
            }
            onChange={(v) => {
              setCurrentPassword(v);
              if (errorField === 'current') {
                setError('');
                setErrorField(null);
              }
            }}
          />
          {errorField === 'current' && error ? (
            <p id="change-current-error" className="field-error" role="alert">
              {error}
            </p>
          ) : null}

          <AuthPasswordField
            id="new"
            label="Новый пароль"
            name="new-password"
            autoComplete="new-password"
            required
            disabled={busy}
            value={newPassword}
            ariaInvalid={Boolean(policyHint) || errorField === 'new'}
            ariaDescribedBy={[
              ruleId,
              policyHint || errorField === 'new' ? 'change-new-error' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onChange={(v) => {
              setNewPassword(v);
              if (!newTouched) setNewTouched(true);
              if (errorField === 'new') {
                setError('');
                setErrorField(null);
              }
            }}
            onBlur={() => setNewTouched(true)}
          />
          <p className="hint" id={ruleId}>
            {PASSWORD_RULE_HINT}
          </p>
          {policyHint || (errorField === 'new' && error) ? (
            <p id="change-new-error" className="field-error" role={fieldError ? 'alert' : undefined}>
              {policyHint || error}
            </p>
          ) : null}

          <AuthPasswordField
            id="confirm"
            label="Повтор нового пароля"
            name="confirm-password"
            autoComplete="new-password"
            required
            disabled={busy}
            value={confirm}
            ariaInvalid={Boolean(confirmHint) || errorField === 'confirm'}
            ariaDescribedBy={
              confirmHint || errorField === 'confirm' ? 'change-confirm-error' : undefined
            }
            onChange={(v) => {
              setConfirm(v);
              if (!confirmTouched) setConfirmTouched(true);
              if (errorField === 'confirm') {
                setError('');
                setErrorField(null);
              }
            }}
            onBlur={() => setConfirmTouched(true)}
          />
          {confirmHint || (errorField === 'confirm' && error) ? (
            <p id="change-confirm-error" className="field-error">
              {confirmHint || error}
            </p>
          ) : null}

          <button
            type="submit"
            className={canSubmit || busy ? undefined : 'is-waiting'}
            disabled={busy || !canSubmit}
            aria-busy={busy}
            aria-describedby={warnId}
          >
            {busy ? (
              <>
                <span className="auth-btn-spinner" aria-hidden />
                Сохранение…
              </>
            ) : (
              'Сохранить'
            )}
          </button>

          {!mustReset ? (
            <p className="auth-cancel">
              <Link to={next}>Отмена</Link>
            </p>
          ) : null}
        </form>
        <p className="auth-host">{typeof window !== 'undefined' ? window.location.host : ''}</p>
      </div>
    </>
  );
}
