import { fmtBytes, fmtNumber } from '@/lib/format';
import { mapRuCountry } from './mapConstants';
import { countryAliases } from './mapHeatmap';
import { reputationDetailRows } from './mapReputation';
import { hasCoords } from './mapLayers';
import type {
  DetailAction,
  DetailEndpoint,
  DetailSection,
  DetailState,
  MapLine,
  MapPoint,
  MapPointEntry,
} from './mapTypes';

export { fetchCountrySeries } from '@/api/events';

const colorByStatus: Record<string, string> = {
  allowed: 'green',
  blocked: 'red',
  unknown: '',
};

const statusLabelRu: Record<string, string> = {
  allowed: 'Разрешено',
  allow: 'Разрешено',
  accept: 'Разрешено',
  accepted: 'Разрешено',
  pass: 'Разрешено',
  permit: 'Разрешено',
  permitted: 'Разрешено',
  blocked: 'Заблокировано',
  block: 'Заблокировано',
  deny: 'Заблокировано',
  denied: 'Заблокировано',
  drop: 'Заблокировано',
  dropped: 'Заблокировано',
  reject: 'Заблокировано',
  rejected: 'Заблокировано',
  reset: 'Заблокировано',
  discard: 'Заблокировано',
  discarded: 'Заблокировано',
  unknown: 'Неизвестно',
};

/** Vendor last_action → RU; unknown values stay as-is for the chip. */
function firewallActionLabelRu(action: string | undefined | null): string {
  const key = (action || '').trim().toLowerCase();
  if (!key) return '';
  return statusLabelRu[key] || action || '';
}

function firewallActionKnown(action: string | undefined | null): boolean {
  const key = (action || '').trim().toLowerCase();
  return !!key && key in statusLabelRu;
}

/** Sentence form for the chip: «разрешено», not a bare vendor verb. */
function firewallActionSentence(action: string | undefined | null): string {
  const label = firewallActionLabelRu(action);
  if (!label || !firewallActionKnown(action)) return label;
  return label.charAt(0).toLocaleLowerCase('ru-RU') + label.slice(1);
}

export interface LineDetailOpts {
  points?: Record<string, MapPoint>;
  srcActions?: DetailAction[];
  dstActions?: DetailAction[];
  onOpenSrc?: () => void;
  onOpenDst?: () => void;
}

function lineEndpointView(
  side: {
    key: string;
    label?: string;
    port?: number | string;
    zone?: string;
    country?: string;
    city?: string;
  },
  groupBy: string,
  coarse: boolean,
): { primary: string; meta: string } {
  const showLabel = !!(side.label && side.label !== side.key);
  const primary = coarse && showLabel ? side.label || side.key : side.key;
  const bits: string[] = [];
  if (!coarse && showLabel) bits.push(side.label || '');
  if (side.port) bits.push(coarse ? `пример порта ${side.port}` : `порт ${side.port}`);
  if (side.zone) bits.push(side.zone);
  if (side.city && groupBy !== 'city' && groupBy !== 'city_country') bits.push(side.city);
  if (groupBy !== 'country' && groupBy !== 'continent') {
    const country = mapRuCountry(side.country);
    if (country && country !== 'Неизвестно') bits.push(country);
  }
  return { primary, meta: bits.filter(Boolean).join(' · ') };
}

export function buildLineDetail(
  line: MapLine,
  groupBy: string,
  opts: LineDetailOpts = {},
): DetailState {
  const coarse =
    groupBy === 'subnet' ||
    groupBy === 'city' ||
    groupBy === 'country' ||
    groupBy === 'continent' ||
    groupBy === 'city_country';
  const points = opts.points;
  const srcPoint = points?.[line.src];
  const dstPoint = points?.[line.dst];
  const status = line.status || '';
  const statusColor = colorByStatus[status] || '';
  const statusLabel = statusLabelRu[status] || status || 'н/д';
  const lastActionLabel = firewallActionLabelRu(line.last_action);
  const lastActionSentence = firewallActionSentence(line.last_action);

  const srcView = lineEndpointView(
    {
      key: line.src,
      label: line.src_label,
      port: line.src_port,
      zone: line.src_zone,
      country: line.src_country || srcPoint?.country,
      city: srcPoint?.city,
    },
    groupBy,
    coarse,
  );
  const dstView = lineEndpointView(
    {
      key: line.dst,
      label: line.dst_label,
      port: line.dst_port,
      zone: line.dst_zone,
      country: line.dst_country || dstPoint?.country,
      city: dstPoint?.city,
    },
    groupBy,
    coarse,
  );

  const endpoints: DetailEndpoint[] = [
    {
      side: 'src',
      label: 'Источник',
      primary: srcView.primary,
      meta: srcView.meta || undefined,
      actions: opts.srcActions,
      onOpen: opts.onOpenSrc,
      reputation: reputationDetailRows('', line.src, line.src_reputation),
    },
    {
      side: 'dst',
      label: 'Назначение',
      primary: dstView.primary,
      meta: dstView.meta || undefined,
      actions: opts.dstActions,
      onOpen: opts.onOpenDst,
      reputation: reputationDetailRows('', line.dst, line.dst_reputation),
    },
  ];

  const chips = [line.proto, line.rule, line.device].filter((v): v is string => !!v);
  if (lastActionSentence && lastActionLabel !== statusLabel) {
    chips.push(`Последнее событие: ${lastActionSentence}`);
  }

  return {
    kind: 'line',
    title: `${line.src_label || line.src} → ${line.dst_label || line.dst}`,
    actions: [],
    edgeSrc: line.src,
    edgeDst: line.dst,
    hero: {
      statusLabel,
      statusColor,
      metrics: [
        {
          label: 'Разрешено',
          value: fmtNumber(line.allowed_count),
          color: 'green',
          hint: 'События с разрешающим действием',
        },
        {
          label: 'Заблокировано',
          value: fmtNumber(line.blocked_count),
          color: 'red',
          hint: 'События с блокирующим действием',
        },
        { label: 'События', value: fmtNumber(line.count), hint: 'Всего событий по связи за период' },
        {
          label: 'Исх. байты',
          value: fmtBytes(line.bytes_sent),
          hint: 'Исходящие байты (источник → назначение)',
        },
        {
          label: 'Вх. байты',
          value: fmtBytes(line.bytes_recv),
          hint: 'Входящие байты (назначение → источник)',
        },
      ],
    },
    endpoints,
    chips: chips.length ? chips : undefined,
    sections: [],
  };
}

function formatConnPeer(line: MapLine, asSrc: boolean): string {
  const peerKey = asSrc ? line.dst : line.src;
  const peerLabel = asSrc ? line.dst_label || line.dst : line.src_label || line.src;
  const port = asSrc ? line.dst_port : line.src_port;
  const country = asSrc ? line.dst_country : line.src_country;
  const parts = [peerLabel || peerKey];
  if (port) parts.push(`:${port}`);
  if (line.device) parts.push(String(line.device));
  else if (country) parts.push(mapRuCountry(country));
  parts.push(`(${fmtNumber(line.count)})`);
  return parts.join(', ');
}

function connectionsForPoint(key: string, allLines: MapLine[]) {
  const out: MapLine[] = [];
  const inn: MapLine[] = [];
  allLines.forEach((line) => {
    if (!hasCoords(line)) return;
    if (line.src && line.src === line.dst) return;
    if (line.src === key) out.push(line);
    if (line.dst === key) inn.push(line);
  });
  out.sort((a, b) => (b.count || 0) - (a.count || 0));
  inn.sort((a, b) => (b.count || 0) - (a.count || 0));
  return { out, inn };
}

export function buildPointDetail(
  point: MapPointEntry,
  allLines: MapLine[],
  actions: DetailAction[],
  onOpenLine: (line: MapLine) => void,
): DetailState {
  const conn = connectionsForPoint(point.key, allLines);
  const sections: DetailSection[] = [
    {
      title: 'Узел',
      rows: [
        { key: 'Ключ', value: point.key },
        { key: 'Город', value: point.city || 'Неизвестно' },
        { key: 'Регион', value: point.region || 'Неизвестно' },
        { key: 'Страна', value: mapRuCountry(point.country) },
        {
          key: 'Lat / Lon',
          value: `${Number(point.lat).toFixed(4)}, ${Number(point.lon).toFixed(4)}`,
        },
        { key: 'Событий', value: fmtNumber(point.count) },
      ],
    },
  ];
  if (point.reputation && point.reputation.length) {
    sections.push({
      title: 'Репутация',
      rows: reputationDetailRows('IP', point.key, point.reputation),
    });
  }
  if (conn.out.length) {
    sections.push({
      title: `Куда (исходящие, ${conn.out.length})`,
      rows: conn.out.slice(0, 30).map((line) => ({
        key: '→',
        value: formatConnPeer(line, true),
        color: colorByStatus[line.status || ''] || '',
        hint: 'Открыть связь',
        onClick: () => onOpenLine(line),
      })),
    });
  }
  if (conn.inn.length) {
    sections.push({
      title: `Откуда (входящие, ${conn.inn.length})`,
      rows: conn.inn.slice(0, 30).map((line) => ({
        key: '←',
        value: formatConnPeer(line, false),
        color: colorByStatus[line.status || ''] || '',
        hint: 'Открыть связь',
        onClick: () => onOpenLine(line),
      })),
    });
  }
  if (!conn.out.length && !conn.inn.length) {
    sections.push({
      title: 'Связи',
      rows: [
        {
          key: 'Нет данных',
          value: 'Для узла нет дуг с координатами обеих сторон',
        },
      ],
    });
  }
  return {
    kind: 'point',
    title: point.label || point.key,
    actions,
    sections,
  };
}

export function linesForCountry(
  country: string,
  visibleLines: MapLine[],
  allPoints: Record<string, MapPoint>,
): MapLine[] {
  const aliases = countryAliases(country);
  return visibleLines
    .filter((l) => {
      const src = String(l.src_country || '').toLowerCase();
      const dst = String(l.dst_country || '').toLowerCase();
      if (aliases.has(src) || aliases.has(dst)) return true;
      const sp = allPoints[l.src];
      const dp = allPoints[l.dst];
      if (sp && aliases.has(String(sp.country || '').toLowerCase())) return true;
      if (dp && aliases.has(String(dp.country || '').toLowerCase())) return true;
      return false;
    })
    .sort((a, b) => (b.count || 0) - (a.count || 0));
}

export function buildCountryDetailBase(
  countryKey: string,
  events: number,
  topLines: MapLine[],
  actions: DetailAction[],
  onOpenLine: (line: MapLine) => void,
): DetailState {
  const sections: DetailSection[] = [
    {
      title: 'Страна',
      rows: [
        { key: 'Название', value: mapRuCountry(countryKey) },
        { key: 'Ключ', value: countryKey },
        { key: 'События (узлы)', value: fmtNumber(events) },
        { key: 'Связей на карте', value: fmtNumber(topLines.length) },
      ],
    },
  ];
  if (topLines.length) {
    sections.push({
      title: `Топ связей, ${topLines.length}`,
      rows: topLines.map((line) => ({
        key: line.status || 'н/д',
        value: `${line.src_label || line.src} → ${line.dst_label || line.dst} (${fmtNumber(line.count)})`,
        color: colorByStatus[line.status || ''] || '',
        hint: 'Открыть связь',
        onClick: () => onOpenLine(line),
      })),
    });
  }
  return {
    kind: 'country',
    title: mapRuCountry(countryKey),
    countryKey,
    actions,
    sections,
    sparklineLoading: true,
  };
}
