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
import '@/pages/Anomalies/anomalies.css';
import './investigate.css';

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

export async function findAnomalyByFingerprint(
  fingerprint: string,
  signal?: AbortSignal,
): Promise<{ item: AnomalyEvent | null; related: AnomalyEvent[] }> {
  const data = await fetchAnomalies(
    {
      since: sinceIsoHoursAgo(168),
      include_acked: '1',
      limit: 200,
    },
    { signal, cache: 'no-store' },
  );
  const items = data.items || [];
  const item = items.find((row) => row.fingerprint === fingerprint) || null;
  const related =
    item?.episode_id != null && item.episode_id !== ''
      ? items.filter((row) => row.episode_id === item.episode_id && row.fingerprint !== item.fingerprint)
      : [];
  return { item, related };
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
  const titleRef = useRef<HTMLHeadingElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const moreRef = useRef<HTMLDetailsElement>(null);
  const [item, setItem] = useState<AnomalyEvent | null>(null);
  const [related, setRelated] = useState<AnomalyEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [directory, setDirectory] = useState<UserDirectoryEntry[]>([]);
  const [acking, setAcking] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [savingTpl, setSavingTpl] = useState(false);
  const [peerLines, setPeerLines] = useState<MapLine[]>([]);
  const [huntDraft, setHuntDraft] = useState<HuntMapState | null>(null);
  const [statusNote, setStatusNote] = useState('');

  const load = useCallback(
    async (fp: string, signal?: AbortSignal) => {
      setLoading(true);
      setMissing(false);
      setLoadError(false);
      setStatusNote('Загрузка алерта…');
      try {
        const found = await findAnomalyByFingerprint(fp, signal);
        if (signal?.aborted) return;
        setItem(found.item);
        setRelated(found.related);
        setMissing(!found.item);
        setPeerLines([]);
        setStatusNote(found.item ? '' : 'Алерт не найден');
      } catch (e) {
        if (signal?.aborted) return;
        setItem(null);
        setMissing(false);
        setLoadError(true);
        setStatusNote('Ошибка загрузки');
        toast(operatorError(e, 'Не удалось загрузить алерт'), 'error');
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
    if (loading) return;
    if (missing || loadError) {
      statusRef.current?.focus();
      return;
    }
    if (item) titleRef.current?.focus();
  }, [loading, missing, loadError, item?.fingerprint]);

  useEffect(() => {
    if (variant !== 'page' || !item) return;
    const code = eventCodeLabel(item);
    document.title = code
      ? `ГеоАтлас: Разбор алерта — ${code}`
      : 'ГеоАтлас: Разбор алерта';
  }, [variant, item]);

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
      onAcked?.(next);
      setStatusNote('Алерт закрыт');
      toast(
        closer
          ? `Алерт закрыт (${personLabel(closer) || closer})`
          : 'Алерт закрыт',
        'success',
      );
    } catch (e) {
      toast(operatorError(e, 'Не удалось закрыть алерт'), 'error');
    } finally {
      setAcking(false);
    }
  }, [acking, item, onAcked, personLabel, toast, user?.username]);

  async function onAssign(assignedTo: string) {
    if (!item?.fingerprint || assigning) return;
    const prev = (item.assigned_to || '').trim();
    if (prev === assignedTo) return;
    if (prev && prev !== assignedTo) {
      const ok = window.confirm(
        assignedTo
          ? `Сменить ответственного с «${personLabel(prev) || prev}» на «${personLabel(assignedTo) || assignedTo}»?`
          : `Снять назначение с «${personLabel(prev) || prev}»?`,
      );
      if (!ok) return;
    }
    setAssigning(true);
    try {
      await assignAnomaly(item.fingerprint, assignedTo);
      setItem((cur) =>
        cur ? { ...cur, assigned_to: assignedTo || undefined } : cur,
      );
      toast(
        assignedTo
          ? `Назначено на ${personLabel(assignedTo) || assignedTo}`
          : 'Назначение снято',
        'success',
      );
    } catch (e) {
      toast(operatorError(e, 'Не удалось назначить исполнителя'), 'error');
    } finally {
      setAssigning(false);
    }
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
      toast('Нет query для шаблона', 'error');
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
        if (moreRef.current?.open) {
          moreRef.current.open = false;
          e.preventDefault();
        }
        return;
      }
      if (typing || !item) return;
      if (e.key === 'c' || e.key === 'C') {
        if (!item.acknowledged) {
          e.preventDefault();
          void closeAlert();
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
  }, [closeAlert, fingerprint, item, navigate, variant]);

  const acked = Boolean(item?.acknowledged);
  const mapHref = item ? anomalyMapHref(item) : '/';
  const fullHref = investigateHref(fingerprint);
  const shareHref = variant === 'dock' ? mapHref : fullHref;
  const desc = item ? formatAnomalyDescription(item) : null;
  const windowLabel = item
    ? formatAnomalyWindow(item.window_start, item.window_end)
    : { label: 'н/д', title: '' };
  const peersHours = item ? anomalyPeersHours(item) : 0;
  const networkFallback = item ? anomalyNetworkFallback(item) : '';
  const srcLabel = item
    ? anomalyEndpointLabel(item.src_ip, item.src_city, item.src_country, networkFallback)
    : '';
  const dstLabel = item
    ? anomalyEndpointLabel(item.dst_ip, item.dst_city, item.dst_country)
    : '';

  const peersBlock =
    item && anomalyEventsQuery(item) ? (
      <section className="investigate-peers-surface" aria-label={COPY.peersHead}>
        <AnomalyPeersPanel
          item={item}
          initialVisible={12}
          onLinesLoaded={setPeerLines}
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

  return (
    <>
      <p className="visually-hidden" role="status" aria-live="polite">
        {statusNote}
      </p>

      {loading ? (
        <div className="investigate-skeleton" aria-hidden="true">
          <div className="investigate-skeleton-line w40" />
          <div className="investigate-skeleton-line w80" />
          <div className="investigate-skeleton-line w60" />
          <div className="investigate-skeleton-block" />
        </div>
      ) : null}

      {!loading && loadError ? (
        <p className="hint warn-banner" ref={statusRef} tabIndex={-1}>
          Не удалось загрузить алерт.{' '}
          <button type="button" className="btn sm" onClick={() => void load(fingerprint)}>
            Повторить
          </button>
        </p>
      ) : null}

      {!loading && missing ? (
        <p className="hint warn-banner" ref={statusRef} tabIndex={-1}>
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
          <section
            className={`investigate-card${variant === 'dock' ? ' is-dock' : ''}${acked ? ' is-acked' : ''}`}
          >
            <div className="investigate-card-head">
              <span className={`anomaly-sev-badge sev-${item.severity || 'warn'}`}>
                {severityLabel(item.severity)}
              </span>
              <span className="investigate-code">{eventCodeLabel(item)}</span>
              {acked ? (
                <span className="anomaly-status-chip is-closed">Закрыт</span>
              ) : (
                <span className="anomaly-status-chip is-open">Открыт</span>
              )}
              <span className="hint" title={item.detected_at ? fmtDate(item.detected_at) : undefined}>
                {item.detected_at ? fmtDate(item.detected_at) : 'н/д'}
              </span>
            </div>

            <div className="investigate-headline">
              <h2 className="investigate-title" ref={titleRef} tabIndex={-1}>
                {desc.subject}
              </h2>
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
                    <dt>Цель</dt>
                    <dd className={item.dst_ip ? 'mono' : undefined}>{dstLabel}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>Событий</dt>
                  <dd className="mono">{fmtNumber(item.event_count || 0)}</dd>
                </div>
                <div>
                  <dt>Окно срабатывания</dt>
                  <dd title={windowLabel.title || undefined}>{windowLabel.label}</dd>
                </div>
              </dl>
              <dl className="investigate-meta" aria-label="Кто">
                <div>
                  <dt>Статус</dt>
                  <dd>
                    <span className={`anomaly-status-chip${acked ? ' is-closed' : ' is-open'}`}>
                      {acked
                        ? item.ack_by
                          ? `Закрыт (${personLabel(item.ack_by) || item.ack_by})`
                          : 'Закрыт'
                        : 'Открыт'}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Исполнитель</dt>
                  <dd>
                    {acked ? (
                      personLabel(item.assigned_to || item.ack_by) || 'н/д'
                    ) : (
                      <select
                        className="anomaly-assignee-select"
                        aria-label="ФИО исполнителя"
                        value={item.assigned_to || ''}
                        disabled={assigning}
                        onChange={(e) => void onAssign(e.target.value)}
                      >
                        <option value="">Не назначен</option>
                        {assigneeOptions.map((opt) => (
                          <option key={opt.username} value={opt.username} title={opt.username}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Период связей / карты</dt>
                  <dd title="Совпадает с переходом «На карте»">
                    ≈{peersHours || 24} ч
                  </dd>
                </div>
              </dl>
            </div>

            <p className="hint investigate-period-note">
              Связи и переход на карту используют общий период (обычно сутки), а не узкое окно
              срабатывания.
            </p>

            <div className="investigate-actions">
              {variant === 'page' ? (
                <Link
                  to={mapHref}
                  className="btn primary"
                  title={`${COPY.mapHint} (G)`}
                  onClick={() => rememberMapAlert(item)}
                >
                  На карте
                </Link>
              ) : (
                <Link
                  to={fullHref}
                  className="btn sm"
                  title="Открыть разбор на отдельной странице (G)"
                >
                  На всю страницу
                </Link>
              )}
              {!acked ? (
                <button
                  type="button"
                  className="btn"
                  disabled={acking}
                  title={`${COPY.closeConfirmHint} (C)`}
                  onClick={() => void closeAlert()}
                >
                  Закрыть
                </button>
              ) : null}
              <details ref={moreRef} className="anomaly-more investigate-more">
                <summary className="btn ghost">Ещё</summary>
                <div className="anomaly-more-menu">
                  <button
                    type="button"
                    className="anomaly-more-item"
                    onClick={(e) => {
                      const root = e.currentTarget.closest('details') as HTMLDetailsElement | null;
                      if (root) root.open = false;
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
                      onClick={(e) => {
                        const root = e.currentTarget.closest('details') as HTMLDetailsElement | null;
                        if (root) root.open = false;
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
                    disabled={savingTpl || !anomalyEventsQuery(item)}
                    onClick={(e) => {
                      const root = e.currentTarget.closest('details') as HTMLDetailsElement | null;
                      if (root) root.open = false;
                      void onSaveTemplate();
                    }}
                  >
                    Сохранить шаблон
                  </button>
                  <button
                    type="button"
                    className="anomaly-more-item"
                    onClick={(e) => {
                      const root = e.currentTarget.closest('details') as HTMLDetailsElement | null;
                      if (root) root.open = false;
                      const m = item.map;
                      setHuntDraft(
                        mapViewToHuntState({
                          period: m?.period || '1d',
                          periodFrom: '',
                          periodTo: '',
                          groupBy: m?.group || 'city',
                          filter: (m?.filter as 'all' | 'allowed' | 'blocked') || 'all',
                          search: m?.q || anomalyEventsQuery(item) || '',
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

            <p className="hint investigate-shortcuts">
              Клавиши: <kbd>C</kbd> закрыть · <kbd>G</kbd>{' '}
              {variant === 'page' ? 'на карту' : 'на всю страницу'} · <kbd>Esc</kbd> свернуть «Ещё»
            </p>

            {related.length ? (
              <section className="investigate-related">
                <h3 className="card-title">Связанные алерты эпизода</h3>
                <ul className="investigate-related-list">
                  {related.map((r) => (
                    <li key={r.fingerprint || r.code} className="investigate-related-row">
                      {r.fingerprint ? (
                        <Link to={relatedTo(r)} onClick={() => rememberMapAlert(r)}>
                          {eventCodeLabel(r)}
                        </Link>
                      ) : (
                        <span>{eventCodeLabel(r)}</span>
                      )}
                      <span className={`anomaly-sev-badge sev-${r.severity || 'warn'}`}>
                        {severityLabel(r.severity)}
                      </span>
                      <span className="hint">{relTime(r.detected_at)}</span>
                      <span className={`anomaly-status-chip${r.acknowledged ? ' is-closed' : ' is-open'}`}>
                        {r.acknowledged ? 'Закрыт' : 'Открыт'}
                      </span>
                    </li>
                  ))}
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
