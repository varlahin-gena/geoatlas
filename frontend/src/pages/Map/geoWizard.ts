/** Helpers for GeoIP first-run wizard (pure, unit-tested). */

export type GeoWizardStep = 'why' | 'upload' | 'done';

const GEO_WIZARD_LS_KEY = 'nm.geoWizardDismissed';
export const GEO_UPLOAD_LARGE_BYTES = 32 * 1024 * 1024;

export interface GeoStatus {
  count: number;
  indexReady: boolean;
  uploadMaxBytes: number;
  uploadMaxRanges: number;
}

export interface DryRunPreview {
  ranges: number;
  sample: Array<{
    start_ip?: number;
    end_ip?: number;
    country?: string;
    region?: string;
    city?: string;
    lat?: number;
    lon?: number;
  }>;
}

export function shouldShowGeoWizard(opts: {
  isAdmin: boolean;
  dismissed: boolean;
  geoCount: number | null;
  forceOpen?: boolean;
}): boolean {
  if (!opts.isAdmin) return false;
  if (opts.forceOpen) return true;
  if (opts.dismissed) return false;
  if (opts.geoCount === null) return false;
  return opts.geoCount === 0;
}

/** Curl/install filled the table while the intro is open. Do not steal the upload step. */
export function shouldSkipToGeoWizardDone(
  step: GeoWizardStep,
  geo: Pick<GeoStatus, 'count' | 'indexReady'> | null,
): boolean {
  return step === 'why' && geo != null && geo.count > 0 && geo.indexReady;
}

export function readLocalDismissed(): boolean {
  try {
    return localStorage.getItem(GEO_WIZARD_LS_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeLocalDismissed(dismissed: boolean): void {
  try {
    if (dismissed) localStorage.setItem(GEO_WIZARD_LS_KEY, '1');
    else localStorage.removeItem(GEO_WIZARD_LS_KEY);
  } catch {
    /* ignore */
  }
}

function abortError(signal?: AbortSignal): DOMException {
  const reason = signal?.reason;
  if (reason instanceof DOMException) return reason;
  return new DOMException('Aborted', 'AbortError');
}

/** Sleep that rejects with AbortError when `signal` is aborted (including already-aborted). */
export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError(signal));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(abortError(signal));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export function buildGeoCurlSnippet(origin: string, tokenPlaceholder = '$API_AUTH_TOKEN'): string {
  const base = origin.replace(/\/$/, '') || 'http://127.0.0.1';
  return [
    'cd /opt/geoatlas',
    'set -a; . ./.env; set +a',
    '',
    `curl -sS -w "\\nHTTP %{http_code}\\n" \\`,
    `  -H "Authorization: Bearer ${tokenPlaceholder}" \\`,
    `  -H "Content-Type: text/csv" \\`,
    `  --data-binary @/opt/geoatlas/geoip.csv \\`,
    `  "${base}/upload-geo"`,
  ].join('\n');
}

export function formatNetworkHint(startIp?: number, endIp?: number): string {
  if (startIp == null || endIp == null || !Number.isFinite(startIp) || !Number.isFinite(endIp)) {
    return 'н/д';
  }
  const a = uint32ToIPv4(startIp);
  const b = uint32ToIPv4(endIp);
  return a === b ? a : `${a}-${b}`;
}

function uint32ToIPv4(n: number): string {
  const x = n >>> 0;
  return `${(x >>> 24) & 255}.${(x >>> 16) & 255}.${(x >>> 8) & 255}.${x & 255}`;
}

type EmptyMapReason =
  | 'loading'
  | 'error'
  | 'no_events'
  | 'no_geo'
  | 'filtered'
  | 'search_error'
  | null;

export type EmptyMapActionKind =
  | 'open-geo-wizard'
  | 'open-geo-missing'
  | 'set-period-7d'
  | 'reset-filters'
  | 'clear-search'
  | 'retry-fetch';

type EmptyMapAction = {
  label: string;
  kind: EmptyMapActionKind;
};

export type EmptyMapOverlay = {
  reason: EmptyMapReason;
  title: string;
  text: string;
  action?: EmptyMapAction;
};

/** Operator-facing map fetch errors (no raw API / English leak). */
export function mapFetchErrorMessage(err: unknown): string {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = Number((err as { status?: number }).status);
    if (status === 429) {
      return 'Сервер перегружен запросом. Сузьте период или группировку и попробуйте снова.';
    }
    if (status === 503) {
      return 'Сервис временно недоступен. Подождите немного и повторите запрос.';
    }
    if (status >= 500) {
      return 'Ошибка сервера при загрузке карты. Повторите запрос или сузьте период.';
    }
    if (status === 400 || status === 422) {
      return 'Некорректный запрос карты. Проверьте поиск и фильтры.';
    }
    if (status === 401 || status === 403) {
      return 'Нет доступа к данным карты. Войдите снова или обратитесь к администратору.';
    }
  }
  if (err instanceof TypeError) {
    return 'Нет связи с сервером. Проверьте сеть и что служба ГеоАтлас запущена.';
  }
  return 'Не удалось загрузить карту. Повторите запрос или сузьте период.';
}

export function classifyEmptyMap(opts: {
  loading: boolean;
  fetchError: string | null;
  linesCount: number;
  visibleCount: number;
  rawPairs: number;
  skippedNoGeo: number;
  filterActive: boolean;
  searchError: string;
  isAdmin?: boolean;
}): EmptyMapOverlay | null {
  if (opts.loading) return null;
  if (opts.fetchError) {
    return {
      reason: 'error',
      title: 'Ошибка загрузки',
      text: opts.fetchError,
      action: { label: 'Повторить запрос', kind: 'retry-fetch' },
    };
  }
  if (opts.searchError) {
    return {
      reason: 'search_error',
      title: 'Ошибка поиска',
      text: opts.searchError,
      action: { label: 'Очистить поиск', kind: 'clear-search' },
    };
  }
  if (!opts.linesCount) {
    if (opts.rawPairs > 0 || opts.skippedNoGeo > 0) {
      if (opts.isAdmin) {
        return {
          reason: 'no_geo',
          title: 'Нет координат для карты',
          text: 'События за период есть, но у узлов нет GeoIP-координат. Загрузите базу GeoIP.',
          action: { label: 'Загрузить GeoIP', kind: 'open-geo-wizard' },
        };
      }
      return {
        reason: 'no_geo',
        title: 'Нет координат для карты',
        text:
          'События за период есть, но у узлов нет GeoIP-координат. Обратитесь к администратору для загрузки базы или посмотрите IP без координат.',
        action: { label: 'IP без координат', kind: 'open-geo-missing' },
      };
    }
    return {
      reason: 'no_events',
      title: 'Нет событий за период',
      text: 'Попробуйте расширить период, снизить порог событий или проверить приём логов.',
      action: { label: 'Период 7 дней', kind: 'set-period-7d' },
    };
  }
  if (!opts.visibleCount) {
    return {
      reason: 'filtered',
      title: 'Ничего не отображается',
      text: opts.filterActive
        ? 'Активные фильтры скрыли все связи.'
        : 'Все связи отфильтрованы текущими настройками.',
      action: { label: 'Сбросить фильтры', kind: 'reset-filters' },
    };
  }
  return null;
}
