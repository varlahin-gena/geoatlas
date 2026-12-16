import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ackAnomaly,
  assignAnomaly,
  fetchAnomalies,
  type AnomalyEvent,
} from '@/api/anomalies';
import { createSearchTemplate } from '@/api/searchTemplates';
import type { MapLine } from '@/api/eventsTypes';
import { listUserDirectory, type UserDirectoryEntry } from '@/api/users';
import { useAuth } from '@/auth/AuthContext';
import { useToast } from '@/components/Toast';
import { COPY } from '@/lib/glossary';
import { fmtDate, fmtNumber } from '@/lib/format';
import { AnomalyPeersPanel } from '@/pages/Anomalies/AnomalyPeersPanel';
import {
  absoluteAppHref,
  anomalyEndpointLabel,
  anomalyEventsQuery,
  anomalyMapHref,
  anomalyNetworkFallback,
  anomalyPeersHours,
  anomalyPeersPeriodLabel,
  anomalyPeersPeriodQuery,
  downloadTextFile,
  eventCodeLabel,
  formatAnomalyDescription,
  formatAnomalyWindow,
  investigateHref,
  investigationTemplateName,
  peersLinesToCsv,
  relTime,
  severityLabel,
  sinceIsoHoursAgo,
} from '@/pages/Anomalies/anomalyDisplay';
import { rememberMapAlert } from '@/pages/Map/AnomalyActiveBanner';
import { mapViewToHuntState } from '@/pages/Hunts/huntMapState';
import type { HuntMapState } from '@/api/hunts';
import { SaveHuntModal } from '@/pages/Hunts/SaveHuntModal';
import { InvestigateMapPreview } from './InvestigateMapPreview';
import '@/pages/Anomalies/anomalies.css';
import './investigate.css';

const FIND_MS = 14_000;

function operatorError(e: unknown, fallback: string): string {
  if (!(e instanceof Error) || !e.message.trim()) return fallback;
  const msg = e.message.trim();
  if (/failed to fetch|networkerror|load failed|econnrefused/i.test(msg)) {
    return 'Нет связи с сервером';
  }
  if (/401|unauthorized|unauthenticated/i.test(msg)) {
    return 'Сессия истекла — войдите снова';
  }
  if (/403|forbidden/i.test(msg)) {
    return 'Недостаточно прав';
  }
  if (/404|not found/i.test(msg)) {
    return 'Алерт не найден';
  }
  let ascii = true;
  for (let i = 0; i < msg.length; i++) {
    if (msg.charCodeAt(i) > 127) {
      ascii = false;
      break;
    }
  }
  if (ascii && /error|exception|timeout|internal/i.test(msg)) {
    return fallback;
  }
  return msg;
}

function dstMetaLabel(item: AnomalyEvent): string {
  if ((item.dst_ip || '').trim()) return 'Цель';
  if ((item.dst_city || '').trim()) return 'Куда';
  return 'Страна';
}

function shutMore(node: HTMLElement) {
  const root = node.closest('details');
  if (root) root.open = false;
}

async function findAnomalyByFingerprint(
  fingerprint: string,
  signal?: AbortSignal,
): Promise<{ item: AnomalyEvent | null; related: AnomalyEvent[] }> {
  const ac = new AbortController();
  const onParent = () => ac.abort();
  if (signal?.aborted) ac.abort();
  else signal?.addEventListener('abort', onParent);
  const timer = window.setTimeout(() => ac.abort(), FIND_MS);
  try {
    const data = await fetchAnomalies(
      {
        since: sinceIsoHoursAgo(168),
        include_acked: '1',
        limit: 200,
      },
      { signal: ac.signal, cache: 'no-store' },
    );
    if (signal?.aborted) {
      const abort = new Error('aborted');
      abort.name = 'AbortError';
      throw abort;
    }
    const items = data.items || [];
    const item = items.find((row) => row.fingerprint === fingerprint) || null;
    const related =
      item?.episode_id != null && item.episode_id !== ''
        ? items.filter((row) => row.episode_id === item.episode_id && row.fingerprint !== item.fingerprint)
        : [];
    return { item, related };
  } catch (e) {
    if (signal?.aborted) {
      const abort = new Error('aborted');
      abort.name = 'AbortError';
      throw abort;
    }
    if (ac.signal.aborted) {
      const timeout = new Error('timeout');
      timeout.name = 'TimeoutError';
      throw timeout;
    }
    throw e;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onParent);
  }
}

type Props = {
  fingerprint: string;
  /** `dock` = on-map panel (no «На карте»); `page` = full /investigate. */
  variant: 'page' | 'dock';
  relatedTo?: (item: AnomalyEvent) => string;
  onAcked?: (item: AnomalyEvent) => void;
};

export function InvestigateAlertCard({
  fingerprint,
  variant,
  relatedTo = anomalyMapHref,
  onAcked,
}: Props) {
  const { toast } = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();
  const moreRef = useRef<HTMLDetailsElement>(null);
  const [item, setItem] = useState<AnomalyEvent | null>(null);
  const [related, setRelated] = useState<AnomalyEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadMessage, setLoadMessage] = useState('');
  const [directory, setDirectory] = useState<UserDirectoryEntry[]>([]);
  const [acking, setAcking] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [closeLeft, setCloseLeft] = useState(5);
  const [assigning, setAssigning] = useState(false);
  const [assignDraft, setAssignDraft] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [savingTpl, setSavingTpl] = useState(false);
  const [peerLines, setPeerLines] = useState<MapLine[]>([]);
  const [peersSettled, setPeersSettled] = useState(false);
  const [huntDraft, setHuntDraft] = useState<HuntMapState | null>(null);
  const [statusNote, setStatusNote] = useState('');

  const load = useCallback(
    async (fp: string, signal?: AbortSignal) => {
      setLoading(true);
      setMissing(false);
      setLoadError(false);
      setLoadMessage('');
      setItem(null);
      setRelated([]);
      setPeerLines([]);
      setPeersSettled(false);
      setConfirmClose(false);
      setAssignDraft(null);
      setActionError('');
      setStatusNote('Загрузка алерта…');
      try {
        const found = await findAnomalyByFingerprint(fp, signal);
        if (signal?.aborted) return;
        setItem(found.item);
        setRelated(found.related);
        setMissing(!found.item);
        setStatusNote(found.item ? '' : 'Алерт не найден');
      } catch (e) {
        if (signal?.aborted || (e instanceof Error && e.name === 'AbortError')) return;
        const timedOut = e instanceof Error && e.name === 'TimeoutError';
        const message = timedOut
          ? 'Загрузка заняла слишком много времени.'
          : 'Не удалось загрузить алерт.';
        setItem(null);
        setMissing(false);
        setLoadError(true);
        setLoadMessage(message);
        setStatusNote(timedOut ? 'Загрузка заняла слишком много времени' : 'Ошибка загрузки');
        toast(timedOut ? message : operatorError(e, 'Не удалось загрузить алерт'), 'error');
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [toast],
  );

  useEffect(() => {
    const ac = new AbortController();
    void load(fingerprint, ac.signal);
    return () => ac.abort();
  }, [fingerprint, load]);

  useEffect(() => {
    let cancelled = false;
    void listUserDirectory()
      .then((data) => {
        if (!cancelled) setDirectory(data.users || []);
      })
      .catch(() => {
        if (!cancelled) setDirectory([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loading || !item || anomalyEventsQuery(item)) return;
    setPeersSettled(true);
  }, [loading, item]);

  useEffect(() => {
    if (variant !== 'page' || !item) return;
    const code = eventCodeLabel(item);
    document.title = code
      ? `ГеоАтлас: Разбор алерта — ${code}`
      : 'ГеоАтлас: Разбор алерта';
  }, [variant, item]);

  useEffect(() => {
    if (!confirmClose) return;
    setCloseLeft(5);
    const tick = window.setInterval(() => {
      setCloseLeft((n) => Math.max(0, n - 1));
    }, 1000);
    const stop = window.setTimeout(() => setConfirmClose(false), 5000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(stop);
    };
  }, [confirmClose]);

  const fioByUsername = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of directory) {
      const fio = (u.full_name || '').trim();
      if (u.username && fio) map.set(u.username, fio);
    }
    if (user?.username) {
      const selfFio = (user.full_name || '').trim();
      if (selfFio) map.set(user.username, selfFio);
    }
    return map;
  }, [directory, user?.full_name, user?.username]);

  const personLabel = useCallback(
    (username: string | undefined | null) => {
      const login = (username || '').trim();
      if (!login) return '';
      return fioByUsername.get(login) || login;
    },
    [fioByUsername],
  );

  const assigneeOptions = useMemo(() => {
    const names = new Set(directory.map((u) => u.username));
    if (user?.username) names.add(user.username);
    if (item?.assigned_to) names.add(item.assigned_to);
    if (item?.ack_by) names.add(item.ack_by);
    return [...names]
      .filter(Boolean)
      .map((username) => ({ username, label: personLabel(username) || username }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ru'));
  }, [directory, item?.ack_by, item?.assigned_to, personLabel, user?.username]);

  async function copyText(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${label} скопирована`, 'success');
    } catch {
      toast('Не удалось скопировать в буфер', 'error');
    }
  }

  const closeAlert = useCallback(async () => {
    if (!item?.fingerprint || acking || item.acknowledged) return;
    setAcking(true);
    setActionError('');
    try {
      const res = await ackAnomaly(item.fingerprint);
      const closer = res.ack_by || user?.username || '';
      const next: AnomalyEvent = {
        ...item,
        acknowledged: true,
        ack_by: closer || item.ack_by,
        assigned_to: item.assigned_to || closer,
      };
      setItem(next);
      setConfirmClose(false);
      onAcked?.(next);
      setStatusNote('Алерт закрыт');
      toast(
        closer
          ? `Алерт закрыт (${personLabel(closer) || closer})`
          : 'Алерт закрыт',
        'success',
      );
    } catch (e) {
      const msg = operatorError(e, 'Не удалось закрыть алерт');
      setActionError(msg);
      toast(msg, 'error');
    } finally {
      setAcking(false);
    }
  }, [acking, item, onAcked, personLabel, toast, user?.username]);

  async function commitAssign(assignedTo: string) {
    if (!item?.fingerprint || assigning) return;
    setAssigning(true);
    setActionError('');
    try {
      await assignAnomaly(item.fingerprint, assignedTo);
      setItem((cur) => (cur ? { ...cur, assigned_to: assignedTo || undefined } : cur));
      setAssignDraft(null);
      toast(
        assignedTo
          ? `Назначено на ${personLabel(assignedTo) || assignedTo}`
          : 'Назначение снято',
        'success',
      );
    } catch (e) {
      const msg = operatorError(e, 'Не удалось назначить исполнителя');
      setActionError(msg);
      toast(msg, 'error');
    } finally {
      setAssigning(false);
    }
  }

  function onAssignPick(next: string) {
    if (!item || assigning) return;
    const prev = (item.assigned_to || '').trim();
    if (next === prev) {
      setAssignDraft(null);
      return;
    }
    if (!prev) {
      void commitAssign(next);
      return;
    }
    setAssignDraft(next);
  }

  function onDownloadCsv() {
    if (!item || peerLines.length === 0) {
      toast('Нет связей для выгрузки', 'error');
      return;
    }
    const safe = (item.fingerprint || 'peers').replace(/[^\w.-]+/g, '_').slice(0, 40);
    downloadTextFile(`geoatlas-peers-${safe}.csv`, peersLinesToCsv(peerLines));
    toast('CSV скачан', 'success');
  }

  async function onSaveTemplate() {
    if (!item) return;
    const query = anomalyEventsQuery(item);
    if (!query) {
      toast('Нет запроса для шаблона', 'error');
      return;
    }
    setSavingTpl(true);
    try {
      await createSearchTemplate({
        name: investigationTemplateName(item),
        query,
      });
      toast('Шаблон поиска сохранён', 'success');
    } catch (e) {
      toast(operatorError(e, 'Не удалось сохранить шаблон'), 'error');
    } finally {
      setSavingTpl(false);
    }
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const typing =
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (e.target as HTMLElement)?.isContentEditable;
      if (e.key === 'Escape') {
        if (assignDraft !== null) {
          setAssignDraft(null);
          e.preventDefault();
          return;
        }
        if (confirmClose) {
          setConfirmClose(false);
          e.preventDefault();
          return;
        }
        if (moreRef.current?.open) {
          moreRef.current.open = false;
          e.preventDefault();
        }
        return;
      }
      if (typing || !item) return;
      if (e.key === 'c' || e.key === 'C') {
        if (item.acknowledged || acking) return;
        e.preventDefault();
        if (confirmClose) void closeAlert();
        else {
          setActionError('');
          setConfirmClose(true);
        }
        return;
      }
      if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        if (variant === 'page') {
          rememberMapAlert(item);
          navigate(anomalyMapHref(item));
        } else {
          navigate(investigateHref(fingerprint));
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [acking, assignDraft, closeAlert, confirmClose, fingerprint, item, navigate, variant]);

  const acked = Boolean(item?.acknowledged);
  const mapHref = item ? anomalyMapHref(item) : '/';
  const fullHref = investigateHref(fingerprint);
  const shareHref = variant === 'dock' ? mapHref : fullHref;
  const desc = item ? formatAnomalyDescription(item) : null;
  const peersHours = item ? anomalyPeersHours(item) : 0;
  const periodLabel = item ? anomalyPeersPeriodLabel(item) : '';
  const periodQuery = item ? anomalyPeersPeriodQuery(item) : '';
  const windowLabel = item
    ? formatAnomalyWindow(item.window_start, item.window_end, { withDay: peersHours > 24 })
    : { label: 'н/д', title: '' };
  const networkFallback = item ? anomalyNetworkFallback(item) : '';
  const srcLabel = item
    ? anomalyEndpointLabel(item.src_ip, item.src_city, item.src_country, networkFallback)
    : '';
  const dstLabel = item
    ? anomalyEndpointLabel(item.dst_ip, item.dst_city, item.dst_country)
    : '';
  const templateQuery = item ? anomalyEventsQuery(item) : '';
  const statusChip = !item
    ? ''
    : acked
      ? item.ack_by
        ? `Закрыт (${personLabel(item.ack_by) || item.ack_by})`
        : 'Закрыт'
      : 'Открыт';

  const peersBlock =
    item && templateQuery ? (
      <section className="investigate-peers-surface" aria-label={COPY.peersHead}>
        <AnomalyPeersPanel
          item={item}
          initialVisible={12}
          onLinesLoaded={(lines) => {
            setPeerLines(lines);
            setPeersSettled(true);
          }}
          toolbar={
            <button
              type="button"
              className="btn sm"
              disabled={peerLines.length === 0}
              title={peerLines.length === 0 ? 'Нет связей для выгрузки' : 'Скачать CSV связей'}
              onClick={onDownloadCsv}
            >
              Скачать CSV
            </button>
          }
        />
      </section>
    ) : null;

  const openMap = () => {
    if (item) rememberMapAlert(item);
  };

  return (
    <>
      <p className="visually-hidden" role="status" aria-live="polite">
        {statusNote}
      </p>

      {loading ? (
        <div className="investigate-skeleton" aria-hidden="true">
          <p className="hint investigate-loading">Загрузка алерта…</p>
          <div className="investigate-skeleton-line w40" />
          <div className="investigate-skeleton-line w80" />
          <div className="investigate-skeleton-line w60" />
          <div className="investigate-skeleton-block" />
        </div>
      ) : null}

      {!loading && loadError ? (
        <p className="hint warn-banner">
          {loadMessage || 'Не удалось загрузить алерт.'}{' '}
          <button type="button" className="btn sm" onClick={() => void load(fingerprint)}>
            Повторить
          </button>
        </p>
      ) : null}

      {!loading && missing ? (
        <p className="hint warn-banner">
          Алерт не найден за последние 7 суток (или уже недоступен в журнале).
          {variant === 'page' ? (
            <>
              {' '}
              Вернитесь к <Link to="/anomalies">списку</Link>.
            </>
          ) : null}
          <span className="investigate-fp-detail mono">{fingerprint}</span>
        </p>
      ) : null}

      {item && desc ? (
        <>
          {variant === 'page' ? (
            <p className="investigate-back">
              <Link to={mapHref} title={`${COPY.mapHint} (G)`} onClick={openMap}>
                ← На карту
              </Link>
            </p>
          ) : null}
          <section
            className={`investigate-card${variant === 'dock' ? ' is-dock' : ''}${acked ? ' is-acked' : ''}`}
          >
            <div className="investigate-card-head">
              <span className={`anomaly-sev-badge sev-${item.severity || 'warn'}`}>
                {severityLabel(item.severity)}
              </span>
              <span className="investigate-code">{eventCodeLabel(item)}</span>
              <span className={`anomaly-status-chip${acked ? ' is-closed' : ' is-open'}`}>
                {statusChip}
              </span>
              <span className="hint" title={item.detected_at ? fmtDate(item.detected_at) : undefined}>
                {item.detected_at ? fmtDate(item.detected_at) : 'н/д'}
              </span>
            </div>

            <div className="investigate-headline">
              <h2 className="investigate-title">{desc.subject}</h2>
              {desc.detail ? <p className="investigate-detail mono">{desc.detail}</p> : null}
              {desc.delta ? <p className="investigate-delta">{desc.delta}</p> : null}
            </div>

            {variant === 'dock' ? peersBlock : null}

            <div className="investigate-meta-groups">
              <dl className="investigate-meta" aria-label="Где">
                {srcLabel ? (
                  <div>
                    <dt>Источник</dt>
                    <dd
                      className={
                        item.src_ip || (networkFallback && srcLabel === networkFallback)
                          ? 'mono'
                          : undefined
                      }
                    >
                      {srcLabel}
                    </dd>
                  </div>
                ) : null}
                {dstLabel ? (
                  <div>
                    <dt>{dstMetaLabel(item)}</dt>
                    <dd className={item.dst_ip ? 'mono' : undefined}>{dstLabel}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Событий</dt>
                  <dd className="mono">{fmtNumber(item.event_count || 0)}</dd>
                </div>
                <div>
                  <dt>Окно срабатывания</dt>
                  <dd>
                    <span title={windowLabel.title || undefined}>Окно {windowLabel.label}</span>
                    {' · связи и карта — '}
                    <span title={periodQuery || undefined}>{periodLabel}</span>
                  </dd>
                </div>
              </dl>
              <dl className="investigate-meta" aria-label="Кто">
                {networkFallback && networkFallback !== srcLabel ? (
                  <div>
                    <dt>Устройство</dt>
                    <dd className="mono">{networkFallback}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Исполнитель</dt>
                  <dd>
                    {acked ? (
                      personLabel(item.assigned_to || item.ack_by) || 'н/д'
                    ) : (
                      <>
                        <select
                          className="anomaly-assignee-select"
                          aria-label="ФИО исполнителя"
                          value={assignDraft ?? (item.assigned_to || '')}
                          disabled={assigning}
                          onChange={(e) => onAssignPick(e.target.value)}
                        >
                          <option value="">Не назначен</option>
                          {assigneeOptions.map((opt) => (
                            <option key={opt.username} value={opt.username} title={opt.username}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        {assignDraft !== null ? (
                          <div className="investigate-assign-confirm">
                            <button
                              type="button"
                              className="btn sm"
                              disabled={assigning}
                              onClick={() => void commitAssign(assignDraft)}
                            >
                              Подтвердить
                            </button>
                            <button
                              type="button"
                              className="btn sm ghost"
                              disabled={assigning}
                              onClick={() => setAssignDraft(null)}
                            >
                              Отмена
                            </button>
                          </div>
                        ) : null}
                      </>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Период связей / карты</dt>
                  <dd title={periodQuery || undefined}>{periodLabel}</dd>
                </div>
              </dl>
            </div>

            {variant === 'page' ? (
              <InvestigateMapPreview
                lines={peerLines}
                settled={peersSettled}
                mapHref={mapHref}
                onOpenMap={openMap}
              />
            ) : null}

            <div className="investigate-actions">
              {variant === 'page' ? (
                <Link to={mapHref} className="btn primary" title={`${COPY.mapHint} (G)`} onClick={openMap}>
                  На карте
                </Link>
              ) : (
                <Link to={fullHref} className="btn sm" title="Открыть разбор на отдельной странице (G)">
                  На всю страницу
                </Link>
              )}
              {!acked && confirmClose ? (
                <>
                  <button
                    type="button"
                    className="btn anomaly-confirm-close"
                    disabled={acking}
                    title={COPY.closeConfirmHint}
                    onClick={() => void closeAlert()}
                  >
                    Подтвердить
                  </button>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => setConfirmClose(false)}
                  >
                    Отмена
                  </button>
                  <span className="hint anomaly-confirm-timer">{closeLeft} с</span>
                </>
              ) : null}
              {!acked && !confirmClose ? (
                <button
                  type="button"
                  className="btn"
                  disabled={acking}
                  title={`${COPY.closeConfirmHint} (C)`}
                  onClick={() => setConfirmClose(true)}
                >
                  Закрыть
                </button>
              ) : null}
              <details ref={moreRef} className="anomaly-more investigate-more">
                <summary className="btn ghost">Ещё</summary>
                <div className="anomaly-more-menu" role="menu">
                  <button
                    type="button"
                    className="anomaly-more-item"
                    role="menuitem"
                    onClick={(e) => {
                      shutMore(e.currentTarget);
                      void copyText(
                        'Ссылка на разбор',
                        absoluteAppHref(shareHref.startsWith('/') ? shareHref : `/${shareHref}`),
                      );
                    }}
                  >
                    Ссылка на разбор
                  </button>
                  {variant === 'page' ? (
                    <button
                      type="button"
                      className="anomaly-more-item"
                      role="menuitem"
                      onClick={(e) => {
                        shutMore(e.currentTarget);
                        void copyText('Ссылка на карту', absoluteAppHref(mapHref));
                      }}
                    >
                      Ссылка на карту
                    </button>
                  ) : null}
                  <div className="anomaly-more-sep" />
                  <button
                    type="button"
                    className="anomaly-more-item"
                    role="menuitem"
                    disabled={savingTpl || !templateQuery}
                    title={templateQuery ? undefined : 'Нет запроса для шаблона'}
                    onClick={(e) => {
                      shutMore(e.currentTarget);
                      void onSaveTemplate();
                    }}
                  >
                    Сохранить шаблон
                  </button>
                  <button
                    type="button"
                    className="anomaly-more-item"
                    role="menuitem"
                    onClick={(e) => {
                      shutMore(e.currentTarget);
                      const m = item.map;
                      setHuntDraft(
                        mapViewToHuntState({
                          period: m?.period || '1d',
                          periodFrom: '',
                          periodTo: '',
                          groupBy: m?.group || 'city',
                          filter: (m?.filter as 'all' | 'allowed' | 'blocked') || 'all',
                          search: m?.q || templateQuery || '',
                          focusedCountry: m?.country || null,
                        }),
                      );
                    }}
                  >
                    Сохранить как охоту
                  </button>
                </div>
              </details>
            </div>

            {actionError ? (
              <p className="hint investigate-action-error" role="alert">
                {actionError}
              </p>
            ) : null}

            {related.length ? (
              <section className="investigate-related">
                <h3 className="card-title">Связанные алерты эпизода</h3>
                <ul className="investigate-related-list">
                  {related.map((r) => {
                    const subject = formatAnomalyDescription(r).subject;
                    const code = eventCodeLabel(r);
                    const place = subject && subject !== 'н/д' ? subject : code;
                    return (
                      <li key={r.fingerprint || r.code} className="investigate-related-row">
                        {r.fingerprint ? (
                          <Link to={relatedTo(r)} onClick={() => rememberMapAlert(r)}>
                            {place}
                          </Link>
                        ) : (
                          <span>{place}</span>
                        )}
                        {place !== code ? <span className="investigate-code">{code}</span> : null}
                        <span className={`anomaly-sev-badge sev-${r.severity || 'warn'}`}>
                          {severityLabel(r.severity)}
                        </span>
                        <span className="hint">{relTime(r.detected_at)}</span>
                        <span className={`anomaly-status-chip${r.acknowledged ? ' is-closed' : ' is-open'}`}>
                          {r.acknowledged ? 'Закрыт' : 'Открыт'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {variant === 'page' ? peersBlock : null}
          </section>
        </>
      ) : null}

      {huntDraft ? (
        <SaveHuntModal mapState={huntDraft} onClose={() => setHuntDraft(null)} />
      ) : null}
    </>
  );
}
