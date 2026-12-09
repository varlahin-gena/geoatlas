import { FormEvent, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { changePassword } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { AuthPasswordField } from '@/components/AuthPasswordField';
import { safeNext } from '@/lib/format';
import { PASSWORD_RULE_HINT, validatePasswordClient } from '@/lib/passwordPolicy';
import {
  mapPasswordApiError,
  type PasswordErrorField,
} from '@/pages/Profile/profileDisplay';
import '@/styles/auth-form.css';

export default function ChangePasswordPage() {
  const { user, loading, refresh } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'), '/');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<PasswordErrorField | null>(null);
  const [busy, setBusy] = useState(false);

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

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setErrorField(null);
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

  return (
    <>
      <a className="skip-link" href="#changeForm">
        К форме смены пароля
      </a>
      <form className="auth-card" id="changeForm" onSubmit={onSubmit}>
        <div className="auth-brand">
          <img className="logo" src="/logo.png" alt="ГеоАтлас" width={40} height={40} />
          <div>
            <h1>Смена пароля</h1>
            <p className="auth-sub">
              {user?.must_reset_password
                ? 'Требуется сменить пароль'
                : 'Новый пароль, остальные сессии будут завершены'}
            </p>
          </div>
        </div>
        <div className={`auth-error${error ? ' show' : ''}`} id={errorId} role="alert">
          {error}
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
          ariaDescribedBy={errorField === 'current' && error ? errorId : undefined}
          onChange={(v) => {
            setCurrentPassword(v);
            if (errorField === 'current') {
              setError('');
              setErrorField(null);
            }
          }}
        />
        <AuthPasswordField
          id="new"
          label="Новый пароль"
          name="new-password"
          autoComplete="new-password"
          required
          disabled={busy}
          value={newPassword}
          ariaInvalid={errorField === 'new'}
          ariaDescribedBy={[ruleId, errorField === 'new' && error ? errorId : ''].filter(Boolean).join(' ')}
          onChange={(v) => {
            setNewPassword(v);
            if (errorField === 'new') {
              setError('');
              setErrorField(null);
            }
          }}
        />
        <p className="hint" id={ruleId}>
          {PASSWORD_RULE_HINT}
        </p>
        <AuthPasswordField
          id="confirm"
          label="Повтор"
          name="confirm-password"
          autoComplete="new-password"
          required
          disabled={busy}
          value={confirm}
          ariaInvalid={errorField === 'confirm'}
          ariaDescribedBy={errorField === 'confirm' && error ? errorId : undefined}
          onChange={(v) => {
            setConfirm(v);
            if (errorField === 'confirm') {
              setError('');
              setErrorField(null);
            }
          }}
        />
        <button
          type="submit"
          disabled={busy || !currentPassword || !newPassword || !confirm}
          aria-busy={busy}
        >
          {busy ? 'Сохранение…' : 'Сохранить'}
        </button>
      </form>
    </>
  );
}
