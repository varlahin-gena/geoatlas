export const MAP_STYLE_DARK = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
export const MAP_STYLE_LIGHT = 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json';

export const COUNTRY_LABEL_MAX_RANK = 5;

export const DEFAULT_MAP_VIEW = Object.freeze({
  longitude: 20,
  latitude: 18,
  zoom: 1.8,
  pitch: 0,
  bearing: 0,
});

export const DEFAULT_GLOBE_VIEW = Object.freeze({
  longitude: 30,
  latitude: 20,
  zoom: 2.5,
  pitch: 0,
  bearing: 0,
});

export const LABEL_CHARSET = (
  'абвгдеёжзийклмнопрстуфхцчшщъыьэюя' +
  'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ' +
  'abcdefghijklmnopqrstuvwxyz' +
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ' +
  '0123456789' +
  ' .,-—()[]{}/:;«»"\'!?+*&#@%_'
).split('');

/** Full RU country map for heatmap/detail. */
export const COUNTRY_NAMES_RU: Record<string, string> = {
  Russia: 'Россия',
  'Russian Federation': 'Россия',
  RU: 'Россия',
  'United States': 'США',
  USA: 'США',
  US: 'США',
  'United States of America': 'США',
  'United Kingdom': 'Великобритания',
  GB: 'Великобритания',
  'Great Britain': 'Великобритания',
  Germany: 'Германия',
  DE: 'Германия',
  France: 'Франция',
  FR: 'Франция',
  Italy: 'Италия',
  IT: 'Италия',
  Spain: 'Испания',
  ES: 'Испания',
  Portugal: 'Португалия',
  Poland: 'Польша',
  PL: 'Польша',
  Ukraine: 'Украина',
  UA: 'Украина',
  Belarus: 'Беларусь',
  BY: 'Беларусь',
  Kazakhstan: 'Казахстан',
  KZ: 'Казахстан',
  China: 'Китай',
  CN: 'Китай',
  "People's Republic of China": 'Китай',
  Japan: 'Япония',
  JP: 'Япония',
  'South Korea': 'Южная Корея',
  Korea: 'Корея',
  'Republic of Korea': 'Южная Корея',
  'North Korea': 'КНДР',
  'Dem. Rep. Korea': 'КНДР',
  Turkey: 'Турция',
  TR: 'Турция',
  Netherlands: 'Нидерланды',
  NL: 'Нидерланды',
  Belgium: 'Бельгия',
  Luxembourg: 'Люксембург',
  Switzerland: 'Швейцария',
  Austria: 'Австрия',
  'Czech Republic': 'Чехия',
  Czechia: 'Чехия',
  'Czech Rep.': 'Чехия',
  Slovakia: 'Словакия',
  Hungary: 'Венгрия',
  Romania: 'Румыния',
  Bulgaria: 'Болгария',
  Greece: 'Греция',
  Serbia: 'Сербия',
  'Republic of Serbia': 'Сербия',
  Croatia: 'Хорватия',
  Slovenia: 'Словения',
  'Bosnia and Herz.': 'Босния и Герцеговина',
  'Bosnia and Herzegovina': 'Босния и Герцеговина',
  Sweden: 'Швеция',
  Norway: 'Норвегия',
  Finland: 'Финляндия',
  Denmark: 'Дания',
  Iceland: 'Исландия',
  Estonia: 'Эстония',
  Latvia: 'Латвия',
  Lithuania: 'Литва',
  Moldova: 'Молдова',
  'Republic of Moldova': 'Молдова',
  Georgia: 'Грузия',
  Armenia: 'Армения',
  Azerbaijan: 'Азербайджан',
  Uzbekistan: 'Узбекистан',
  Kyrgyzstan: 'Кыргызстан',
  Tajikistan: 'Таджикистан',
  Turkmenistan: 'Туркменистан',
  Iran: 'Иран',
  Iraq: 'Ирак',
  Syria: 'Сирия',
  Israel: 'Израиль',
  Lebanon: 'Ливан',
  Jordan: 'Иордания',
  'Saudi Arabia': 'Саудовская Аравия',
  'United Arab Emirates': 'ОАЭ',
  Qatar: 'Катар',
  Kuwait: 'Кувейт',
  Oman: 'Оман',
  Yemen: 'Йемен',
  Egypt: 'Египет',
  Libya: 'Ливия',
  Tunisia: 'Тунис',
  Algeria: 'Алжир',
  Morocco: 'Марокко',
  Sudan: 'Судан',
  'South Sudan': 'Южный Судан',
  'S. Sudan': 'Южный Судан',
  Ethiopia: 'Эфиопия',
  Kenya: 'Кения',
  Tanzania: 'Танзания',
  Uganda: 'Уганда',
  Nigeria: 'Нигерия',
  Ghana: 'Гана',
  Senegal: 'Сенегал',
  Mali: 'Мали',
  Niger: 'Нигер',
  Chad: 'Чад',
  Mauritania: 'Мавритания',
  Cameroon: 'Камерун',
  'Central African Republic': 'ЦАР',
  'Central African Rep.': 'ЦАР',
  'Democratic Republic of the Congo': 'ДР Конго',
  'Dem. Rep. Congo': 'ДР Конго',
  'Republic of the Congo': 'Конго',
  Congo: 'Конго',
  'South Africa': 'ЮАР',
  Angola: 'Ангола',
  Mozambique: 'Мозамбик',
  Namibia: 'Намибия',
  Botswana: 'Ботсвана',
  Zambia: 'Замбия',
  Zimbabwe: 'Зимбабве',
  Madagascar: 'Мадагаскар',
  India: 'Индия',
  Pakistan: 'Пакистан',
  Bangladesh: 'Бангладеш',
  'Sri Lanka': 'Шри-Ланка',
  Nepal: 'Непал',
  Bhutan: 'Бутан',
  Afghanistan: 'Афганистан',
  Mongolia: 'Монголия',
  Vietnam: 'Вьетнам',
  Cambodia: 'Камбоджа',
  Laos: 'Лаос',
  Thailand: 'Таиланд',
  Myanmar: 'Мьянма',
  Burma: 'Мьянма',
  Malaysia: 'Малайзия',
  Singapore: 'Сингапур',
  Indonesia: 'Индонезия',
  Philippines: 'Филиппины',
  Brunei: 'Бруней',
  Taiwan: 'Тайвань',
  Canada: 'Канада',
  Mexico: 'Мексика',
  Cuba: 'Куба',
  Guatemala: 'Гватемала',
  Honduras: 'Гондурас',
  Nicaragua: 'Никарагуа',
  'Costa Rica': 'Коста-Рика',
  Panama: 'Панама',
  'El Salvador': 'Сальвадор',
  Brazil: 'Бразилия',
  Argentina: 'Аргентина',
  Chile: 'Чили',
  Peru: 'Перу',
  Bolivia: 'Боливия',
  Paraguay: 'Парагвай',
  Uruguay: 'Уругвай',
  Colombia: 'Колумбия',
  Venezuela: 'Венесуэла',
  Ecuador: 'Эквадор',
  Guyana: 'Гайана',
  Suriname: 'Суринам',
  Australia: 'Австралия',
  'New Zealand': 'Новая Зеландия',
  'Papua New Guinea': 'Папуа — Новая Гвинея',
  Ireland: 'Ирландия',
  Cyprus: 'Кипр',
  Albania: 'Албания',
  'North Macedonia': 'Северная Македония',
  Macedonia: 'Северная Македония',
  Montenegro: 'Черногория',
  Kosovo: 'Косово',
  Greenland: 'Гренландия',
  Unknown: 'Неизвестно',
  Неизвестно: 'Неизвестно',
};

export function mapRuCountry(name: string | null | undefined): string {
  if (!name) return 'Неизвестно';
  return COUNTRY_NAMES_RU[name] || name;
}

export function cssRgb(varName: string, fallback = 0): [number, number, number] {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  const parts = raw
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => !Number.isNaN(n));
  return parts.length >= 3
    ? [parts[0], parts[1], parts[2]]
    : [fallback, fallback, fallback];
}

/** Like cssRgb, but falls back to a full RGB tuple when the token is missing (tests / SSR). */
export function cssRgbOr(
  varName: string,
  fallback: [number, number, number],
): [number, number, number] {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
    const parts = raw
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => !Number.isNaN(n));
    if (parts.length >= 3) return [parts[0], parts[1], parts[2]];
  } catch {
    /* no document */
  }
  return fallback;
}

/** Flat-map chrome ground — pins CARTO clear colour so dark UI never flashes white. */
function mapTokenBackgroundCss(): string {
  const rgb = cssRgb('--map-base-rgb');
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

/** CARTO Dark Matter / Positron land-as-background colours (kept for flat fallbacks). */
export function cartoLandBackgroundCss(theme: 'light' | 'dark' = 'dark'): string {
  return theme === 'light' ? '#fafaf8' : '#0e0e0e';
}

/**
 * Globe sphere fill when we draw continents ourselves (MapLibre GeoJSON land).
 * Matches CARTO `water` so the ocean reads even if vector water tiles fail.
 */
export function cartoOceanBackgroundCss(theme: 'light' | 'dark' = 'dark'): string {
  return theme === 'light' ? '#d4dadc' : '#2C353C';
}

export function globeLandFillCss(theme: 'light' | 'dark' = 'dark'): string {
  /* Token steps vs ocean (#2C353C / #d4dadc) so continents read on the sphere. */
  return theme === 'light' ? '#ffffff' : '#131209';}

/**
 * Flat map: chrome token (avoid white flash).
 * Globe remote `transformStyle`: undefined — do not clobber CARTO; we pin ocean after load.
 */
export function mapBasemapGroundCss(mode: 'map' | 'globe' = 'map'): string | undefined {
  return mode === 'globe' ? undefined : mapTokenBackgroundCss();
}

/** Paint to apply after mode switch / style settle (always a concrete colour). */
export function basemapPinColor(mode: 'map' | 'globe', theme: 'light' | 'dark' = 'dark'): string {
  return mode === 'globe' ? cartoOceanBackgroundCss(theme) : mapTokenBackgroundCss();
}

export function emptyStyleFallback(mode: 'map' | 'globe' = 'map', theme: 'light' | 'dark' = 'dark') {
  // Globe empty style uses ocean — continents come from ga-globe-land GeoJSON fill.
  // projection must be in the style JSON: MapLibre resets to mercator when omitted.
  const bg = mode === 'globe' ? cartoOceanBackgroundCss(theme) : mapTokenBackgroundCss();
  return {
    version: 8 as const,
    projection: { type: mode === 'globe' ? ('globe' as const) : ('mercator' as const) },
    sources: {},
    layers: [{ id: 'background', type: 'background' as const, paint: { 'background-color': bg } }],
  };
}

/**
 * CARTO Dark Matter / Positron (and globe) text layers — places, roads, water, POI.
 * Globe styles may use hyphenated ids; prefer matching any place/label symbol.
 */
export function isBasemapTextLabelLayer(id: string): boolean {
  const k = id.toLowerCase();
  return (
    k.startsWith('place_') ||
    k.startsWith('place-') ||
    k.startsWith('roadname_') ||
    k.startsWith('roadname-') ||
    k.startsWith('watername_') ||
    k.startsWith('watername-') ||
    k.startsWith('waterway_label') ||
    k.startsWith('waterway-label') ||
    k.startsWith('poi_') ||
    k.startsWith('poi-') ||
    k.includes('country') ||
    k.includes('continent') ||
    k.includes('state') ||
    k.includes('city') ||
    k.includes('settlement') ||
    k.includes('label') ||
    k === 'housenumber'
  );
}

/** Hide basemap EN text; RU names only via deck TextLayer «Названия стран». */
export function hideBasemapCountryLabels(map: {
  getStyle: () => { layers?: Array<{ id: string; type?: string }> } | undefined;
  getLayer: (id: string) => unknown;
  // Narrow key so MapLibre Map (typed layout props) is assignable in callers.
  setLayoutProperty: (id: string, key: 'visibility', value: 'none' | 'visible') => unknown;
}): void {
  const layers = map.getStyle()?.layers;
  if (!layers?.length) return;
  for (const layer of layers) {
    // Hide every basemap symbol layer — safer on globe where ids diverge from 2D.
    if (layer.type !== 'symbol') continue;
    if (!map.getLayer(layer.id)) continue;
    try {
      map.setLayoutProperty(layer.id, 'visibility', 'none');
    } catch {
      /* layer may disappear mid-style swap */
    }
  }
}

/** Backend period query: minutes/hours/days, not period=. */
export function buildPeriodQuery(
  period: string,
  periodFrom: string,
  periodTo: string,
): string {
  if (period === 'custom') {
    let q = '';
    if (periodFrom) {
      const from = new Date(periodFrom);
      if (!Number.isNaN(from.getTime())) q += `&from=${encodeURIComponent(from.toISOString())}`;
    }
    if (periodTo) {
      const to = new Date(periodTo);
      if (!Number.isNaN(to.getTime())) q += `&to=${encodeURIComponent(to.toISOString())}`;
    }
    return q;
  }
  // Legacy minute presets: map min window is 1h (ceil minutes → hours).
  const m = period.match(/^(\d+)m$/);
  if (m) {
    const mins = parseInt(m[1], 10);
    const hours = Math.max(1, Math.ceil(mins / 60));
    return `&hours=${hours}`;
  }
  const h = period.match(/^(\d+)h$/);
  if (h) return `&hours=${h[1]}`;
  const d = period.match(/^(\d+)d$/);
  if (d) return `&days=${parseInt(d[1], 10)}`;
  return '&days=1';
}
