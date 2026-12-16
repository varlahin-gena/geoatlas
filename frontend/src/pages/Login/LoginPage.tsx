import { FormEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { clearLoginNotice, peekLoginNotice } from '@/auth/loginNotice';
import { ApiError, isAbortError } from '@/api/client';
import { AuthPasswordField } from '@/components/AuthPasswordField';
import { safeNext } from '@/lib/format';
import { nextDestinationLabel } from './loginDisplay';
import '@/styles/auth-form.css';

const LOGIN_TIMEOUT_MS = 15_000;

function loginErrorMessage(err: unknown, failCount: number): string {
  if (isAbortError(err) || (err instanceof Error && /таймаут|timeout/i.test(err.message))) {
    return 'Вход не успел завершиться. Проверьте сеть и что служба ГеоАтлас запущена, затем попробуйте снова.';
  }
  if (err instanceof ApiError) {
    if (err.message === 'invalid credentials' || err.status === 401) {
      if (failCount >= 2) {
        return 'Неверный логин или пароль. Проверьте раскладку и Caps Lock, затем попробуйте снова.';
      }
      return 'Неверный логин или пароль. Проверьте данные и попробуйте снова.';
    }
    if (/account disabled/i.test(err.message)) {
      return 'Учётная запись отключена. Войти с ней нельзя — обратитесь к администратору этого сервера.';
    }
    if (err.status === 429 || /too many attempts/i.test(err.message)) {
      return 'Слишком много попыток входа. Подождите около минуты и попробуйте снова. Если доступ нужен срочно — обратитесь к администратору этого сервера.';
    }
    return 'Не удалось войти. Попробуйте ещё раз. Если ошибка повторяется — обратитесь к администратору этого сервера.';
  }
  return 'Сервер сейчас не отвечает. Проверьте адрес в браузере и что служба ГеоАтлас запущена, затем попробуйте снова.';
}

export default function LoginPage() {
  const { t } = useTranslation();
  const { user, loading, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'), '/');
  const nextLabel = nextDestinationLabel(next);
  const queryReason = params.get('reason');
  const storedReason = peekLoginNotice();
  const ended = queryReason === 'ended' || storedReason === 'ended';
  const sessionNotice = ended || queryReason === 'session' || storedReason === 'session';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [failCount, setFailCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const errorId = useId();
  const waitHintId = useId();

  useEffect(() => {
    document.body.classList.add('page-auth');
    document.title = t('login.title');
    return () => {
      document.body.classList.remove('page-auth');
      abortRef.current?.abort();
    };
  }, [t]);

  useEffect(() => {
    if (sessionNotice) clearLoginNotice();
  }, [sessionNotice]);

  useEffect(() => {
    if (loading || !user) return;
    if (user.must_reset_password) {
      navigate(`/change-password?next=${encodeURIComponent(next)}`, { replace: true });
      return;
    }
    navigate(next, { replace: true });
  }, [user, loading, navigate, next]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = username.trim();
    if (username.length > 0 && !trimmed) {
      setError('В логине только пробелы. Введите имя учётной записи.');
      return;
    }
    setError('');
    setBusy(true);
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const timer = window.setTimeout(() => ac.abort(), LOGIN_TIMEOUT_MS);
    try {
      const u = await login(trimmed, password, { signal: ac.signal });
      setFailCount(0);
      if (u.must_reset_password) {
        navigate(`/change-password?next=${encodeURIComponent(next)}`, { replace: true });
        return;
      }
      navigate(next, { replace: true });
    } catch (err) {
      if (ac.signal.aborted && !isAbortError(err)) {
        /* timed out: treat as abort */
      }
      const nextFails = failCount + 1;
      setFailCount(nextFails);
      setError(loginErrorMessage(ac.signal.aborted ? new Error('timeout') : err, nextFails));
      requestAnimationFrame(() => {
        passwordRef.current?.focus();
        passwordRef.current?.select();
      });
    } finally {
      window.clearTimeout(timer);
      if (abortRef.current === ac) abortRef.current = null;
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="auth-stack">
        <div className="auth-card" aria-busy="true" aria-live="polite">
          <div className="auth-brand">
            <img className="logo" src="/logo.png" alt="" width={48} height={48} />
            <div>
              <h1>{t('login.heading')}</h1>
            </div>
          </div>
          <p className="auth-boot">
            <span className="auth-boot-spinner" aria-hidden />
            {t('login.checkingSession')}
          </p>
        </div>
      </div>
    );
  }

  const invalid = Boolean(error);
  const canSubmit = Boolean(username.trim() && password);
  const submitDisabled = busy || !canSubmit;
  const showWaitHint = !canSubmit && !busy;
  const showSession = sessionNotice && !error;

  return (
    <>
      <a className="skip-link" href="#loginForm">
        {t('a11y.skipToLogin')}
      </a>
      <div className="auth-stack">
        <form className="auth-card" id="loginForm" autoComplete="on" onSubmit={onSubmit}>
          <div className="auth-brand">
            <img className="logo" src="/logo.png" alt="" width={48} height={48} />
            <div>
              <h1>{t('login.heading')}</h1>
            </div>
          </div>
          {showSession ? (
            <div
              className={`auth-notice${ended ? ' is-neutral' : ''}`}
              role="status"
              aria-label={t('login.sessionNoticeLabel')}
            >
              {ended
                ? t('login.sessionEnded')
                : nextLabel
                  ? t('login.sessionExpiredTo', { page: nextLabel })
                  : t('login.sessionExpired')}
            </div>
          ) : null}
          <div
            id={errorId}
            className={`auth-error${error ? ' show' : ''}`}
            role="alert"
            aria-live="assertive"
          >
            {error}
          </div>
          <label htmlFor="username">{t('login.username')}</label>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            required
            autoFocus
            disabled={busy}
            value={username}
            aria-invalid={invalid || undefined}
            aria-describedby={error ? errorId : showWaitHint ? waitHintId : undefined}
            onChange={(e) => setUsername(e.target.value)}
          />
          <AuthPasswordField
            id="password"
            name="password"
            label={t('login.password')}
            autoComplete="current-password"
            required
            disabled={busy}
            value={password}
            onChange={setPassword}
            inputRef={passwordRef}
            ariaInvalid={invalid}
            ariaDescribedBy={error ? errorId : showWaitHint ? waitHintId : undefined}
          />
          <p
            className={`auth-hint${showWaitHint ? '' : ' is-reserved'}`}
            id={waitHintId}
            aria-hidden={showWaitHint ? undefined : true}
          >
            {showWaitHint ? t('login.waitHint') : '\u00a0'}
          </p>
          <button
            type="submit"
            id="submitBtn"
            className={canSubmit || busy ? undefined : 'is-waiting'}
            disabled={submitDisabled}
            aria-busy={busy}
            aria-disabled={submitDisabled}
            aria-describedby={showWaitHint ? waitHintId : undefined}
          >
            {busy ? (
              <>
                <span className="auth-btn-spinner" aria-hidden />
                {t('login.submitting')}
              </>
            ) : (
              t('login.submit')
            )}
          </button>
        </form>
      </div>
    </>
  );
}
