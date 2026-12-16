import { FormEvent, Fragment, useCallback, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isAbortError } from '@/api/client';
import {
  fetchSecuritySummary,
  putLoginPolicy,
  revokeSession,
  revokeUserSessions,
  type AuthSessionRecord,
  type LoginPolicy,
  type SystemSecuritySummary,
} from '@/api/system';
import { useAuth } from '@/auth/AuthContext';
import { clearLoginNotice, markLoginNotice } from '@/auth/loginNotice';
import { useDialogDismiss } from '@/components/useDialogDismiss';
import { ContentSkeleton, EmptyState } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { auditActionLabel, formatAuditRow } from '@/lib/auditFormat';
import { fmtDate, fmtNumber } from '@/lib/format';
import { useDirtyNavigationGuard } from '@/hooks/useDirtyNavigationGuard';
import { usePolling } from '@/lib/usePolling';
import { linkErrorMessage } from './systemFormat';
import {
  ACCESS_CARD_TITLE,
  CSRF_HELP,
  CURRENT_SESSION_BADGE,
  JOURNAL_EVENT_OPTIONS,
  JOURNAL_HINT,
  JOURNAL_TITLE,
  LOCKOUTS_EMPTY,
  SESSION_TTL_LEAD,
  THREAT_DEFS,
  THREATS_EMPTY,
  activeThreats,
  asOfStamp,
  auditDetailsForCell,
  groupSessionsByUser,
  isCurrentSession,
  lockoutUntilLabel,
  policyApiError,
  policyFieldErrors,
  policyInMinutes,
  policyIsExtreme,
  policySentence,
  revokeButtonLabel,
  revokeSessionCopy,
  revokeUserCopy,
  revokedSessionsToast,
  samePolicy,
  securityRoleLabel,
  sessionExpiryParts,
  shortUserAgent,
  sortSessions,
  type PolicyField,
  type SessionSort,
} from './securityDisplay';

const INITIAL_POLICY: LoginPolicy = { max_fails: 10, window_sec: 60, lockout_sec: 300 };

function resultClass(result?: string): string {
  const r = (result || '').toLowerCase();
  if (r === 'succeeded' || r === 'success' || r === 'ok') return 'result-ok';
  if (r === 'failed' || r === 'error' || r === 'denied') return 'result-bad';
  return '';
}

function resultLabel(result?: string): string {
  const r = (result || '').toLowerCase();
  if (r === 'succeeded' || r === 'success' || r === 'ok') return 'Успех';
  if (r === 'failed' || r === 'error') return 'Ошибка';
  if (r === 'denied') return 'Отклонён';
  return result || 'н/д';
}

function roleLine(byRole?: Record<string, number>): string {
  if (!byRole) return 'н/д';
  const parts = Object.entries(byRole)
    .filter(([, n]) => n > 0)
    .map(([role, n]) => `${securityRoleLabel(role)}: ${n}`);
  return parts.length ? parts.join(', ') : 'н/д';
}

function sameUser(a?: string, b?: string): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

function minuteField(sec: number): number | '' {
  if (!sec) return '';
  return Math.round(sec / 60);
}

type Confirm =
  | { kind: 'one'; session: AuthSessionRecord }
  | { kind: 'all'; username: string; count: number }
  | { kind: 'policy' };

export function SystemSecurityTab() {
  const { toast } = useToast();
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<SystemSecuritySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actorFilter, setActorFilter] = useState('');
  const [resultFilter, setResultFilter] = useState<'all' | 'ok' | 'bad'>('all');
  const [actionFilter, setActionFilter] = useState('');
  const [sessionSort, setSessionSort] = useState<SessionSort>('seen');
  const [policy, setPolicy] = useState<LoginPolicy>(INITIAL_POLICY);
  const [savedPolicy, setSavedPolicy] = useState<LoginPolicy>(INITIAL_POLICY);
  const [apiErrors, setApiErrors] = useState<Partial<Record<PolicyField, string>>>({});
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const dataRef = useRef<SystemSecuritySummary | null>(null);
  const dirtyRef = useRef(false);
  const toastRef = useRef(toast);
  toastRef.current = toast;
  dirtyRef.current = !samePolicy(policy, savedPolicy);
  useDirtyNavigationGuard(
    !samePolicy(policy, savedPolicy),
    'Политика блокировки не сохранена. Уйти со страницы?',
  );

  const load = useCallback(async (signal?: AbortSignal) => {
    const quiet = dataRef.current != null;
    if (quiet) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetchSecuritySummary({ cache: 'no-store', signal });
      if (signal?.aborted) return;
      dataRef.current = res;
      setData(res);
      if (res.login_policy && !dirtyRef.current) {
        const next = policyInMinutes(res.login_policy);
        setPolicy(next);
        setSavedPolicy(next);
      }
      setLoadedAt(new Date());
      setNow(Date.now());
      setLoadError(null);
    } catch (e) {
      if (isAbortError(e) || signal?.aborted) return;
      const msg = linkErrorMessage(e, 'Не удалось загрузить раздел');
      if (!dataRef.current) {
        setLoadError(msg);
        toastRef.current(msg, 'error');
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  usePolling((signal) => load(signal), 30_000);

  const liveErrors = policyFieldErrors(policy);
  const fieldErrors: Partial<Record<PolicyField, string>> = { ...liveErrors, ...apiErrors };
  const policyDirty = !samePolicy(policy, savedPolicy);
  const policyInvalid = Object.keys(liveErrors).length > 0;

  function clearApiError(field: PolicyField) {
    setApiErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  async function savePolicy() {
    setSavingPolicy(true);
    try {
      const next = await putLoginPolicy(policyInMinutes(policy));
      const normalized = policyInMinutes(next);
      setPolicy(normalized);
      setSavedPolicy(normalized);
      setApiErrors({});
      setConfirm(null);
      toast('Настройки сохранены', 'success');
      void load();
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const mapped = policyApiError(raw);
      if (mapped.field) setApiErrors({ [mapped.field]: mapped.text });
      else toast(linkErrorMessage(err, 'Не удалось сохранить настройки'), 'error');
    } finally {
      setSavingPolicy(false);
    }
  }

  function onSavePolicy(e: FormEvent) {
    e.preventDefault();
    if (policyInvalid || !policyDirty) return;
    if (policyIsExtreme(policy)) {
      setConfirm({ kind: 'policy' });
      return;
    }
    void savePolicy();
  }

  async function commitConfirm() {
    if (!confirm) return;
    if (confirm.kind === 'policy') {
      await savePolicy();
      return;
    }
    if (confirm.kind === 'one') {
      const sess = confirm.session;
      setBusyId(sess.id);
      try {
        await revokeSession(sess.id);
        if (sameUser(sess.username, user?.username)) {
          markLoginNotice('ended');
          const me = await refresh();
          if (!me) {
            navigate('/login?reason=ended', { replace: true });
            return;
          }
          clearLoginNotice();
        }
        toast('Вход завершён', 'success');
        setConfirm(null);
        void load();
      } catch (err) {
        toast(linkErrorMessage(err, 'Не удалось завершить вход'), 'error');
      } finally {
        setBusyId(null);
      }
      return;
    }
    setBusyId(`user:${confirm.username}`);
    try {
      const res = await revokeUserSessions(confirm.username);
      const closed = typeof res.revoked === 'number' ? res.revoked : confirm.count;
      if (sameUser(confirm.username, user?.username)) {
        markLoginNotice('ended');
        await refresh();
        navigate('/login?reason=ended', { replace: true });
        return;
      }
      toast(revokedSessionsToast(closed), 'success');
      setConfirm(null);
      void load();
    } catch (err) {
      toast(linkErrorMessage(err, 'Не удалось завершить входы'), 'error');
    } finally {
      setBusyId(null);
    }
  }

  const locked = (data?.failed_logins || []).filter((f) => f.locked);
  const sessions = sortSessions(data?.sessions || [], sessionSort);
  const groups = groupSessionsByUser(sessions);
  const recent = data?.auth_recent || [];
  const recentFiltered = recent.filter((item) => {
    const q = actorFilter.trim().toLowerCase();
    if (q && !(item.actor || '').toLowerCase().includes(q)) return false;
    const tone = resultClass(item.result);
    if (resultFilter === 'ok' && tone !== 'result-ok') return false;
    if (resultFilter === 'bad' && tone !== 'result-bad') return false;
    if (actionFilter && item.action !== actionFilter) return false;
    return true;
  });
  const filtersOn = Boolean(actorFilter.trim() || resultFilter !== 'all' || actionFilter);
  const threat24 = data?.threat_counts?.last_24h;
  const threat7 = data?.threat_counts?.last_7d;
  const threats = activeThreats(threat24, threat7);
  const posture = data?.posture;

  const confirmCopy = (() => {
    if (!confirm) return null;
    if (confirm.kind === 'one') {
      const current = isCurrentSession(confirm.session.id, data?.current_session_id);
      return revokeSessionCopy(
        confirm.session,
        sameUser(confirm.session.username, user?.username),
        current,
      );
    }
    if (confirm.kind === 'all') {
      return revokeUserCopy(confirm.username, confirm.count, sameUser(confirm.username, user?.username));
    }
    return {
      title: policyIsExtreme(policy)
        ? 'Сохранить жёсткую блокировку?'
        : 'Сохранить политику блокировки?',
      message: policyIsExtreme(policy)
        ? `${policySentence(policy)}. Так блокировка заметно жёстче обычных 10 ошибок за 1 минуту.`
        : `${policySentence(policy)}.`,
    };
  })();

  function openJournal(action: string) {
    setActionFilter(action);
    setResultFilter('all');
    requestAnimationFrame(() => {
      document.getElementById('security-journal')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  if (loading && !data) {
    return (
      <div className="tab-panel active security-tab">
        <ContentSkeleton label="Загрузка…" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="tab-panel active security-tab">
        <EmptyState
          title={loadError || 'Не удалось загрузить раздел'}
          action={
            <button type="button" className="btn" onClick={() => void load()}>
              Повторить
            </button>
          }
        />
      </div>
    );
  }

  const tlsValue = posture?.tls?.configured
    ? [
        posture.tls.self_signed ? 'свой сертификат' : 'сертификат установлен',
        posture.tls.days_left != null ? `осталось ${posture.tls.days_left} дн.` : null,
        posture.tls.not_after ? `действует до ${posture.tls.not_after}` : null,
      ]
        .filter(Boolean)
        .join(', ')
    : 'не установлен';

  return (
    <div className="tab-panel active security-tab">
      <div className="security-toolbar">
        <span className="security-asof">{loadedAt ? `Срез ${asOfStamp(loadedAt)}` : 'Срез обновляется'}</span>
        <button type="button" className="btn" onClick={() => void load()} disabled={loading || refreshing}>
          {refreshing ? 'Обновление…' : 'Обновить'}
        </button>
      </div>

      <section className={`card https-posture${posture?.tls?.configured ? '' : ' https-posture--warn'}`}>
        <h3 className="card-title">Шифрование HTTPS</h3>
        <p className="hint">{tlsValue}</p>
        <Link to="/tls">Открыть сертификаты</Link>
      </section>

      <section className="card">
        <div className="card-head">
          <h3 className="card-title">
            Кто сейчас в системе
            <span className="card-title-count">{sessions.length}</span>
          </h3>
          {sessions.length ? (
            <label className="security-sort">
              <span>Порядок</span>
              <select
                value={sessionSort}
                onChange={(e) => setSessionSort(e.target.value as SessionSort)}
              >
                <option value="seen">Последний запрос</option>
                <option value="expiry">Истечение</option>
              </select>
            </label>
          ) : null}
        </div>
        <p className="hint">{SESSION_TTL_LEAD}</p>
        {!sessions.length ? (
          <EmptyState compact title="Никто не вошёл" description="Список появится, когда кто-то войдёт в систему." />
        ) : (
          <div className="table-wrap">
            <table className="auth-fails-table">
              <thead>
                <tr>
                  <th scope="col">Роль</th>
                  <th scope="col">Адрес</th>
                  <th scope="col">Устройство</th>
                  <th scope="col">Вошёл</th>
                  <th scope="col">Последний запрос</th>
                  <th scope="col">Истекает</th>
                  <th scope="col" className="actions">
                    Действия
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => {
                  const self = sameUser(group.username, user?.username);
                  return (
                    <Fragment key={group.username}>
                      <tr className="session-group">
                        <th scope="rowgroup" colSpan={6}>
                          {group.username}
                          {self ? <span className="you-badge">это вы</span> : null}
                          <span className="cell-secondary session-count">
                            {group.sessions.length}
                          </span>
                        </th>
                        <td className="actions">
                          <button
                            type="button"
                            className="btn danger"
                            disabled={busyId === `user:${group.username}`}
                            aria-label={`Завершить все входы ${group.username}`}
                            onClick={() =>
                              setConfirm({ kind: 'all', username: group.username, count: group.sessions.length })
                            }
                          >
                            Все входы
                          </button>
                        </td>
                      </tr>
                      {group.sessions.map((s) => {
                        const expiry = sessionExpiryParts(s, now);
                        const current = isCurrentSession(s.id, data?.current_session_id);
                        return (
                          <tr
                            key={s.id}
                            className={`session-row${current ? ' is-current' : ''}`}
                          >
                            <td>
                              {securityRoleLabel(s.role)}
                              {current ? (
                                <span className="you-badge session-current-badge">
                                  {CURRENT_SESSION_BADGE}
                                </span>
                              ) : null}
                            </td>
                            <td className="mono">{s.ip || 'н/д'}</td>
                            <td className="ua" title={s.user_agent || ''}>
                              {shortUserAgent(s.user_agent)}
                            </td>
                            <td>{fmtDate(s.created_at)}</td>
                            <td>{fmtDate(s.last_seen_at)}</td>
                            <td>
                              <div className="cell-stack">
                                <span>{expiry.absolute}</span>
                                {expiry.relative ? <span className="cell-secondary">{expiry.relative}</span> : null}
                              </div>
                            </td>
                            <td className="actions">
                              <div className="row-actions">
                                {current ? (
                                  <span className="session-current-hint" title="Этот браузер">
                                    Этот браузер
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn"
                                    disabled={busyId === s.id}
                                    aria-label={revokeButtonLabel(s.username, s.ip)}
                                    onClick={() => setConfirm({ kind: 'one', session: s })}
                                  >
                                    Завершить
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {!locked.length ? (
        <p className="security-quiet">
          {LOCKOUTS_EMPTY}
          {loadedAt ? ` Срез ${asOfStamp(loadedAt)}.` : ''}
        </p>
      ) : (
        <section className="card">
          <h3 className="card-title is-alert">
            Кто сейчас заблокирован
            <span className="card-title-count">{locked.length}</span>
          </h3>
          <div className="table-wrap">
            <table className="auth-fails-table">
              <thead>
                <tr>
                  <th scope="col">Учётная запись</th>
                  <th scope="col">Адрес</th>
                  <th scope="col" className="num">
                    Попыток
                  </th>
                  <th scope="col">Первая попытка</th>
                  <th scope="col">Последняя</th>
                  <th scope="col">До разблокировки</th>
                </tr>
              </thead>
              <tbody>
                {locked.map((f, i) => (
                  <tr key={`${f.username}-${f.ip}-${i}`}>
                    <td>{f.username}</td>
                    <td className="mono">{f.ip}</td>
                    <td className="num">{fmtNumber(f.count)}</td>
                    <td>{fmtDate(f.first_at)}</td>
                    <td>{fmtDate(f.last_at)}</td>
                    <td>{lockoutUntilLabel(f.locked_until, now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card">
        <h3 className="card-title">Политика блокировки входа</h3>
        <p className="hint">{policySentence(policy)}</p>
        <form className="form-row policy-form" onSubmit={onSavePolicy}>
          <div className="field">
            <label htmlFor="lockMaxFails">Попыток до блокировки</label>
            <input
              id="lockMaxFails"
              type="number"
              min={3}
              max={100}
              value={Number.isFinite(policy.max_fails) ? policy.max_fails : ''}
              aria-invalid={fieldErrors.max_fails ? true : undefined}
              aria-describedby={fieldErrors.max_fails ? 'lockMaxFails-error' : undefined}
              onChange={(e) => {
                clearApiError('max_fails');
                const raw = e.target.value;
                setPolicy((p) => ({ ...p, max_fails: raw === '' ? Number.NaN : Number(raw) }));
              }}
            />
            {fieldErrors.max_fails ? (
              <p id="lockMaxFails-error" className="field-error" role="alert">
                {fieldErrors.max_fails}
              </p>
            ) : null}
          </div>
          <div className="field">
            <label htmlFor="lockWindow">Окно подсчёта, мин</label>
            <input
              id="lockWindow"
              type="number"
              min={1}
              max={1440}
              value={minuteField(policy.window_sec)}
              aria-invalid={fieldErrors.window ? true : undefined}
              aria-describedby={fieldErrors.window ? 'lockWindow-error' : undefined}
              onChange={(e) => {
                clearApiError('window');
                const raw = e.target.value;
                const n = raw === '' ? 0 : Number(raw);
                setPolicy((p) => ({ ...p, window_sec: Number.isFinite(n) ? Math.trunc(n) * 60 : 0 }));
              }}
            />
            {fieldErrors.window ? (
              <p id="lockWindow-error" className="field-error" role="alert">
                {fieldErrors.window}
              </p>
            ) : null}
          </div>
          <div className="field">
            <label htmlFor="lockDuration">Длительность блокировки, мин</label>
            <input
              id="lockDuration"
              type="number"
              min={1}
              max={1440}
              value={minuteField(policy.lockout_sec)}
              aria-invalid={fieldErrors.lockout ? true : undefined}
              aria-describedby={fieldErrors.lockout ? 'lockDuration-error' : undefined}
              onChange={(e) => {
                clearApiError('lockout');
                const raw = e.target.value;
                const n = raw === '' ? 0 : Number(raw);
                setPolicy((p) => ({ ...p, lockout_sec: Number.isFinite(n) ? Math.trunc(n) * 60 : 0 }));
              }}
            />
            {fieldErrors.lockout ? (
              <p id="lockDuration-error" className="field-error" role="alert">
                {fieldErrors.lockout}
              </p>
            ) : null}
          </div>
          {policyDirty ? (
            <button
              type="button"
              className="btn ghost"
              disabled={savingPolicy}
              onClick={() => {
                setPolicy(savedPolicy);
                setApiErrors({});
              }}
            >
              Отменить
            </button>
          ) : null}
          <button type="submit" className="btn primary" disabled={!policyDirty || policyInvalid || savingPolicy}>
            {savingPolicy ? 'Сохранение…' : 'Сохранить'}
          </button>
        </form>
      </section>

      <section className="card">
        <h3 className="card-title">{ACCESS_CARD_TITLE}</h3>
        <div className="kv-list posture-list">
          <div className="kv-row">
            <span className="k">
              <Link to="/users">Пользователи</Link>
            </span>
            <span className="v">
              {fmtNumber(posture?.users?.total)}
              <span className="v-meta"> ({roleLine(posture?.users?.by_role)})</span>
              {posture?.users?.must_reset_password ? (
                <span className="v-meta"> (нужно сменить пароль: {posture.users.must_reset_password})</span>
              ) : null}
            </span>
          </div>
          <div className="kv-row">
            <span className="k">
              <Link to="/api-tokens">Ключи API</Link>
            </span>
            <span className="v">
              {fmtNumber(posture?.tokens?.total)}
              {posture?.tokens?.expiring_soon ? (
                <span className="v-meta"> (скоро истекают ≤30 дн.: {posture.tokens.expiring_soon})</span>
              ) : null}
            </span>
          </div>
        </div>
      </section>

      <section className="card">
        <h3 className="card-title">Отклонённые запросы</h3>
        {!threats.length ? (
          <p className="security-quiet">{THREATS_EMPTY}</p>
        ) : (
          <>
        <p className="hint">{CSRF_HELP}</p>
          <div className="table-wrap">
            <table className="auth-fails-table perimeter-table">
              <thead>
                <tr>
                  <th scope="col">Причина</th>
                  <th scope="col" className="num">
                    За сутки
                  </th>
                  <th scope="col" className="num">
                    За неделю
                  </th>
                </tr>
              </thead>
              <tbody>
                {threats.map((row) => (
                  <tr key={row.key}>
                    <td title={row.help}>{row.label}</td>
                    <td className="num">
                      <ThreatCount
                        n={threat24?.[row.key] || 0}
                        label={`${row.label}, за сутки`}
                        onOpen={() => openJournal(row.action)}
                      />
                    </td>
                    <td className="num">
                      <ThreatCount
                        n={threat7?.[row.key] || 0}
                        label={`${row.label}, за неделю`}
                        onOpen={() => openJournal(row.action)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </section>

      <section className="card" id="security-journal">
        <h3 className="card-title">{JOURNAL_TITLE}</h3>
        <p className="hint">{JOURNAL_HINT}</p>
        <div className="history-filters">
          <label className="filter-field">
            <span>Учётная запись</span>
            <input
              className="input"
              type="search"
              value={actorFilter}
              onChange={(e) => setActorFilter(e.target.value)}
            />
          </label>
          <label className="filter-field">
            <span>Итог</span>
            <select
              className="input"
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value as 'all' | 'ok' | 'bad')}
            >
              <option value="all">Все итоги</option>
              <option value="ok">Успех</option>
              <option value="bad">Ошибка</option>
            </select>
          </label>
          <label className="filter-field">
            <span>Событие</span>
            <select className="input" value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
              <option value="">Все события</option>
              {JOURNAL_EVENT_OPTIONS.map((row) => (
                <option key={row.action} value={row.action}>
                  {row.label}
                </option>
              ))}
            </select>
          </label>
          {filtersOn ? (
            <button type="button" className="btn ghost" onClick={() => {
              setActorFilter('');
              setResultFilter('all');
              setActionFilter('');
            }}>
              Сбросить
            </button>
          ) : null}
        </div>
        {!recent.length ? (
          <EmptyState compact title="Пока пусто" description="Здесь будут удачные и неудачные попытки входа." />
        ) : !recentFiltered.length ? (
          <p className="hint">
            Нет записей по этому фильтру. Сбросьте фильтр или выберите другое событие.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="auth-fails-table">
              <thead>
                <tr>
                  <th scope="col">Когда</th>
                  <th scope="col">Кто</th>
                  <th scope="col">Что сделал</th>
                  <th scope="col">Итог</th>
                  <th scope="col">Адрес</th>
                  <th scope="col">Подробности</th>
                </tr>
              </thead>
              <tbody>
                {recentFiltered.map((item, idx) => (
                  <tr key={`${item.timestamp || 't'}-${item.action || 'a'}-${idx}`}>
                    <td>{fmtDate(item.timestamp)}</td>
                    <td>{item.actor || 'н/д'}</td>
                    <td title={item.action}>{auditActionLabel(item.action)}</td>
                    <td>
                      <span className={`result-chip ${resultClass(item.result)}`}>{resultLabel(item.result)}</span>
                    </td>
                    <td className="mono">{item.ip || 'н/д'}</td>
                    <td className="details" title={formatAuditRow(item)}>
                      {auditDetailsForCell(item)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <SecurityDialog
        open={!!confirmCopy}
        title={confirmCopy?.title || ''}
        message={confirmCopy?.message || ''}
        confirmLabel={confirm?.kind === 'policy' ? 'Сохранить' : confirm?.kind === 'all' ? 'Завершить все' : 'Завершить'}
        danger={confirm?.kind !== 'policy'}
        busy={!!busyId || savingPolicy}
        onCancel={() => {
          if (busyId || savingPolicy) return;
          setConfirm(null);
        }}
        onConfirm={() => void commitConfirm()}
      />
    </div>
  );
}

function ThreatCount({ n, label, onOpen }: { n: number; label: string; onOpen: () => void }) {
  if (!n) return fmtNumber(0);
  return (
    <button type="button" className="security-count-link" aria-label={`${label}: ${n}. Показать в журнале`} onClick={onOpen}>
      {fmtNumber(n)}
    </button>
  );
}

function SecurityDialog({
  open,
  title,
  message,
  confirmLabel,
  danger,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger: boolean;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useDialogDismiss<HTMLFormElement>(open, busy, onCancel);
  if (!open) return null;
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
        aria-labelledby="security-confirm-title"
        aria-describedby="security-confirm-body"
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm();
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="security-confirm-title">{title}</h3>
        <p id="security-confirm-body" className="hint">
          {message}
        </p>
        <div className="modal-actions">
          <button type="button" className="btn" data-autofocus="" disabled={busy} onClick={onCancel}>
            Отмена
          </button>
          <button type="submit" className={danger ? 'btn danger' : 'btn primary'} disabled={busy}>
            {busy ? 'Секунду…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
