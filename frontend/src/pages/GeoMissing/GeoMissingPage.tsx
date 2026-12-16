import { FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  createGeoRange,
  downloadGeoRangesCsv,
  fetchGeoMissing,
  fetchGeoRanges,
  updateGeoRange,
  type GeoMissingRow as MissingRow,
  type GeoMissingSummary as Summary,
  type GeoRange,
} from '@/api/geo';
import { SettingsLayout } from '@/components/SettingsLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { TERM } from '@/lib/glossary';
import { fmtNumber } from '@/lib/format';
import { buildPeriodQuery } from '@/pages/Map/mapConstants';
import {
  actionHintForKind,
  geoCoordsValid,
  geoMissingEmptyDescription,
  geoMissingEmptyTitle,
  geoMissingKindLabel,
  geoMissingLogPlace,
  geoMissingSearchHit,
  isNullIsland,
} from './geoMissingDisplay';
import './geoMissing.css';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const TABLE_COLS = 8;
const BANNER_KEY = 'nm.geoMissing.bannerOpen';
const EXPORT_CONFIRM =
  'Выгрузить всю базу GeoIP в CSV? Это полный дамп диапазонов, не только IP с этой страницы.';
const NON_PUBLIC_CONFIRM =
  'Этот адрес обычно не ставят на карту. Всё равно открыть форму добавления в базу GeoIP?';

function ipv4ToUint(ip: string): number | null {
  const parts = String(ip || '').trim().split('.');
  if (parts.length !== 4) return null;
  let v = 0;
  for (let i = 0; i < 4; i++) {
    if (!/^\d+$/.test(parts[i])) return null;
    const n = Number(parts[i]);
    if (n < 0 || n > 255) return null;
    v = ((v << 8) >>> 0) + n;
  }
  return v >>> 0;
}

function parseNetworkBounds(network: string): { start: number; end: number } | null {
  const s = String(network || '').trim();
  if (!s) return null;
  if (s.includes('/')) {
    const slash = s.indexOf('/');
    const startBase = ipv4ToUint(s.slice(0, slash));
    const bits = parseInt(s.slice(slash + 1), 10);
    if (startBase === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return null;
    const hostBits = 32 - bits;
    const mask = bits === 0 ? 0 : (0xffffffff << hostBits) >>> 0;
    const start = (startBase & mask) >>> 0;
    const end = (start | (~mask >>> 0)) >>> 0;
    return { start, end };
  }
  if (s.includes('-')) {
    const dash = s.indexOf('-');
    let a = ipv4ToUint(s.slice(0, dash));
    let b = ipv4ToUint(s.slice(dash + 1));
    if (a === null || b === null) return null;
    if (a > b) {
      const t = a;
      a = b;
      b = t;
    }
    return { start: a, end: b };
  }
  const v = ipv4ToUint(s);
  if (v === null) return null;
  return { start: v, end: v };
}

function summarizeLocal(list: MissingRow[]): Summary {
  const by: Record<string, number> = {};
  let events = 0;
  for (const r of list) {
    const k = r.kind || 'unknown';
    by[k] = (by[k] || 0) + 1;
    events += Number(r.count) || 0;
  }
  return {
    unique_ips: list.length,
    events,
    by_kind: by,
    public_focus: by.public_unknown || 0,
  };
}

function useDialogA11y<T extends HTMLElement>(open: boolean, onDismiss: () => void) {
  const ref = useRef<T | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!open) return;
    const root = ref.current;
    if (!root) return;
    const prev = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const nodes = () => Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));
    (nodes()[0] ?? root).focus();

    const previouslyInert: HTMLElement[] = [];
    for (const el of Array.from(document.body.children)) {
      if (!(el instanceof HTMLElement) || el.contains(root) || el === root) continue;
      if (el.hasAttribute('inert')) continue;
      el.setAttribute('inert', '');
      previouslyInert.push(el);
    }

    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismissRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = nodes();
      if (!list.length) {
        e.preventDefault();
        root?.focus();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      for (const el of previouslyInert) el.removeAttribute('inert');
      prev?.focus();
    };
  }, [open]);

  return ref;
}

type FormState = {
  original_network: string;
  network: string;
  country: string;
  region: string;
  city: string;
  lat: string;
  lon: string;
};

type DialogMode = 'create' | 'edit';
type FieldErrors = Partial<Record<'network' | 'country' | 'lat' | 'lon', string>>;

export default function GeoMissingPage() {
  const { toast } = useToast();
  const navigate = useNavigate();
  const titleId = useId();
  const [period, setPeriod] = useState('7d');
  const [limit, setLimit] = useState('500');
  const [kind, setKind] = useState('all');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<MissingRow[]>([]);
  const [summary, setSummary] = useState<Summary>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [dialogIp, setDialogIp] = useState<string | null>(null);
  const [dialogMode, setDialogMode] = useState<DialogMode>('create');
  const [nullIslandCover, setNullIslandCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [bannerOpen, setBannerOpen] = useState(() => {
    try {
      return sessionStorage.getItem(BANNER_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [form, setForm] = useState<FormState>({
    original_network: '',
    network: '',
    country: '',
    region: '',
    city: '',
    lat: '',
    lon: '',
  });
  const dialogRef = useDialogA11y<HTMLFormElement>(Boolean(dialogIp), () => {
    if (!saving) setDialogIp(null);
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const periodQs = buildPeriodQuery(period, '', '').replace(/^&/, '');
      const data = await fetchGeoMissing(`${periodQs}&limit=${encodeURIComponent(limit)}`);
      setRows(data.items || []);
      setSummary(data.summary || {});
      setSelected(new Set());
      setLoadError('');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Не удалось загрузить IP без координат';
      setLoadError(msg);
      toast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [period, limit, toast]);

  useEffect(() => {
    document.title = 'ГеоАтлас: Без координат';
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (kind !== 'all' && r.kind !== kind) return false;
      return geoMissingSearchHit(search, r.ip, r.sample_peer);
    });
  }, [rows, kind, search]);

  const displaySummary = useMemo(() => {
    if (kind === 'all' && !search.trim()) return summary;
    return summarizeLocal(filtered);
  }, [summary, filtered, kind, search]);

  const publicFocus = displaySummary.public_focus || displaySummary.by_kind?.public_unknown || 0;
  const showPublicBanner = publicFocus > 0;
  const listCapped = !loading && rows.length > 0 && rows.length >= Number(limit);
  const filterOn = kind !== 'all' || Boolean(search.trim());
  const filtersDirty = filterOn || period !== '7d' || limit !== '500';
  const publicFiltered = useMemo(
    () => filtered.filter((r) => r.kind === 'public_unknown'),
    [filtered],
  );
  const selectedPublic = useMemo(
    () => publicFiltered.filter((r) => selected.has(r.ip)),
    [publicFiltered, selected],
  );
  const allPublicSelected =
    publicFiltered.length > 0 && selectedPublic.length === publicFiltered.length;

  function resetFilters() {
    setSearch('');
    setKind('all');
    setPeriod('7d');
    setLimit('500');
  }

  function toggleBanner() {
    setBannerOpen((prev) => {
      const next = !prev;
      try {
        sessionStorage.setItem(BANNER_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function exportFullDb() {
    if (exporting) return;
    if (!window.confirm(EXPORT_CONFIRM)) return;
    setExporting(true);
    downloadGeoRangesCsv();
    toast('Выгрузка всей базы GeoIP началась. Файл появится в загрузках.', 'info');
    window.setTimeout(() => setExporting(false), 10_000);
  }

  async function copyPublic() {
    const ips = publicFiltered.map((r) => r.ip);
    if (!ips.length) {
      toast('Нет публичных IP в текущем фильтре', 'error');
      return;
    }
    const text = ips.join('\n');
    try {
      await navigator.clipboard.writeText(text);
      toast(`Скопировано IP: ${fmtNumber(ips.length)}`, 'success');
    } catch {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.left = '-9999px';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(area);
        if (ok) {
          toast(`Скопировано IP: ${fmtNumber(ips.length)}`, 'success');
          return;
        }
      } catch {
        /* fall through */
      }
      toast('Не удалось скопировать. Выделите список вручную или выгрузите CSV из базы.', 'error');
    }
  }

  function openCreate(row: MissingRow) {
    setDialogMode('create');
    setNullIslandCover(false);
    setFieldErrors({});
    setDialogIp(row.ip);
    setForm({
      original_network: '',
      network: row.ip,
      country: row.log_country || '',
      region: '',
      city: row.log_city || '',
      lat: '',
      lon: '',
    });
  }

  function openEdit(cover: GeoRange, ip: string) {
    const nullIsland = isNullIsland(cover.lat, cover.lon);
    setDialogMode('edit');
    setNullIslandCover(nullIsland);
    setFieldErrors({});
    setDialogIp(ip);
    setForm({
      original_network: cover.network || '',
      network: cover.network || '',
      country: cover.country || '',
      region: cover.region || '',
      city: cover.city || '',
      lat: nullIsland ? '' : String(cover.lat ?? ''),
      lon: nullIsland ? '' : String(cover.lon ?? ''),
    });
  }

  async function openForRow(row: MissingRow) {
    if (rowBusy) return;
    if (row.kind !== 'public_unknown' && !window.confirm(NON_PUBLIC_CONFIRM)) return;
    setRowBusy(row.ip);
    try {
      const data = await fetchGeoRanges({ ip: row.ip });
      const cover = (data.ranges || [])[0];
      if (data.ip_hit && cover?.network) {
        openEdit(cover, row.ip);
      } else {
        openCreate(row);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Не удалось проверить базу GeoIP', 'error');
      openCreate(row);
    } finally {
      setRowBusy(null);
    }
  }

  function openSelectedBulk() {
    const first = selectedPublic[0];
    if (!first) return;
    void openForRow(first);
  }

  function removeCoveredFromList(network: string) {
    const bounds = parseNetworkBounds(network);
    if (!bounds) return 0;
    const before = rows.length;
    const next = rows.filter((r) => {
      const v = ipv4ToUint(r.ip);
      if (v === null) return true;
      return !(v >= bounds.start && v <= bounds.end);
    });
    const removed = before - next.length;
    setRows(next);
    setSummary(summarizeLocal(next));
    setSelected((prev) => {
      const n = new Set(prev);
      for (const r of rows) {
        if (!next.some((x) => x.ip === r.ip)) n.delete(r.ip);
      }
      return n;
    });
    return removed;
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    const network = form.network.trim();
    const country = form.country.trim();
    const errors: FieldErrors = {};
    if (!network) errors.network = 'Укажите сеть';
    if (!country) errors.country = 'Укажите страну';
    const coords = geoCoordsValid(form.lat, form.lon);
    if (!coords.ok) {
      errors.lat = coords.message;
      errors.lon = coords.message;
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      toast(Object.values(errors)[0] || 'Проверьте поля', 'error');
      return;
    }
    if (!coords.ok) return;
    const body = {
      network,
      country,
      region: form.region.trim(),
      city: form.city.trim(),
      lat: coords.lat,
      lon: coords.lon,
    };
    setSaving(true);
    try {
      let savedNet = network;
      if (dialogMode === 'edit') {
        await updateGeoRange({
          original_network: form.original_network.trim() || network,
          ...body,
        });
        const removed = removeCoveredFromList(network);
        const editIp = dialogIp || network;
        toast(
          `Диапазон обновлён: ${network}${removed ? `; убрано из списка: ${fmtNumber(removed)}` : ''}`,
          'success',
          {
            action: {
              label: 'В базе',
              onClick: () => navigate(`/geo-ranges?ip=${encodeURIComponent(editIp)}`),
            },
          },
        );
      } else {
        const data = await createGeoRange(body);
        savedNet = data.entry?.network || data.added || network;
        const removed = removeCoveredFromList(savedNet);
        const createdIp = dialogIp || savedNet;
        toast(
          `Добавлено: ${savedNet}${data.ranges != null ? ` (всего: ${fmtNumber(data.ranges)})` : ''}${
            removed ? `; убрано из списка: ${fmtNumber(removed)}` : ''
          }`,
          'success',
          {
            action: {
              label: 'В базе',
              onClick: () => navigate(`/geo-ranges?ip=${encodeURIComponent(createdIp)}`),
            },
          },
        );
      }
      setDialogIp(null);
      void load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Не удалось сохранить диапазон', 'error');
    } finally {
      setSaving(false);
    }
  }

  const by = displaySummary.by_kind || {};
  const emptyTitle = geoMissingEmptyTitle({ filterOn, kind, search, period });
  const emptyDesc = geoMissingEmptyDescription({ filterOn, period });

  return (
    <SettingsLayout title="Без координат" plainTitle>
      <div className="page-content-inner">
        <p className="page-lead">
          Уникальные IP без координат на карте. Публичные — в базу GeoIP; приватные на карте обычно
          не нужны.
        </p>
        <div className="page-actions">
          <button type="button" className="btn ghost" onClick={() => void copyPublic()}>
            Копировать публичные{publicFiltered.length ? ` (${fmtNumber(publicFiltered.length)})` : ''}
          </button>
          <button
            type="button"
            className="btn ghost"
            disabled={exporting}
            onClick={exportFullDb}
            title="Полный дамп базы GeoIP, не только строки этой страницы"
          >
            {exporting ? 'Выгрузка…' : 'Выгрузить всю базу CSV…'}
          </button>
        </div>

        <div className="geo-missing-summary">
          <div className="geo-missing-stat">
            <div className="hint">Уникальных IP</div>
            <b>{fmtNumber(displaySummary.unique_ips)}</b>
          </div>
          <div className="geo-missing-stat">
            <div className="hint">Событий</div>
            <b>{fmtNumber(displaySummary.events)}</b>
          </div>
          <div className={`geo-missing-stat${publicFocus > 0 ? ' is-focus' : ''}`}>
            <div className="hint">Публичных без geo</div>
            <b>{fmtNumber(publicFocus)}</b>
          </div>
          <div className="geo-missing-stat">
            <div className="hint">Приватных</div>
            <b>{fmtNumber(by.private || 0)}</b>
          </div>
        </div>

        {listCapped ? (
          <p className="hint geo-missing-cap" role="status">
            Показаны {fmtNumber(rows.length)} из выборки (лимит {fmtNumber(Number(limit))}). Увеличьте
            лимит или сузьте период.
          </p>
        ) : null}

        {showPublicBanner ? (
          <div className="geo-missing-banner" role="status">
            <p className="geo-missing-banner-line">
              Публичные без точки на карте — в строке «Исправить». Диапазон с 0, 0 карта пропускает.
            </p>
            <button type="button" className="geo-missing-banner-toggle" onClick={toggleBanner}>
              {bannerOpen ? 'Свернуть' : 'Подробнее'}
            </button>
            {bannerOpen ? (
              <p className="geo-missing-banner-more">
                Если диапазон уже есть с координатами 0, 0 — правим существующую запись. Страна в логе —
                подсказка, не замена базы.
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="geo-missing-toolbar">
          <div className="field geo-missing-search">
            <label htmlFor="geo-missing-search">Поиск</label>
            <input
              id="geo-missing-search"
              type="search"
              placeholder={`IP или ${TERM.peer.toLowerCase()}…`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="field geo-missing-period">
            <label htmlFor="geo-missing-period">Период</label>
            <select
              id="geo-missing-period"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
            >
              <option value="15m">15 мин</option>
              <option value="1h">1 час</option>
              <option value="6h">6 часов</option>
              <option value="12h">12 часов</option>
              <option value="1d">1 день</option>
              <option value="3d">3 дня</option>
              <option value="7d">7 дней</option>
            </select>
          </div>
          <div className="field geo-missing-kind">
            <label htmlFor="geo-missing-kind">Тип</label>
            <select id="geo-missing-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="all">Все типы</option>
              <option value="public_unknown">Только публичные</option>
              <option value="private">Приватные</option>
              <option value="loopback">Петля</option>
              <option value="link_local">Канальный</option>
              <option value="multicast">Мультикаст</option>
              <option value="invalid">Некорректные</option>
            </select>
          </div>
          <div className="field geo-missing-limit">
            <label htmlFor="geo-missing-limit">Лимит</label>
            <select
              id="geo-missing-limit"
              value={limit}
              onChange={(e) => setLimit(e.target.value)}
            >
              {[200, 500, 1000, 2000].map((n) => (
                <option key={n} value={String(n)}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn" disabled={loading} onClick={() => void load()}>
            {loading ? 'Обновление…' : 'Обновить'}
          </button>
          {filtersDirty ? (
            <button type="button" className="btn ghost" onClick={resetFilters}>
              Сбросить фильтры
            </button>
          ) : null}
        </div>

        {selectedPublic.length > 0 ? (
          <div className="geo-missing-bulk">
            <button type="button" className="btn sm primary" onClick={openSelectedBulk}>
              Исправить выбранные ({fmtNumber(selectedPublic.length)})
            </button>
            <span className="hint">Откроется первый IP; один диапазон может закрыть несколько строк.</span>
          </div>
        ) : null}

        <div className="card table-wrap">
          <table className="geo-missing-table">
            <thead>
              <tr>
                <th scope="col">
                  {publicFiltered.length ? (
                    <label className="geo-missing-check">
                      <input
                        type="checkbox"
                        checked={allPublicSelected}
                        aria-label="Выбрать все публичные"
                        onChange={(e) => {
                          setSelected(
                            e.target.checked
                              ? new Set(publicFiltered.map((r) => r.ip))
                              : new Set(),
                          );
                        }}
                      />
                    </label>
                  ) : (
                    <span className="visually-hidden">Выбор</span>
                  )}
                </th>
                <th scope="col">IP</th>
                <th scope="col">Тип</th>
                <th scope="col" className="num">
                  Событий
                </th>
                <th scope="col" className="num" title="Источник / назначение">
                  Ист. / назн.
                </th>
                <th scope="col" className="geo-missing-peer" title={TERM.peerHint}>
                  {TERM.peer}
                  <span className="geo-missing-peer-hint">{TERM.peerHint}</span>
                </th>
                <th scope="col">В логе</th>
                <th scope="col">
                  <span className="visually-hidden">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(loading || loadError) && !rows.length ? (
                <TableLoadRows
                  cols={TABLE_COLS}
                  rows={5}
                  loading={loading}
                  error={loadError || undefined}
                  onRetry={() => void load()}
                />
              ) : !filtered.length ? (
                <tr>
                  <td colSpan={TABLE_COLS} className="empty">
                    <EmptyState
                      compact
                      title={emptyTitle}
                      description={emptyDesc}
                      action={
                        filterOn ? (
                          <button type="button" className="btn primary" onClick={resetFilters}>
                            Сбросить фильтры
                          </button>
                        ) : (
                          <>
                            {period !== '7d' ? (
                              <button
                                type="button"
                                className="btn primary"
                                onClick={() => setPeriod('7d')}
                              >
                                Период 7 дней
                              </button>
                            ) : null}{' '}
                            <Link className="btn" to="/geo-ranges">
                              База GeoIP
                            </Link>
                          </>
                        )
                      }
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const place = geoMissingLogPlace(r.log_city, r.log_country);
                  const publicRow = r.kind === 'public_unknown';
                  const busy = rowBusy === r.ip;
                  return (
                    <tr key={r.ip}>
                      <td>
                        {publicRow ? (
                          <label className="geo-missing-check">
                            <input
                              type="checkbox"
                              checked={selected.has(r.ip)}
                              aria-label={`Выбрать ${r.ip}`}
                              onChange={(e) => {
                                setSelected((prev) => {
                                  const n = new Set(prev);
                                  if (e.target.checked) n.add(r.ip);
                                  else n.delete(r.ip);
                                  return n;
                                });
                              }}
                            />
                          </label>
                        ) : null}
                      </td>
                      <td>
                        <span className="geo-missing-ip mono" title={r.ip}>
                          {r.ip}
                        </span>
                      </td>
                      <td className="geo-missing-meta">{geoMissingKindLabel(r.kind)}</td>
                      <td className="num">
                        <b>{fmtNumber(r.count)}</b>
                      </td>
                      <td className="num" title="источник / назначение">
                        {fmtNumber(r.as_src)} / {fmtNumber(r.as_dst)}
                      </td>
                      <td className="mono geo-missing-meta" title={r.sample_peer || undefined}>
                        {r.sample_peer || 'н/д'}
                      </td>
                      <td className="geo-missing-meta" title={place !== 'н/д' ? place : undefined}>
                        {place}
                      </td>
                      <td className="actions">
                        {!publicRow ? (
                          <span
                            className="hint geo-missing-row-hint"
                            title={actionHintForKind(r.kind)}
                          >
                            Не для карты
                          </span>
                        ) : null}
                        <button
                          type="button"
                          className="btn sm"
                          disabled={busy}
                          title={actionHintForKind(r.kind)}
                          onClick={() => void openForRow(r)}
                        >
                          {busy ? '…' : publicRow ? 'Исправить' : 'В базу'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {dialogIp ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) setDialogIp(null);
          }}
        >
          <form
            ref={dialogRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            onSubmit={(e) => void onSave(e)}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id={titleId}>
              {dialogMode === 'edit'
                ? `Исправить диапазон для ${dialogIp}`
                : `Добавить в GeoIP: ${dialogIp}`}
            </h3>
            {dialogMode === 'edit' ? (
              <p className="hint geo-missing-form-hint">
                IP уже покрыт диапазоном в базе
                {nullIslandCover
                  ? ' с координатами 0, 0 — карта его не показывает. Укажите реальную точку.'
                  : '. Меняем эту запись, а не создаём новую.'}{' '}
                <Link to={`/geo-ranges?ip=${encodeURIComponent(dialogIp)}`}>Открыть в базе</Link>
              </p>
            ) : (
              <p className="hint geo-missing-form-hint">
                Широта и долгота ставят точку на карту. Регион и город необязательны. Сеть: CIDR или
                диапазон.
              </p>
            )}
            {(
              [
                ['network', 'Сеть', true],
                ['country', 'Страна', true],
                ['region', 'Регион', false],
                ['city', 'Город', false],
                ['lat', 'Широта', true],
                ['lon', 'Долгота', true],
              ] as const
            ).map(([k, label, req]) => (
              <div className="field" key={k}>
                <label htmlFor={`geo-add-${k}`}>
                  {label}
                  {!req ? <span className="hint"> (необяз.)</span> : null}
                </label>
                <input
                  id={`geo-add-${k}`}
                  required={req}
                  aria-invalid={Boolean(fieldErrors[k as keyof FieldErrors]) || undefined}
                  placeholder={
                    k === 'network'
                      ? 'напр. 1.0.0.0/24'
                      : k === 'lat'
                        ? 'напр. −33.87'
                        : k === 'lon'
                          ? 'напр. 151.21'
                          : undefined
                  }
                  value={form[k]}
                  onChange={(e) => {
                    setForm({ ...form, [k]: e.target.value });
                    if (fieldErrors[k as keyof FieldErrors]) {
                      setFieldErrors((prev) => {
                        const next = { ...prev };
                        delete next[k as keyof FieldErrors];
                        return next;
                      });
                    }
                  }}
                />
                {k === 'network' ? (
                  <span className="geo-missing-field-hint">
                    Допустимо CIDR (<span className="mono">1.0.0.0/24</span>) или диапазон (
                    <span className="mono">1.0.0.0-1.0.0.255</span>).
                  </span>
                ) : null}
                {(k === 'lat' || k === 'lon') && !fieldErrors[k] ? (
                  <span className="geo-missing-field-hint">Пример координаты, не текущее значение.</span>
                ) : null}
                {fieldErrors[k as keyof FieldErrors] ? (
                  <span className="geo-missing-field-error" role="alert">
                    {fieldErrors[k as keyof FieldErrors]}
                  </span>
                ) : null}
              </div>
            ))}
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                disabled={saving}
                onClick={() => setDialogIp(null)}
              >
                Отмена
              </button>
              <button type="submit" className="btn primary" disabled={saving}>
                {saving ? 'Сохранение…' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </SettingsLayout>
  );
}
