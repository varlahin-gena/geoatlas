import { FormEvent, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiFetchRaw } from '@/api/client';
import {
  addEnterpriseNet,
  clearGeoRanges,
  deleteEnterpriseNet,
  deleteGeoRange,
  downloadGeoRangesCsv,
  fetchEnterpriseNets,
  fetchGeoRanges,
  updateGeoRange,
  type EnterpriseNet,
  type GeoRange,
  type GeoRangesResponse,
} from '@/api/geo';
import { SettingsLayout } from '@/components/SettingsLayout';
import { EmptyState, TableLoadRows } from '@/components/Skeleton';
import { useToast } from '@/components/Toast';
import { resolveGeoSearch } from '@/lib/geoLookup';
import { fmtNumber } from '@/lib/format';
import { geoCoordsValid, isNullIsland } from '@/pages/GeoMissing/geoMissingDisplay';
import './geoRanges.css';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const ENT_HIT_LIMIT = 100;

/** Подписи из CSV/ручного ввода часто с `_` — для глаза показываем пробелы. */
function displayLabel(raw: string | undefined | null): string {
  return String(raw || '').replace(/_/g, ' ').trim();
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

export default function GeoRangesPage() {
  const { toast } = useToast();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'base' | 'enterprise'>('base');
  const [q, setQ] = useState('');
  const [ipSearch, setIpSearch] = useState(() => (params.get('ip') || '').trim());
  const [ipStatus, setIpStatus] = useState<{ mode: '' | 'hit' | 'miss'; text: string }>({
    mode: '',
    text: '',
  });
  const [rows, setRows] = useState<GeoRange[]>([]);
  const [totalInDb, setTotalInDb] = useState(0);
  const [shownCount, setShownCount] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [uploadMaxBytes, setUploadMaxBytes] = useState(0);
  const [uploadMaxRanges, setUploadMaxRanges] = useState(0);
  const [ipLookupActive, setIpLookupActive] = useState(false);
  const [textSearchActive, setTextSearchActive] = useState(false);
  const [edit, setEdit] = useState<GeoRange | null>(null);
  const [form, setForm] = useState({
    original_network: '',
    network: '',
    country: '',
    region: '',
    city: '',
    lat: '',
    lon: '',
  });
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [rangesLoading, setRangesLoading] = useState(true);
  const [rangesError, setRangesError] = useState('');
  const [enterpriseLoading, setEnterpriseLoading] = useState(true);
  const [enterpriseError, setEnterpriseError] = useState('');
  const geoFileRef = useRef<HTMLInputElement>(null);
  const [enterprise, setEnterprise] = useState<EnterpriseNet[]>([]);
  const [entSearch, setEntSearch] = useState('');
  const [entIP, setEntIP] = useState('');
  const [entHits, setEntHits] = useState<GeoRange[]>([]);
  const [entShown, setEntShown] = useState(0);
  const [entFiltered, setEntFiltered] = useState(0);
  const [entTruncated, setEntTruncated] = useState(false);
  const [entStatus, setEntStatus] = useState('');
  const [entBusy, setEntBusy] = useState(false);
  const [manualNet, setManualNet] = useState('');
  const [manualLabel, setManualLabel] = useState('');
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [entSearchTick, setEntSearchTick] = useState(0);
  const [markedFilter, setMarkedFilter] = useState('');
  const [clearOpen, setClearOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [uploadConfirmOpen, setUploadConfirmOpen] = useState(false);
  const [pendingUpload, setPendingUpload] = useState<File | null>(null);
  const [removeNet, setRemoveNet] = useState<EnterpriseNet | null>(null);
  const deleteTitleId = useId();
  const clearTitleId = useId();
  const editDialogRef = useDialogA11y<HTMLFormElement>(Boolean(edit) && !deleteOpen, () => {
    if (!busy && !deleteOpen) setEdit(null);
  });
  const clearDialogRef = useDialogA11y<HTMLDivElement>(clearOpen, () => {
    if (!busy) setClearOpen(false);
  });
  const deleteDialogRef = useDialogA11y<HTMLDivElement>(Boolean(deleteOpen && edit), () => {
    if (!busy) setDeleteOpen(false);
  });
  const uploadDialogRef = useDialogA11y<HTMLDivElement>(
    Boolean(uploadConfirmOpen && pendingUpload),
    () => {
      if (!busy) {
        setUploadConfirmOpen(false);
        setPendingUpload(null);
      }
    },
  );
  const unmarkDialogRef = useDialogA11y<HTMLDivElement>(Boolean(removeNet), () => {
    if (!entBusy) setRemoveNet(null);
  });

  const load = useCallback(async () => {
    const resolved = resolveGeoSearch(q, ipSearch);
    if (resolved.pending) {
      setIpStatus({
        mode: 'miss',
        text: resolved.pendingMessage || 'Допишите IP или подсеть',
      });
      setIpLookupActive(false);
      setTextSearchActive(false);
      setRows([]);
      setShownCount(0);
      setFilteredCount(0);
      setTruncated(false);
      setRangesError('');
      setRangesLoading(false);
      return;
    }
    if (resolved.error) {
      setIpStatus({ mode: 'miss', text: resolved.error });
      setIpLookupActive(false);
      setTextSearchActive(false);
      setRows([]);
      setShownCount(0);
      setFilteredCount(0);
      setTruncated(false);
      setRangesError('');
      setRangesLoading(false);
      return;
    }
    const lookup = Boolean(resolved.params?.ip);
    const subnetViaQ = Boolean(resolved.params?.q && resolved.ipLabel);
    const textQ = Boolean(resolved.params?.q) && !lookup && !subnetViaQ;
    setIpLookupActive(lookup || subnetViaQ);
    setTextSearchActive(textQ);
    if (!lookup && !subnetViaQ) {
      setIpStatus({ mode: '', text: '' });
    }
    setRangesLoading(true);
    try {
      const data = (await fetchGeoRanges(resolved.params)) as GeoRangesResponse & {
        shown?: number;
        filtered?: number;
        truncated?: boolean;
      };
      const list = data.ranges || [];
      setRows(list);
      setTotalInDb(Number(data.count) || list.length);
      const shown = Number(data.shown);
      const filtered = Number(data.filtered);
      setShownCount(Number.isFinite(shown) && shown >= 0 ? shown : list.length);
      setFilteredCount(Number.isFinite(filtered) && filtered >= 0 ? filtered : list.length);
      setTruncated(Boolean(data.truncated));
      setRangesError('');
      if (data.limits) {
        setUploadMaxBytes(Number(data.limits.upload_max_bytes) || 0);
        setUploadMaxRanges(Number(data.limits.upload_max_ranges) || 0);
      }
      if (lookup && resolved.ipLabel) {
        setIpStatus(
          data.ip_hit
            ? { mode: 'hit', text: `Найден диапазон для ${resolved.ipLabel}` }
            : { mode: 'miss', text: `Нет диапазона для ${resolved.ipLabel}` },
        );
      } else if (resolved.params?.q && resolved.ipLabel) {
        setIpStatus(
          list.length
            ? { mode: 'hit', text: `Найдено по подсети ${resolved.ipLabel}` }
            : { mode: 'miss', text: `Нет диапазона для ${resolved.ipLabel}` },
        );
      } else {
        setIpStatus({ mode: '', text: '' });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Ошибка';
      setRangesError(msg);
      toast(msg, 'error');
    } finally {
      setRangesLoading(false);
    }
  }, [ipSearch, q, toast]);

  const loadEnterprise = useCallback(async () => {
    setEnterpriseLoading(true);
    try {
      const data = await fetchEnterpriseNets();
      setEnterprise(data.items || []);
      setEnterpriseError('');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Ошибка загрузки сетей предприятия';
      setEnterpriseError(msg);
      toast(msg, 'error');
    } finally {
      setEnterpriseLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    document.title = 'ГеоАтлас: База GeoIP';
    const t = window.setTimeout(() => void load(), 300);
    return () => window.clearTimeout(t);
  }, [load]);

  useEffect(() => {
    void loadEnterprise();
  }, [loadEnterprise]);

  useEffect(() => {
    if (tab !== 'enterprise') return;
    const t = window.setTimeout(() => {
      void (async () => {
        const resolved = resolveGeoSearch(entSearch, entIP);
        if (resolved.pending) {
          setEntHits([]);
          setEntShown(0);
          setEntFiltered(0);
          setEntTruncated(false);
          setEntStatus(resolved.pendingMessage || 'Допишите IP или подсеть');
          return;
        }
        if (resolved.error) {
          setEntHits([]);
          setEntShown(0);
          setEntFiltered(0);
          setEntTruncated(false);
          setEntStatus(resolved.error);
          return;
        }
        if (!resolved.params) {
          setEntHits([]);
          setEntShown(0);
          setEntFiltered(0);
          setEntTruncated(false);
          setEntStatus('');
          return;
        }
        try {
          // Same API as «База GeoIP»: ?ip= or ?q=. Cap list size so marked nets stay reachable.
          const params = {
            ...resolved.params,
            limit: resolved.params.ip
              ? resolved.params.limit
              : Math.min(resolved.params.limit ?? ENT_HIT_LIMIT, ENT_HIT_LIMIT),
          };
          const data = (await fetchGeoRanges(params)) as GeoRangesResponse & {
            shown?: number;
            filtered?: number;
            truncated?: boolean;
          };
          const list = data.ranges || [];
          setEntHits(list);
          const shown = Number(data.shown);
          const filtered = Number(data.filtered);
          setEntShown(Number.isFinite(shown) && shown >= 0 ? shown : list.length);
          setEntFiltered(Number.isFinite(filtered) && filtered >= 0 ? filtered : list.length);
          setEntTruncated(Boolean(data.truncated));
          if (resolved.params.ip && resolved.ipLabel) {
            setEntStatus(
              data.ip_hit
                ? `Найден диапазон для ${resolved.ipLabel}`
                : `Нет диапазона для ${resolved.ipLabel}`,
            );
          } else if (resolved.ipLabel) {
            setEntStatus(
              list.length
                ? `Найдено по подсети ${resolved.ipLabel}`
                : `Нет диапазона для ${resolved.ipLabel}`,
            );
          } else {
            setEntStatus('');
          }
        } catch (e) {
          toast(e instanceof Error ? e.message : 'Ошибка поиска', 'error');
        }
      })();
    }, 300);
    return () => window.clearTimeout(t);
  }, [tab, entSearch, entIP, entSearchTick, toast]);

  const markedKeys = useMemo(() => {
    const s = new Set<string>();
    for (const n of enterprise) {
      if (n.start_ip != null && n.end_ip != null) s.add(`${n.start_ip}-${n.end_ip}`);
      if (n.network) s.add(n.network);
    }
    return s;
  }, [enterprise]);

  const filteredMarked = useMemo(() => {
    const needle = markedFilter.trim().toLowerCase();
    if (!needle) return enterprise;
    return enterprise.filter((n) => {
      const hay = [n.network, n.label, n.country, n.region, n.city]
        .map((v) => String(v || '').toLowerCase())
        .join(' ');
      return hay.includes(needle);
    });
  }, [enterprise, markedFilter]);

  function isMarked(r: GeoRange): boolean {
    if (r.start_ip != null && r.end_ip != null && markedKeys.has(`${r.start_ip}-${r.end_ip}`)) return true;
    return Boolean(r.network && markedKeys.has(r.network));
  }

  async function markRange(r: GeoRange) {
    const network = (r.network || '').trim();
    if (!network) {
      toast('Нет поля «Сеть»', 'error');
      return;
    }
    setEntBusy(true);
    try {
      await addEnterpriseNet({
        network,
        country: r.country,
        region: r.region,
        city: r.city,
        label: [r.city, r.region, r.country].filter(Boolean).join(', '),
      });
      toast(`Отмечено: ${network}`, 'success');
      await loadEnterprise();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Ошибка', 'error');
    } finally {
      setEntBusy(false);
    }
  }

  const unmarkedHits = useMemo(() => entHits.filter((r) => !isMarked(r)), [entHits, markedKeys]);

  async function markVisibleHits() {
    const batch = unmarkedHits.slice(0, ENT_HIT_LIMIT);
    if (!batch.length) {
      toast('Нечего отмечать на экране', 'info');
      return;
    }
    setEntBusy(true);
    let ok = 0;
    let fail = 0;
    try {
      for (const r of batch) {
        const network = (r.network || '').trim();
        if (!network) {
          fail += 1;
          continue;
        }
        try {
          await addEnterpriseNet({
            network,
            country: r.country,
            region: r.region,
            city: r.city,
            label: [r.city, r.region, r.country].filter(Boolean).join(', '),
          });
          ok += 1;
        } catch {
          fail += 1;
        }
      }
      if (ok) toast(`Отмечено: ${fmtNumber(ok)}`, 'success');
      if (fail) toast(`Не удалось: ${fmtNumber(fail)}`, 'error');
      await loadEnterprise();
    } finally {
      setEntBusy(false);
    }
  }

  function clearBaseFilters() {
    setQ('');
    setIpSearch('');
    setIpStatus({ mode: '', text: '' });
  }

  function clearEntFilters() {
    setEntSearch('');
    setEntIP('');
    setEntHits([]);
    setEntShown(0);
    setEntFiltered(0);
    setEntTruncated(false);
    setEntStatus('');
  }

  async function unmarkNet(n: EnterpriseNet) {
    if (n.start_ip == null || n.end_ip == null) return;
    setEntBusy(true);
    try {
      await deleteEnterpriseNet(n.start_ip, n.end_ip);
      toast('Снята отметка', 'success');
      await loadEnterprise();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Ошибка', 'error');
    } finally {
      setEntBusy(false);
    }
  }

  async function addManual(e: FormEvent) {
    e.preventDefault();
    const network = manualNet.trim();
    if (!network) {
      toast('Укажите CIDR или IP', 'error');
      return;
    }
    setEntBusy(true);
    try {
      await addEnterpriseNet({ network, label: manualLabel.trim() || undefined });
      setManualNet('');
      setManualLabel('');
      setShowManualAdd(false);
      toast(`Отмечено: ${network}`, 'success');
      await loadEnterprise();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Ошибка', 'error');
    } finally {
      setEntBusy(false);
    }
  }

  function openEdit(r: GeoRange) {
    const nullIsland = isNullIsland(r.lat, r.lon);
    setEdit(r);
    setForm({
      original_network: r.network || '',
      network: r.network || '',
      country: r.country || '',
      region: r.region || '',
      city: r.city || '',
      lat: nullIsland ? '' : r.lat != null ? String(r.lat) : '',
      lon: nullIsland ? '' : r.lon != null ? String(r.lon) : '',
    });
  }

  async function onSave(e: FormEvent) {
    e.preventDefault();
    const network = form.network.trim();
    const country = form.country.trim();
    if (!form.original_network.trim() || !network) {
      toast('Укажите сеть', 'error');
      return;
    }
    if (!country) {
      toast('Укажите страну', 'error');
      return;
    }
    const coords = geoCoordsValid(form.lat, form.lon);
    if (!coords.ok) {
      toast(coords.message, 'error');
      return;
    }
    const body = {
      original_network: form.original_network.trim(),
      network,
      country,
      region: form.region.trim(),
      city: form.city.trim(),
      lat: coords.lat,
      lon: coords.lon,
    };
    setBusy(true);
    try {
      const data = await updateGeoRange(body);
      setEdit(null);
      toast(`Сохранено: ${data.updated || body.network}`, 'success');
      void load();
    } catch (err) {
      toast(err instanceof Error ? `Не удалось сохранить: ${err.message}` : 'Ошибка', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function clearDatabase() {
    setBusy(true);
    try {
      const data = await clearGeoRanges();
      toast(
        `База очищена (было в индексе: ${fmtNumber(Number(data.index_before) || 0)}). Можно загрузить CSV.`,
        'success',
      );
      setClearOpen(false);
      void load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Ошибка очистки', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmDeleteRange() {
    const network = (form.original_network || form.network || edit?.network || '').trim();
    if (!network || busy) return;
    setBusy(true);
    try {
      const data = await deleteGeoRange(network);
      setDeleteOpen(false);
      setEdit(null);
      toast(
        `Удалено: ${data.deleted || network}${
          data.ranges != null ? ` (осталось: ${fmtNumber(data.ranges)})` : ''
        }`,
        'success',
      );
      void load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Не удалось удалить диапазон', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function uploadCsv(file: File, force = false) {
    if (uploadMaxBytes > 0 && file.size > uploadMaxBytes) {
      toast(
        `Файл ${fmtNumber(file.size)} байт больше лимита ${fmtNumber(uploadMaxBytes)}`,
        'error',
      );
      return;
    }
    if (!force && totalInDb >= 400_000) {
      setPendingUpload(file);
      setUploadConfirmOpen(true);
      return;
    }
    setUploadConfirmOpen(false);
    setPendingUpload(null);
    setBusy(true);
    try {
      const res = await apiFetchRaw('/upload-geo', {
        method: 'POST',
        headers: { 'Content-Type': 'text/csv' },
        body: file,
      });
      const ct = res.headers.get('content-type') || '';
      const data = ct.includes('application/json')
        ? await res.json().catch(() => ({}))
        : await res.text();
      if (!res.ok) {
        let msg =
          typeof data === 'object' && data && 'error' in data
            ? String((data as { error: unknown }).error)
            : `HTTP ${res.status}`;
        if (res.status === 502 || res.status === 504) {
          msg =
            'Загрузка оборвалась (часто нехватка памяти на большом CSV). Очистите базу на этой странице и повторите, либо залейте файл с сервера — см. справку GeoIP.';
        }
        throw new Error(msg);
      }
      const ranges =
        typeof data === 'object' && data && 'ranges' in data
          ? Number((data as { ranges: unknown }).ranges)
          : 0;
      toast(`GeoIP загружен${ranges ? `: ${fmtNumber(ranges)} диапазонов` : ''}`, 'success');
      void load();
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Ошибка загрузки', 'error');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!exporting) return;
    const timer = window.setTimeout(() => setExporting(false), 10_000);
    return () => window.clearTimeout(timer);
  }, [exporting]);

  function onExportCsv() {
    if (exporting || busy) return;
    setExporting(true);
    try {
      downloadGeoRangesCsv();
      toast(
        'Выгрузка началась. Файл появится в загрузках; если нет — проверьте блокировщик загрузок.',
        'info',
      );
    } catch (e) {
      setExporting(false);
      toast(e instanceof Error ? e.message : 'Не удалось начать выгрузку', 'error');
    }
  }

  const sliceHint =
    !ipLookupActive && !textSearchActive && totalInDb > shownCount
      ? `На экране первые ${fmtNumber(shownCount || rows.length)} из ${fmtNumber(totalInDb)}: уточните страну или IP.`
      : truncated && textSearchActive
        ? `Показаны первые ${fmtNumber(shownCount)} из ${fmtNumber(filteredCount)} по запросу.`
        : null;

  const overCapacity = totalInDb >= 400_000;

  return (
    <SettingsLayout title="База GeoIP" plainTitle>
      <div className="page-content-inner">
        <input
          ref={geoFileRef}
          type="file"
          accept=".csv,text/csv"
          className="visually-hidden"
          aria-label="Файл CSV базы GeoIP"
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void uploadCsv(f);
            e.target.value = '';
          }}
        />
        <nav
          className="geo-ranges-tabs"
          role="tablist"
          aria-label="Разделы базы GeoIP"
          onKeyDown={(e) => {
            if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
            e.preventDefault();
            setTab((t) => (t === 'base' ? 'enterprise' : 'base'));
          }}
        >
          <button
            type="button"
            role="tab"
            id="geo-tab-base"
            className={`btn${tab === 'base' ? ' is-active' : ''}`}
            aria-selected={tab === 'base'}
            aria-controls="geo-panel-base"
            tabIndex={tab === 'base' ? 0 : -1}
            onClick={() => setTab('base')}
          >
            Диапазоны
          </button>
          <button
            type="button"
            role="tab"
            id="geo-tab-enterprise"
            className={`btn${tab === 'enterprise' ? ' is-active' : ''}`}
            aria-selected={tab === 'enterprise'}
            aria-controls="geo-panel-enterprise"
            tabIndex={tab === 'enterprise' ? 0 : -1}
            onClick={() => setTab('enterprise')}
          >
            Сети предприятия{enterprise.length ? ` (${enterprise.length})` : ''}
          </button>
        </nav>
        {tab === 'enterprise' ? (
          <div
            id="geo-panel-enterprise"
            role="tabpanel"
            aria-labelledby="geo-tab-enterprise"
          >
            <p className="geo-ranges-hint-block">
              Отметьте сети организации. Без них детектор аномалий не запускается; с отметками алерты
              учитывают только трафик с/на эти подсети. Пометки сохраняются при загрузке GeoIP CSV.
            </p>
            <div className="geo-ranges-summary">
              <div className="geo-ranges-stat is-focus">
                <div className="hint">Отмечено</div>
                <b>{enterprise.length}</b>
              </div>
              <div className="geo-ranges-stat">
                <div className="hint">Показано в поиске</div>
                <b>
                  {entSearch.trim() || entIP.trim()
                    ? fmtNumber(entShown || entHits.length)
                    : '—'}
                </b>
              </div>
              {entFiltered > entShown && (entSearch.trim() || entIP.trim()) ? (
                <div className="geo-ranges-stat">
                  <div className="hint">Найдено</div>
                  <b>{fmtNumber(entFiltered)}</b>
                </div>
              ) : null}
            </div>
            <div className="geo-ranges-toolbar">
              <div className="field geo-ranges-search-text">
                <label htmlFor="geo-ent-text">Страна / регион / город</label>
                <input
                  id="geo-ent-text"
                  placeholder="Например Москва или RU…"
                  value={entSearch}
                  onChange={(e) => setEntSearch(e.target.value)}
                />
              </div>
              <div className="field geo-ranges-search-ip">
                <label htmlFor="geo-ent-ip">IP или подсеть</label>
                <input
                  id="geo-ent-ip"
                  placeholder="CIDR или диапазон…"
                  value={entIP}
                  onChange={(e) => setEntIP(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      setEntSearchTick((n) => n + 1);
                    }
                  }}
                />
              </div>
              {entStatus ? <span className="hint">{entStatus}</span> : null}
              {entSearch.trim() || entIP.trim() ? (
                <button type="button" className="btn ghost" onClick={clearEntFilters}>
                  Сбросить
                </button>
              ) : null}
              <button
                type="button"
                className="btn"
                aria-label="Повторить поиск"
                onClick={() => setEntSearchTick((n) => n + 1)}
              >
                Искать
              </button>
            </div>
            <section className="geo-ranges-marked-block" aria-labelledby="geo-marked-title">
              <h2 id="geo-marked-title" className="geo-ranges-section-title">
                Отмеченные сети
              </h2>
              <div className="geo-ranges-toolbar">
                <div className="field geo-ranges-search-text">
                  <label htmlFor="geo-marked-filter">Поиск в отмеченных</label>
                  <input
                    id="geo-marked-filter"
                    placeholder="Подпись, город, сеть…"
                    value={markedFilter}
                    onChange={(e) => setMarkedFilter(e.target.value)}
                  />
                </div>
                {markedFilter.trim() ? (
                  <span className="hint">
                    показано {fmtNumber(filteredMarked.length)} из {fmtNumber(enterprise.length)}
                  </span>
                ) : null}
                <button
                  type="button"
                  className="btn"
                  aria-expanded={showManualAdd}
                  onClick={() => setShowManualAdd((v) => !v)}
                >
                  {showManualAdd ? 'Скрыть добавление' : 'Добавить вручную'}
                </button>
              </div>
              {showManualAdd ? (
                <form className="geo-ranges-toolbar" onSubmit={addManual}>
                  <div className="field geo-ranges-search-text">
                    <label htmlFor="geo-manual-net">CIDR или IP</label>
                    <input
                      id="geo-manual-net"
                      placeholder="Например 10.20.0.0/16"
                      value={manualNet}
                      onChange={(e) => setManualNet(e.target.value)}
                    />
                  </div>
                  <div className="field geo-ranges-search-ip">
                    <label htmlFor="geo-manual-label">Подпись</label>
                    <input
                      id="geo-manual-label"
                      placeholder="Офис, ЦОД…"
                      value={manualLabel}
                      onChange={(e) => setManualLabel(e.target.value)}
                    />
                  </div>
                  <button type="submit" className="btn primary" disabled={entBusy}>
                    Отметить
                  </button>
                </form>
              ) : null}
              <div className="card table-wrap">
                <table className="geo-ranges-table is-marked">
                  <thead>
                    <tr>
                      <th scope="col">Сеть</th>
                      <th scope="col">Подпись</th>
                      <th scope="col">Страна</th>
                      <th scope="col">Город</th>
                      <th scope="col">
                        <span className="visually-hidden">Действия</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {enterpriseLoading || enterpriseError ? (
                      <TableLoadRows
                        cols={5}
                        rows={3}
                        loading={enterpriseLoading}
                        error={enterpriseError || undefined}
                        onRetry={() => void loadEnterprise()}
                      />
                    ) : !enterprise.length ? (
                      <tr>
                        <td colSpan={5} className="empty">
                          <EmptyState
                            compact
                            title="Ничего не отмечено"
                            description="Найдите диапазон в поиске ниже или добавьте CIDR вручную."
                          />
                        </td>
                      </tr>
                    ) : !filteredMarked.length ? (
                      <tr>
                        <td colSpan={5} className="empty">
                          <EmptyState compact title="Нет отмеченных сетей по запросу" />
                        </td>
                      </tr>
                    ) : (
                      filteredMarked.map((n) => (
                        <tr key={`${n.start_ip}-${n.end_ip}`}>
                          <td className="mono geo-cell" title={n.network}>
                            {n.network}
                          </td>
                          <td
                          className="geo-cell"
                          title={n.label || undefined}
                        >
                          {displayLabel(n.label)}
                        </td>
                          <td className="geo-cell" title={n.country || undefined}>
                            {n.country}
                          </td>
                          <td className="geo-cell" title={n.city || undefined}>
                            {n.city}
                          </td>
                          <td className="actions">
                            <button
                              type="button"
                              className="btn sm danger ghost"
                              disabled={entBusy}
                              onClick={() => setRemoveNet(n)}
                            >
                              Снять
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
            {(entSearch.trim() || entIP.trim()) ? (
              <section className="geo-ranges-hits-block" aria-labelledby="geo-hits-title">
                <div className="geo-ranges-hits-head">
                  <h2 id="geo-hits-title" className="geo-ranges-section-title">
                    Результаты поиска
                    {entTruncated || (entFiltered > entShown && entShown > 0) ? (
                      <span className="hint geo-ranges-section-meta">
                        {' '}
                        первые {fmtNumber(entShown || entHits.length)} из{' '}
                        {fmtNumber(entFiltered)}
                      </span>
                    ) : entHits.length ? (
                      <span className="hint geo-ranges-section-meta">
                        {' '}
                        {fmtNumber(entHits.length)}
                      </span>
                    ) : null}
                  </h2>
                  {unmarkedHits.length ? (
                    <button
                      type="button"
                      className="btn sm"
                      disabled={entBusy}
                      onClick={() => void markVisibleHits()}
                    >
                      Отметить все на экране ({fmtNumber(unmarkedHits.length)})
                    </button>
                  ) : null}
                </div>
                <div className="card table-wrap geo-ranges-hits">
                  <table className="geo-ranges-table is-hits">
                    <thead>
                      <tr>
                        <th scope="col">Сеть</th>
                        <th scope="col">Страна</th>
                        <th scope="col">Регион</th>
                        <th scope="col">Город</th>
                        <th scope="col">
                          <span className="visually-hidden">Действия</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {!entHits.length ? (
                        <tr>
                          <td colSpan={5} className="empty">
                            <EmptyState
                              compact
                              title={
                                entIP.trim()
                                  ? 'Нет совпадений по IP/подсети'
                                  : 'Нет диапазонов по запросу'
                              }
                              description={
                                entIP.trim()
                                  ? 'IP/подсеть не входит ни в один диапазон базы GeoIP.'
                                  : 'Измените текстовый запрос или очистите фильтр.'
                              }
                              action={
                                <button type="button" className="btn sm" onClick={clearEntFilters}>
                                  Сбросить поиск
                                </button>
                              }
                            />
                          </td>
                        </tr>
                      ) : (
                        entHits.map((r) => (
                          <tr key={`${r.network}-${r.start_ip}-${r.end_ip}`}>
                            <td className="mono geo-cell" title={r.network}>
                              {r.network}
                            </td>
                            <td className="geo-cell" title={r.country || undefined}>
                              {r.country}
                            </td>
                            <td className="geo-cell" title={r.region || undefined}>
                              {r.region}
                            </td>
                            <td className="geo-cell" title={r.city || undefined}>
                              {r.city}
                            </td>
                            <td className="actions">
                              {isMarked(r) ? (
                                <span className="hint">уже отмечен</span>
                              ) : (
                                <button
                                  type="button"
                                  className="btn sm"
                                  disabled={entBusy}
                                  onClick={() => void markRange(r)}
                                >
                                  Отметить
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            ) : null}
          </div>
        ) : (
          <div id="geo-panel-base" role="tabpanel" aria-labelledby="geo-tab-base">
            <p className="page-lead">
              База координат по IP-диапазонам. Правка строки: «Изменить».
              {overCapacity
                ? ' Полная замена: очистите базу в предупреждении ниже, затем загрузите CSV.'
                : ' Полная замена: загрузите новый CSV (при большой базе сначала очистка).'}
            </p>
            <div className="page-actions">
              {!overCapacity ? (
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => geoFileRef.current?.click()}
                >
                  {busy ? 'Загрузка…' : 'Загрузить CSV'}
                </button>
              ) : null}
              <button
                type="button"
                className="btn"
                disabled={busy || exporting}
                onClick={onExportCsv}
              >
                {exporting ? 'Выгрузка…' : 'Выгрузить всю базу CSV'}
              </button>
              {!overCapacity && totalInDb > 0 ? (
                <button
                  type="button"
                  className="btn danger ghost"
                  disabled={busy}
                  onClick={() => setClearOpen(true)}
                >
                  Очистить базу
                </button>
              ) : null}
            </div>
            <p className="hint geo-ranges-csv-help">
              Как обновить базу: выгрузите CSV при необходимости → очистите → загрузите новый файл.
              Точки без координат — в{' '}
              <Link to="/geo-missing">Без координат</Link>.
            </p>
            {overCapacity ? (
              <div className="geo-ranges-capacity" role="status">
                <p>
                  В базе уже {fmtNumber(totalInDb)} диапазонов
                  {uploadMaxRanges > 0 ? ` (лимит загрузки ≈ ${fmtNumber(uploadMaxRanges)})` : ''}.
                  Сначала очистите базу, затем загрузите CSV — иначе загрузка, скорее всего, не
                  пройдёт.
                  {uploadMaxBytes > 0
                    ? ` Лимит размера файла: ${(uploadMaxBytes / (1024 * 1024)).toFixed(0)} МиБ.`
                    : ''}
                </p>
                <div className="geo-ranges-capacity-actions">
                  <button
                    type="button"
                    className="btn danger"
                    disabled={busy}
                    onClick={() => setClearOpen(true)}
                  >
                    Очистить базу
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => geoFileRef.current?.click()}
                  >
                    {busy ? 'Загрузка…' : 'Загрузить CSV'}
                  </button>
                </div>
              </div>
            ) : null}
            <div className="geo-ranges-summary">
              <div className="geo-ranges-stat is-focus">
                <div className="hint">Диапазонов в базе</div>
                <b>{fmtNumber(totalInDb || rows.length)}</b>
              </div>
              <div className="geo-ranges-stat">
                <div className="hint">Показано</div>
                <b>{fmtNumber(shownCount || rows.length)}</b>
              </div>
              {textSearchActive && filteredCount > shownCount ? (
                <div className="geo-ranges-stat">
                  <div className="hint">Найдено</div>
                  <b>{fmtNumber(filteredCount)}</b>
                </div>
              ) : null}
            </div>
            {sliceHint ? <p className="geo-ranges-slice">{sliceHint}</p> : null}
            <p className="hint geo-ranges-offmap-legend">
              Координаты «—» (оранжевые строки) — 0, 0: на карте не появятся.
            </p>
            <div className="geo-ranges-toolbar">
              <div className="field geo-ranges-search-text">
                <label htmlFor="geo-base-text">Страна / регион / город</label>
                <input
                  id="geo-base-text"
                  placeholder="Например Москва или RU…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </div>
              <div className="field geo-ranges-search-ip">
                <label htmlFor="geo-base-ip">IP или подсеть</label>
                <input
                  id="geo-base-ip"
                  placeholder="CIDR или диапазон…"
                  value={ipSearch}
                  onChange={(e) => setIpSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void load();
                    }
                  }}
                />
              </div>
              {ipStatus.text ? (
                <span className={`geo-ranges-ip-status is-${ipStatus.mode || 'miss'}`}>
                  {ipStatus.text}
                </span>
              ) : null}
              {q.trim() || ipSearch.trim() ? (
                <button type="button" className="btn ghost" onClick={clearBaseFilters}>
                  Сбросить
                </button>
              ) : null}
              <button
                type="button"
                className="btn"
                aria-label="Повторить поиск"
                onClick={() => void load()}
              >
                Искать
              </button>
            </div>
            <div className="card table-wrap">
              <table className="geo-ranges-table is-base">
                <thead>
                  <tr>
                    <th scope="col">Сеть</th>
                    <th scope="col">Страна</th>
                    <th scope="col">Регион</th>
                    <th scope="col">Город</th>
                    <th scope="col">Широта</th>
                    <th scope="col">Долгота</th>
                    <th scope="col">
                      <span className="visually-hidden">Действия</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rangesLoading || rangesError ? (
                    <TableLoadRows
                      cols={7}
                      rows={5}
                      loading={rangesLoading}
                      error={rangesError || undefined}
                      onRetry={() => void load()}
                    />
                  ) : !rows.length ? (
                    <tr>
                      <td colSpan={7} className="empty">
                        <EmptyState
                          compact
                          title={
                            ipLookupActive
                              ? 'Нет совпадений по IP/подсети'
                              : textSearchActive
                                ? 'Нет диапазонов по запросу'
                                : 'База GeoIP пуста'
                          }
                          description={
                            ipLookupActive
                              ? 'IP/подсеть не входит ни в один диапазон базы GeoIP.'
                              : textSearchActive
                                ? 'Измените текстовый запрос или очистите фильтр.'
                                : 'Загрузите CSV или добавьте диапазоны со страницы «Без координат».'
                          }
                          action={
                            ipLookupActive || textSearchActive ? (
                              <button type="button" className="btn sm" onClick={clearBaseFilters}>
                                Сбросить фильтры
                              </button>
                            ) : (
                              <Link className="btn sm" to="/geo-missing">
                                Без координат
                              </Link>
                            )
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    rows.map((r) => {
                      const offMap = isNullIsland(r.lat, r.lon);
                      return (
                      <tr
                        key={`${r.network}-${r.start_ip}-${r.end_ip}`}
                        className={[
                          ipLookupActive ? 'ip-hit-row' : '',
                          offMap ? 'is-off-map' : '',
                        ]
                          .filter(Boolean)
                          .join(' ') || undefined}
                      >
                        <td className="mono geo-cell" title={r.network}>
                          {r.network}
                        </td>
                        <td className="geo-cell" title={r.country || undefined}>
                          {r.country}
                        </td>
                        <td className="geo-cell" title={r.region || undefined}>
                          {r.region}
                        </td>
                        <td className="geo-cell" title={r.city || undefined}>
                          {r.city}
                        </td>
                        <td
                          className={`mono geo-cell${offMap ? ' is-off-map-coord' : ''}`}
                          title={offMap ? 'На карте не появится: 0, 0' : undefined}
                          aria-label={offMap ? 'не на карте' : undefined}
                        >
                          {offMap ? '—' : r.lat}
                        </td>
                        <td
                          className={`mono geo-cell${offMap ? ' is-off-map-coord' : ''}`}
                          title={offMap ? 'На карте не появится: 0, 0' : undefined}
                          aria-label={offMap ? 'не на карте' : undefined}
                        >
                          {offMap ? '—' : r.lon}
                        </td>
                        <td className="actions">
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => openEdit(r)}
                          >
                            Изменить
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
        )}
      </div>
      {edit ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setEdit(null);
          }}
        >
          <form
            ref={editDialogRef}
            className="modal geo-ranges-edit-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="geo-edit-title"
            tabIndex={-1}
            onSubmit={(e) => void onSave(e)}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="geo-edit-title">Изменить диапазон GeoIP</h3>
            <p className="hint" style={{ marginTop: 0 }}>
              Широта и долгота ставят диапазон на карту. Регион и город необязательны.
              {isNullIsland(edit.lat, edit.lon)
                ? ' Сейчас 0, 0 — карта эту запись пропускает.'
                : ''}
            </p>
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
                <label htmlFor={`geo-edit-${k}`}>
                  {label}
                  {!req ? <span className="hint"> (необяз.)</span> : null}
                </label>
                <input
                  id={`geo-edit-${k}`}
                  required={req}
                  placeholder={k === 'lat' || k === 'lon' ? 'не 0, 0' : undefined}
                  value={form[k]}
                  onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                />
              </div>
            ))}
            <div className="modal-actions geo-ranges-edit-actions">
              <button
                type="button"
                className="btn danger ghost"
                disabled={busy}
                onClick={() => setDeleteOpen(true)}
              >
                Удалить
              </button>
              <span className="geo-ranges-edit-actions-spacer" aria-hidden="true" />
              <button type="button" className="btn" disabled={busy} onClick={() => setEdit(null)}>
                Отмена
              </button>
              <button type="submit" className="btn primary" disabled={busy}>
                {busy ? 'Сохранение…' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
      {deleteOpen && edit ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setDeleteOpen(false);
          }}
        >
          <div
            ref={deleteDialogRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={deleteTitleId}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id={deleteTitleId}>Удалить диапазон?</h3>
            <p className="hint" style={{ marginBottom: 16 }}>
              Сеть {form.original_network || edit.network || 'н/д'} будет удалена из базы GeoIP.
              Точки на карте для этих IP пропадут, пока не добавите диапазон снова. Это нельзя
              отменить.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => setDeleteOpen(false)}
              >
                Отмена
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => void confirmDeleteRange()}
              >
                {busy ? 'Удаление…' : 'Удалить'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {clearOpen ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setClearOpen(false);
          }}
        >
          <div
            ref={clearDialogRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={clearTitleId}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id={clearTitleId}>Очистить базу GeoIP?</h3>
            <p className="hint" style={{ marginBottom: 16 }}>
              Будет удалено {fmtNumber(totalInDb || rows.length)} диапазонов. Карта останется без
              координат, пока вы не загрузите CSV снова. Это нельзя отменить.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => setClearOpen(false)}
              >
                Отмена
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => void clearDatabase()}
              >
                {busy ? 'Очистка…' : 'Очистить базу'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {uploadConfirmOpen && pendingUpload ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) {
              setUploadConfirmOpen(false);
              setPendingUpload(null);
            }
          }}
        >
          <div
            ref={uploadDialogRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="geo-upload-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="geo-upload-title">Загрузить CSV поверх большой базы?</h3>
            <p className="hint" style={{ marginBottom: 16 }}>
              В базе уже {fmtNumber(totalInDb)} диапазонов. Полный CSV без очистки часто не
              принимается. Надёжнее сначала очистить базу.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  setUploadConfirmOpen(false);
                  setPendingUpload(null);
                }}
              >
                Отмена
              </button>
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  setClearOpen(true);
                  setUploadConfirmOpen(false);
                  setPendingUpload(null);
                }}
              >
                Очистить базу
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() => void uploadCsv(pendingUpload, true)}
              >
                Всё равно загрузить
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {removeNet ? (
        <div
          className="modal-backdrop show"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !entBusy) setRemoveNet(null);
          }}
        >
          <div
            ref={unmarkDialogRef}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="geo-unmark-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="geo-unmark-title">Снять отметку?</h3>
            <p className="hint" style={{ marginBottom: 16 }}>
              Сеть {removeNet.network || 'н/д'}
              {removeNet.label ? ` («${removeNet.label}»)` : ''} перестанет считаться сетью
              предприятия для детектора аномалий.
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn"
                disabled={entBusy}
                onClick={() => setRemoveNet(null)}
              >
                Отмена
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={entBusy}
                onClick={() => {
                  const n = removeNet;
                  setRemoveNet(null);
                  void unmarkNet(n);
                }}
              >
                Снять
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </SettingsLayout>
  );
}
