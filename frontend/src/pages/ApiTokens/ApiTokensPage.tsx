import { FormEvent, useCallback, useEffect, useId, useState } from 'react';
import {
  createToken,
  deleteToken,
  listTokens,
  rotateToken,
  type TokenEnvStatus,
  type TokenRow,
  type TokenScope,
} from '@/api/tokens';
import { SettingsLayout } from '@/components/SettingsLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { ReauthField, ReauthModal } from '@/components/ReauthModal';
import { useDialogDismiss } from '@/components/useDialogDismiss';
import { useToast } from '@/components/Toast';
import { copyText } from '@/lib/clipboard';
import { scopeLabel, TERM } from '@/lib/glossary';
import {
  EMPTY_TOKENS_COPY,
  ENV_TOKENS_NEXT_STEPS,
  ENV_TOKENS_SUMMARY,
  RISK_ACK_DETAILS,
  RISK_ACK_LABEL,
  SCOPE_LADDER_HINT,
  SECRET_ONCE_HINT,
  SECRET_WAIVE_LABEL,
  TOKEN_NAME_HINT,
  canDismissSecret,
  envTokenWarning,
  formatLastUsed,
  formatTokenDate,
  formatTokenExpiry,
  isReauthPasswordMessage,
  needsRiskAck,
  revokeConsequence,
  scopePowers,
  scopeSelectHint,
  tokenApiErrorRu,
  tokenIdSuffix,
} from './apiTokensDisplay';
import './apiTokens.css';

type ExpiryPreset = 'never' | '30d' | '90d' | '365d';

function expiryISO(preset: ExpiryPreset): string | undefined {
  if (preset === 'never') return undefined;
  const days = preset === '30d' ? 30 : preset === '90d' ? 90 : 365;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function scopeClass(scope: string): string {
  if (scope === 'admin') return 'api-tokens-scope is-admin';
  return 'api-tokens-scope';
}

export default function ApiTokensPage() {
  const { toast, dismissAll } = useToast();
  const [tokens, setTokens] = useState<TokenRow[]>([]);
  const [env, setEnv] = useState<TokenEnvStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<TokenScope>('read');
  const [expiry, setExpiry] = useState<ExpiryPreset>('90d');
  const [riskAck, setRiskAck] = useState(false);
  const [secret, setSecret] = useState('');
  const [secretTitle, setSecretTitle] = useState('Токен создан');
  const [secretCopied, setSecretCopied] = useState(false);
  const [secretWaived, setSecretWaived] = useState(false);
  const [secretVisible, setSecretVisible] = useState(false);
  const [error, setError] = useState('');
  const [createError, setCreateError] = useState<{ field: 'name' | 'password' | 'ack' | 'form'; text: string } | null>(
    null,
  );
  const [reauthPassword, setReauthPassword] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    | { type: 'rotate'; token: TokenRow }
    | { type: 'revoke'; token: TokenRow }
    | null
  >(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const createTitleId = useId();
  const secretTitleId = useId();
  const riskNeeded = needsRiskAck(scope, expiry === 'never');
  const envWarn = envTokenWarning(env);
  const receiptOpen = createOpen && !!secret;
  const receiptReady = canDismissSecret(secretCopied, secretWaived);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listTokens();
      setTokens(data.tokens || []);
      setEnv(data.env ?? null);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.title = 'ГеоАтлас: API-токены';
    void load();
  }, [load]);

  function resetCreateForm() {
    setName('');
    setScope('read');
    setExpiry('90d');
    setRiskAck(false);
    setReauthPassword('');
    setCreateError(null);
  }

  function closeCreateModal() {
    if (secret && !receiptReady) return;
    setCreateOpen(false);
    resetCreateForm();
    setSecret('');
    setSecretTitle('Токен создан');
    setSecretCopied(false);
    setSecretWaived(false);
  }

  const createDialogRef = useDialogDismiss<HTMLFormElement>(
    createOpen && !secret,
    createBusy,
    () => {
      if (!createBusy) closeCreateModal();
    },
  );
  const secretDialogRef = useDialogDismiss<HTMLDivElement>(
    receiptOpen,
    !receiptReady,
    () => {
      if (receiptReady) closeCreateModal();
    },
  );

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setCreateError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setCreateError({ field: 'name', text: 'Укажите имя' });
      return;
    }
    if (riskNeeded && !riskAck) {
      setCreateError({ field: 'ack', text: 'Подтвердите расширенные права или бессрочный токен' });
      return;
    }
    setCreateBusy(true);
    try {
      const body: {
        name: string;
        scope: TokenScope;
        expires_at?: string;
        current_password: string;
      } = {
        name: trimmed,
        scope,
        current_password: reauthPassword,
      };
      const exp = expiryISO(expiry);
      if (exp) body.expires_at = exp;
      const data = await createToken(body);
      setSecretTitle('Токен создан');
      setSecret(data.secret || '');
      setSecretCopied(false);
      setSecretWaived(false);
      setSecretVisible(false);
      resetCreateForm();
      // Receipt modal is the success signal — skip toast (avoids stack with later revoke).
      void load();
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Не удалось создать';
      const text = tokenApiErrorRu(raw);
      if (isReauthPasswordMessage(raw)) setCreateError({ field: 'password', text });
      else if (/invalid api token name/i.test(raw)) setCreateError({ field: 'name', text });
      else setCreateError({ field: 'form', text });
    } finally {
      setCreateBusy(false);
    }
  }

  async function onCopySecret() {
    const ok = await copyText(secret);
    if (ok) {
      setSecretCopied(true);
      toast('Скопировано', 'success');
      return;
    }
    toast('Не удалось скопировать — выделите секрет вручную', 'error');
  }

  return (
    <SettingsLayout title="API-токены" plainTitle>
      <div className="page-content-inner narrow">
        <p className="page-lead">
          Именованные токены для автоматизации (область = права API, не география карты). Секрет
          показывается один раз; в запросах — заголовок{' '}
          <code className="api-tokens-inline-code">Authorization: Bearer …</code>. Отзыв сразу
          закрывает доступ.
        </p>
        <div className="page-actions">
          <button type="button" className="btn primary" onClick={() => setCreateOpen(true)}>
            Создать токен
          </button>
        </div>
        <div className="card api-tokens-card">
          <div className="table-wrap">
            <table className="api-tokens-table">
              <thead>
                <tr>
                  <th scope="col">Имя</th>
                  <th scope="col">{TERM.scope}</th>
                  <th scope="col">Создан</th>
                  <th scope="col">Истекает</th>
                  <th scope="col">Использование</th>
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
                  />
                ) : tokens.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="empty">
                      <EmptyState compact title="Нет API-токенов" description={EMPTY_TOKENS_COPY} />
                    </td>
                  </tr>
                ) : (
                  tokens.map((t) => {
                    const exp = formatTokenExpiry(t.expires_at);
                    return (
                      <tr key={t.id}>
                        <td>
                          <span className="api-tokens-name" title={t.name}>
                            {t.name}
                          </span>
                          <span className="api-tokens-suffix">…{tokenIdSuffix(t.id)}</span>
                        </td>
                        <td>
                          <span className={scopeClass(t.scope)} title={scopePowers(t.scope)}>
                            {scopeLabel(t.scope)}
                          </span>
                        </td>
                        <td className="api-tokens-date">{formatTokenDate(t.created_at)}</td>
                        <td className={`api-tokens-date${exp.never ? ' is-never' : ''}`}>
                          {exp.never ? 'без срока' : formatTokenDate(t.expires_at)}
                        </td>
                        <td className="api-tokens-date">{formatLastUsed(t.last_used_at)}</td>
                        <td className="actions">
                          <div className="api-tokens-row-actions">
                            <button
                              type="button"
                              className="btn ghost"
                              onClick={() => {
                                setPendingAction({ type: 'rotate', token: t });
                                setReauthPassword('');
                                setActionError('');
                              }}
                            >
                              Обновить секрет
                            </button>
                            <button
                              type="button"
                              className="btn ghost danger"
                              onClick={() => {
                                dismissAll();
                                setPendingAction({ type: 'revoke', token: t });
                                setReauthPassword('');
                                setActionError('');
                              }}
                            >
                              Отозвать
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
          {envWarn ? (
            <details className="api-tokens-env">
              <summary>{ENV_TOKENS_SUMMARY}</summary>
              <p className="api-tokens-env-hint is-warn" role="status">
                {envWarn}
              </p>
              <ol className="api-tokens-env-steps">
                {ENV_TOKENS_NEXT_STEPS.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </details>
          ) : null}
        </div>
      </div>

      {createOpen ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target !== e.currentTarget) return;
            if (secret) {
              if (receiptReady) closeCreateModal();
              return;
            }
            if (!createBusy) closeCreateModal();
          }}
        >
          {secret ? (
            <div
              ref={secretDialogRef}
              className="modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby={secretTitleId}
              onClick={(e) => e.stopPropagation()}
            >
              <h3 id={secretTitleId}>{secretTitle}</h3>
              <div className="api-tokens-secret-panel">
                <p>{SECRET_ONCE_HINT}</p>
                <div className="api-tokens-secret-row">
                  <code aria-label={secretVisible ? 'Секрет токена' : 'Секрет скрыт'}>
                    {secretVisible ? secret : '•'.repeat(Math.min(40, Math.max(24, secret.length)))}
                  </code>
                  <button
                    type="button"
                    className="btn ghost sm"
                    onClick={() => setSecretVisible((v) => !v)}
                  >
                    {secretVisible ? 'Скрыть' : 'Показать'}
                  </button>
                </div>
              </div>
              {!receiptReady ? (
                <p className="api-tokens-receipt-gate" role="status">
                  Скопируйте секрет или явно закройте без копирования — иначе окно не закроется.
                </p>
              ) : null}
              <div className="modal-actions">
                {secretWaived ? (
                  <button type="button" className="btn primary" onClick={closeCreateModal}>
                    Готово
                  </button>
                ) : (
                  <>
                    <button type="button" className="btn" onClick={() => setSecretWaived(true)}>
                      {SECRET_WAIVE_LABEL}
                    </button>
                    <button type="button" className="btn primary" onClick={() => void onCopySecret()}>
                      {secretCopied ? 'Скопировано' : 'Скопировать'}
                    </button>
                    <button
                      type="button"
                      className="btn"
                      disabled={!receiptReady}
                      onClick={closeCreateModal}
                    >
                      Готово
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <form
              ref={createDialogRef}
              className="modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby={createTitleId}
              onSubmit={onCreate}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey)) return;
                if (createBusy || (riskNeeded && !riskAck) || !reauthPassword.trim()) return;
                e.preventDefault();
                e.currentTarget.requestSubmit();
              }}
            >
              <h3 id={createTitleId}>Создать API-токен</h3>
              <p className="api-tokens-create-hint">{SCOPE_LADDER_HINT}</p>
              {createError?.field === 'form' ? (
                <p className="field-error" role="alert">
                  {createError.text}
                </p>
              ) : null}
              <div className="field">
                <label htmlFor="cName">Имя</label>
                <input
                  id="cName"
                  required
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (createError?.field === 'name') setCreateError(null);
                  }}
                  placeholder="интеграция-карты"
                  autoFocus
                  data-autofocus=""
                  aria-invalid={createError?.field === 'name' ? true : undefined}
                  aria-describedby={createError?.field === 'name' ? 'cName-error' : 'cName-hint'}
                />
                {createError?.field === 'name' ? (
                  <span id="cName-error" className="field-error" role="alert">
                    {createError.text}
                  </span>
                ) : (
                  <span id="cName-hint" className="field-hint">
                    {TOKEN_NAME_HINT}
                  </span>
                )}
              </div>
              <div className="field">
                <label htmlFor="cScope">{TERM.scope}</label>
                <select
                  id="cScope"
                  value={scope}
                  onChange={(e) => {
                    setScope(e.target.value as TokenScope);
                    setRiskAck(false);
                  }}
                >
                  <option value="read">{scopeSelectHint('read')}</option>
                  <option value="ops">{scopeSelectHint('ops')}</option>
                  <option value="admin">{scopeSelectHint('admin')}</option>
                </select>
                <span className="field-hint">{scopePowers(scope)}</span>
              </div>
              <div className="field">
                <label htmlFor="cExpiry">Срок действия</label>
                <select
                  id="cExpiry"
                  value={expiry}
                  onChange={(e) => {
                    setExpiry(e.target.value as ExpiryPreset);
                    setRiskAck(false);
                  }}
                >
                  <option value="90d">90 дней</option>
                  <option value="30d">30 дней</option>
                  <option value="365d">1 год</option>
                  <option value="never">Без срока</option>
                </select>
              </div>
              {riskNeeded ? (
                <div className="api-tokens-risk-block">
                  <label className="checkbox api-tokens-risk-ack">
                    <input
                      type="checkbox"
                      checked={riskAck}
                      onChange={(e) => {
                        setRiskAck(e.target.checked);
                        if (createError?.field === 'ack') setCreateError(null);
                      }}
                    />
                    <span>{RISK_ACK_LABEL}</span>
                  </label>
                  <details className="api-tokens-risk-more">
                    <summary>Подробнее</summary>
                    <p>{RISK_ACK_DETAILS}</p>
                  </details>
                </div>
              ) : null}
              {createError?.field === 'ack' ? (
                <p className="field-error" role="alert">
                  {createError.text}
                </p>
              ) : null}
              <ReauthField
                value={reauthPassword}
                onChange={(value) => {
                  setReauthPassword(value);
                  if (createError?.field === 'password') setCreateError(null);
                }}
                error={createError?.field === 'password' ? createError.text : undefined}
              />
              <div className="modal-actions">
                <button type="button" className="btn" disabled={createBusy} onClick={closeCreateModal}>
                  Отмена
                </button>
                <button
                  type="submit"
                  className="btn primary"
                  disabled={createBusy || (riskNeeded && !riskAck) || !reauthPassword.trim()}
                  title={
                    !reauthPassword.trim()
                      ? 'Введите текущий пароль'
                      : riskNeeded && !riskAck
                        ? 'Подтвердите расширенные права или бессрочный токен'
                        : undefined
                  }
                >
                  {createBusy ? 'Создание…' : 'Создать'}
                </button>
              </div>
            </form>
          )}
        </div>
      ) : null}

      <ReauthModal
        open={!!pendingAction}
        danger={pendingAction?.type === 'revoke'}
        title={
          pendingAction?.type === 'rotate'
            ? `Обновить секрет «${pendingAction.token.name}»?`
            : `Отозвать токен «${pendingAction?.token.name ?? ''}»?`
        }
        message={
          pendingAction?.type === 'rotate'
            ? `Будет сгенерирован новый секрет для …${tokenIdSuffix(pendingAction.token.id)}. Старый сразу перестанет работать.`
            : pendingAction
              ? revokeConsequence(pendingAction.token)
              : undefined
        }
        confirmLabel={pendingAction?.type === 'rotate' ? 'Обновить' : 'Отозвать'}
        busy={actionBusy}
        password={reauthPassword}
        error={actionError}
        onPasswordChange={(value) => {
          setReauthPassword(value);
          setActionError('');
        }}
        onCancel={() => {
          if (actionBusy) return;
          setPendingAction(null);
          setReauthPassword('');
          setActionError('');
        }}
        onConfirm={() => {
          if (!pendingAction) return;
          void (async () => {
            setActionBusy(true);
            setActionError('');
            try {
              if (pendingAction.type === 'rotate') {
                const data = await rotateToken(pendingAction.token.id, reauthPassword);
                setSecretTitle('Секрет обновлён');
                setSecret(data.secret || '');
                setSecretCopied(false);
                setSecretWaived(false);
                setSecretVisible(false);
                setCreateOpen(true);
                // Receipt modal carries status; no toast.
              } else {
                await deleteToken(pendingAction.token.id, reauthPassword);
                dismissAll();
                toast(`Отозван «${pendingAction.token.name}»`, 'success');
              }
              setPendingAction(null);
              setReauthPassword('');
              void load();
            } catch (err) {
              const raw = err instanceof Error ? err.message : 'Ошибка';
              const text = tokenApiErrorRu(raw);
              if (isReauthPasswordMessage(raw)) setActionError(text);
              else toast(text, 'error');
            } finally {
              setActionBusy(false);
            }
          })();
        }}
      />
    </SettingsLayout>
  );
}
