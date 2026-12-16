const KIND_LABELS: Record<string, string> = {
  public_unknown: 'Публичный',
  private: 'Приватный',
  loopback: 'Петля (loopback)',
  link_local: 'Канальный (link-local)',
  multicast: 'Мультикаст',
  invalid: 'Некорректный',
  unknown: 'Неизвестно',
};

export function geoMissingKindLabel(raw?: string): string {
  const key = (raw || '').trim();
  if (!key) return 'н/д';
  return KIND_LABELS[key] || key;
}

export function geoMissingLogPlace(city?: string, country?: string): string {
  const parts = [city, country].map((x) => (x || '').trim()).filter(Boolean);
  return parts.length ? parts.join(', ') : 'н/д';
}

/** Map treats 0,0 as «no coordinates». */
export function isNullIsland(lat?: number | string | null, lon?: number | string | null): boolean {
  const la = typeof lat === 'number' ? lat : parseFloat(String(lat ?? ''));
  const lo = typeof lon === 'number' ? lon : parseFloat(String(lon ?? ''));
  return Number.isFinite(la) && Number.isFinite(lo) && la === 0 && lo === 0;
}

export function geoCoordsValid(lat: string, lon: string): { ok: true; lat: number; lon: number } | { ok: false; message: string } {
  const la = parseFloat(lat);
  const lo = parseFloat(lon);
  if (!Number.isFinite(la) || !Number.isFinite(lo)) {
    return { ok: false, message: 'Укажите широту и долготу' };
  }
  if (la < -90 || la > 90) return { ok: false, message: 'Широта должна быть от −90 до 90' };
  if (lo < -180 || lo > 180) return { ok: false, message: 'Долгота должна быть от −180 до 180' };
  if (isNullIsland(la, lo)) {
    return {
      ok: false,
      message: 'Координаты 0, 0 карта не показывает — укажите реальную точку',
    };
  }
  return { ok: true, lat: la, lon: lo };
}

export function actionHintForKind(kind?: string): string {
  if (kind === 'public_unknown') return 'Исправить диапазон или добавить в базу';
  if (kind === 'private' || kind === 'loopback' || kind === 'link_local' || kind === 'multicast') {
    return 'Обычно не для карты';
  }
  return 'В базу GeoIP';
}

const IPV4_FULL = /^(?:\d{1,3}\.){3}\d{1,3}$/;

/** Full IPv4 query → exact match; otherwise substring. */
export function geoMissingSearchHit(
  query: string,
  ip?: string,
  peer?: string,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const ipText = String(ip || '').toLowerCase();
  const peerText = String(peer || '').toLowerCase();
  if (IPV4_FULL.test(q)) {
    return ipText === q || peerText === q;
  }
  return ipText.includes(q) || peerText.includes(q);
}

export function geoMissingEmptyTitle(opts: {
  filterOn: boolean;
  kind: string;
  search: string;
  period: string;
}): string {
  if (!opts.filterOn) {
    if (opts.period === '12h' || opts.period === '15m' || opts.period === '1h' || opts.period === '6h') {
      return 'За выбранный период пусто';
    }
    return 'Нет IP без координат';
  }
  if (opts.kind !== 'all' && !opts.search.trim()) {
    return `Нет «${geoMissingKindLabel(opts.kind)}» в текущей выборке`;
  }
  if (opts.search.trim()) {
    return `Нет совпадений по «${opts.search.trim()}»`;
  }
  return 'Нет IP без координат';
}

export function geoMissingEmptyDescription(opts: {
  filterOn: boolean;
  period: string;
}): string {
  if (!opts.filterOn) {
    if (opts.period === '12h' || opts.period === '15m' || opts.period === '1h' || opts.period === '6h') {
      return 'Попробуйте 7 дней — короткие окна часто выглядят «чисто», пока дыры ещё в трафике.';
    }
    return 'Смените период или откройте базу GeoIP.';
  }
  return 'Сбросьте фильтры или смените период, чтобы снова увидеть очередь.';
}
