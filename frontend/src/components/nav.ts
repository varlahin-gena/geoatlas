type NavGroupId = 'workspace' | 'triage' | 'configure';

type NavSubgroupId = 'ops' | 'parsers' | 'geo' | 'access';

export interface NavItem {
  href: string;
  label: string;
  /** Full name for tooltip / aria when `label` is abbreviated. */
  title?: string;
  group: NavGroupId;
  /** Collapsible cluster inside `configure` (ops → parsers → geo → access). */
  subgroup?: NavSubgroupId;
  match?: string[];
  adminOnly?: boolean;
  requiresReputation?: boolean;
  requiresUIAuth?: boolean;
  /** Full-page navigation outside the React SPA (e.g. Dozzle). */
  external?: boolean;
}

const NAV_GROUP_ORDER: NavGroupId[] = ['workspace', 'triage', 'configure'];

/** Sections under the workspace link. */
const SIDEBAR_SECTION_ORDER: NavGroupId[] = ['triage', 'configure'];

const NAV_GROUP_LABELS: Record<NavGroupId, string> = {
  workspace: 'Рабочее место',
  triage: 'Разбор',
  configure: 'Настройка',
};

const SUBGROUP_ORDER: NavSubgroupId[] = ['ops', 'parsers', 'geo', 'access'];

const SUBGROUP_LABELS: Record<NavSubgroupId, string> = {
  ops: 'Эксплуатация',
  parsers: 'Парсеры',
  geo: 'GeoIP',
  access: 'Доступ',
};

/** Icon kind for collapsed section flyout triggers (navIcons). */
export const NAV_SECTION_ICONS: Record<string, string> = {
  triage: 'anomalies',
  configure: 'settings',
};

export const PAGE_NAV: NavItem[] = [
  {
    href: '/',
    label: 'Карта',
    group: 'workspace',
    match: ['/', '/index.html'],
    adminOnly: false,
  },
  {
    href: '/anomalies',
    label: 'Аномалии',
    group: 'triage',
    // Keep Аномалии active while drilling into /investigate?alert=…
    match: ['/anomalies', '/anomalies.html', '/investigate', '/investigate.html'],
    adminOnly: false,
  },
  {
    href: '/hunts',
    label: 'Охоты',
    group: 'triage',
    match: ['/hunts'],
    adminOnly: false,
  },
  // Настройка → плоские (выше Эксплуатации)
  {
    href: '/anomalies/engine',
    label: 'Движок аномалий',
    title: 'Движок аномалий',
    group: 'configure',
    match: ['/anomalies/engine'],
    adminOnly: true,
  },
  {
    href: '/reputation',
    label: 'Репутация',
    title: 'Репутация IP',
    group: 'configure',
    match: ['/reputation', '/reputation.html'],
    adminOnly: true,
    requiresReputation: true,
  },
  // Настройка → Эксплуатация
  {
    href: '/system',
    label: 'Мониторинг',
    title: 'Мониторинг системы',
    group: 'configure',
    subgroup: 'ops',
    match: ['/system', '/system.html'],
    adminOnly: true,
  },
  {
    href: '/system/backup',
    label: 'Резервные копии',
    title: 'Резервные копии',
    group: 'configure',
    subgroup: 'ops',
    match: ['/system/backup'],
    adminOnly: true,
  },
  {
    href: '/dozzle/',
    label: 'Dozzle',
    title: 'Dozzle: логи контейнеров',
    group: 'configure',
    subgroup: 'ops',
    match: ['/dozzle', '/dozzle/'],
    adminOnly: true,
    external: true,
  },
  {
    href: '/connectors',
    label: 'Коннекторы',
    title: 'Коннекторы',
    group: 'configure',
    subgroup: 'ops',
    match: ['/connectors'],
    adminOnly: true,
  },
  // Настройка → Парсеры (Ошибки третьим; счётчик только на пункте «Ошибки»)
  {
    href: '/parsers',
    label: 'Парсеры',
    title: 'Парсеры',
    group: 'configure',
    subgroup: 'parsers',
    match: ['/parsers'],
    adminOnly: true,
  },
  {
    href: '/parser-test',
    label: 'Тест парсеров',
    group: 'configure',
    subgroup: 'parsers',
    match: ['/parser-test', '/parser-test.html'],
    adminOnly: true,
  },
  {
    href: '/parse-errors',
    label: 'Ошибки',
    title: 'Ошибки парсинга',
    group: 'configure',
    subgroup: 'parsers',
    match: ['/parse-errors', '/parse-errors.html'],
    adminOnly: true,
  },
  // Настройка → GeoIP
  {
    href: '/geo-missing',
    label: 'Без координат',
    title: 'Без координат',
    group: 'configure',
    subgroup: 'geo',
    match: ['/geo-missing', '/geo-missing.html'],
    adminOnly: true,
  },
  {
    href: '/geo-ranges',
    label: 'База GeoIP',
    group: 'configure',
    subgroup: 'geo',
    match: ['/geo-ranges', '/geo-ranges.html'],
    adminOnly: true,
  },
  // Настройка → Доступ
  {
    href: '/users',
    label: 'Пользователи',
    group: 'configure',
    subgroup: 'access',
    match: ['/users', '/users.html'],
    adminOnly: true,
    requiresUIAuth: true,
  },
  {
    href: '/system/security',
    label: 'Безопасность',
    title: 'Безопасность',
    group: 'configure',
    subgroup: 'access',
    match: ['/system/security'],
    adminOnly: true,
  },
  {
    href: '/api-tokens',
    label: 'API-токены',
    group: 'configure',
    subgroup: 'access',
    match: ['/api-tokens', '/api-tokens.html'],
    adminOnly: true,
  },
  {
    href: '/tls',
    label: 'Сертификаты',
    title: 'HTTPS-сертификаты',
    group: 'configure',
    subgroup: 'access',
    match: ['/tls', '/tls.html'],
    adminOnly: true,
  },
];

/** Display name for tooltips / aria (full title when label is short). */
export function navItemTitle(item: Pick<NavItem, 'label' | 'title'>): string {
  return item.title || item.label;
}

export type NavSubgroup = {
  id: NavSubgroupId;
  label: string;
  items: NavItem[];
};

export type NavGroupSection = {
  id: string;
  label: string;
  /** Flat links (no subgroup), rendered before ops (engine / reputation). */
  items: NavItem[];
  subgroups: NavSubgroup[];
};

/** All links in section order: flat → ops → parsers → geo → access. */
export function sectionAllItems(section: NavGroupSection): NavItem[] {
  const byId = new Map(section.subgroups.map((g) => [g.id, g.items]));
  const ops = byId.get('ops') ?? [];
  const rest = SUBGROUP_ORDER.filter((id) => id !== 'ops').flatMap((id) => byId.get(id) ?? []);
  return [...section.items, ...ops, ...rest];
}

function buildSection(id: NavGroupId, items: NavItem[]): NavGroupSection {
  const flat: NavItem[] = [];
  const bySub = new Map<NavSubgroupId, NavItem[]>();
  for (const item of items) {
    if (!item.subgroup) {
      flat.push(item);
      continue;
    }
    const list = bySub.get(item.subgroup);
    if (list) list.push(item);
    else bySub.set(item.subgroup, [item]);
  }
  const subgroups = SUBGROUP_ORDER.filter((sid) => (bySub.get(sid)?.length ?? 0) > 0).map(
    (sid) => ({
      id: sid,
      label: SUBGROUP_LABELS[sid],
      items: bySub.get(sid)!,
    }),
  );
  return {
    id,
    label: NAV_GROUP_LABELS[id],
    items: flat,
    subgroups,
  };
}

function groupNavByOrder(items: NavItem[], order: NavGroupId[]): NavGroupSection[] {
  const byGroup = new Map<NavGroupId, NavItem[]>();
  for (const item of items) {
    const list = byGroup.get(item.group);
    if (list) list.push(item);
    else byGroup.set(item.group, [item]);
  }
  return order
    .filter((id) => (byGroup.get(id)?.length ?? 0) > 0)
    .map((id) => buildSection(id, byGroup.get(id)!));
}

export function groupNav(items: NavItem[]): NavGroupSection[] {
  return groupNavByOrder(items, NAV_GROUP_ORDER);
}

export function splitNavItems(items: NavItem[]): {
  workspace: NavItem[];
  sections: NavGroupSection[];
} {
  const workspace = items.filter((item) => item.group === 'workspace');
  const sections = groupNavByOrder(
    items.filter((item) => item.group !== 'workspace'),
    SIDEBAR_SECTION_ORDER,
  );
  return { workspace, sections };
}

export function subgroupBadgeTotal(
  subgroup: NavSubgroup,
  badges: Record<string, string | null | undefined>,
): string | null {
  let sum = 0;
  for (const item of subgroup.items) {
    const raw = badges[item.href];
    if (!raw) continue;
    const n = parseInt(raw, 10);
    if (Number.isFinite(n)) sum += n;
  }
  return formatNavBadge(sum, 99);
}

/** Header rollup. Parsers leaves the count on «Ошибки» so the group does not repeat it. */
export function subgroupRollupBadge(
  subgroup: NavSubgroup,
  badges: Record<string, string | null | undefined>,
): string | null {
  if (subgroup.id === 'parsers') return null;
  return subgroupBadgeTotal(subgroup, badges);
}

export function sectionBadgeTotal(
  section: NavGroupSection,
  badges: Record<string, string | null | undefined>,
): string | null {
  let sum = 0;
  for (const item of sectionAllItems(section)) {
    const raw = badges[item.href];
    if (!raw) continue;
    const n = parseInt(raw, 10);
    if (Number.isFinite(n)) sum += n;
  }
  return formatNavBadge(sum, 99);
}

/** Collapsed section trigger title with per-item badge detail. */
export function sectionBadgeTitle(
  section: NavGroupSection,
  badges: Record<string, string | null | undefined>,
): string {
  const parts: string[] = [];
  for (const item of sectionAllItems(section)) {
    const raw = badges[item.href];
    if (!raw) continue;
    parts.push(`${navItemTitle(item)}: ${raw}`);
  }
  if (!parts.length) return section.label;
  return `${section.label}: ${parts.join(', ')}`;
}

function normalizePath(pathname: string): string {
  let p = pathname || '/';
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p || '/';
}

export function isNavActive(item: NavItem, pathname: string): boolean {
  const path = normalizePath(pathname);
  const matches = item.match || [item.href];
  return matches.some((m) => normalizePath(m) === path);
}

export function filterNav(
  items: NavItem[],
  opts: {
    isAdmin: boolean;
    reputationEnabled: boolean;
    uiAuthEnabled: boolean;
    adminLinksOnly?: boolean;
  },
): NavItem[] {
  return items.filter((item) => {
    if (opts.adminLinksOnly && !item.adminOnly) return false;
    if (item.adminOnly && !opts.isAdmin) return false;
    if (item.requiresReputation && !opts.reputationEnabled) return false;
    if (item.requiresUIAuth && !opts.uiAuthEnabled) return false;
    return true;
  });
}

/** Compact badge text; null when nothing to show. */
export function formatNavBadge(count: number, cap = 99): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  if (count > cap) return `${cap}+`;
  return String(Math.floor(count));
}

/**
 * Sidebar badge tone. Anomalies are danger only while high alerts are open,
 * otherwise warn. Other queues stay muted so a parse-error "99+" does not compete.
 */
export type NavBadgeTone = 'danger' | 'warn' | 'muted';

/** Stored next to the anomalies count so the chip can be red or orange. */
export const ANOMALY_NAV_TONE_KEY = '/anomalies:tone';

export function navBadgeTone(
  href: string,
  badges?: Record<string, string | null | undefined>,
): NavBadgeTone {
  if (href !== '/anomalies') return 'muted';
  return badges?.[ANOMALY_NAV_TONE_KEY] === 'danger' ? 'danger' : 'warn';
}

function rollupBadgeTone(
  items: NavItem[],
  badges: Record<string, string | null | undefined>,
): NavBadgeTone {
  let tone: NavBadgeTone = 'muted';
  for (const item of items) {
    if (!badges[item.href]) continue;
    const next = navBadgeTone(item.href, badges);
    if (next === 'danger') return 'danger';
    if (next === 'warn') tone = 'warn';
  }
  return tone;
}

/** Section header badge: danger if any child is danger, else warn, else muted. */
export function sectionBadgeTone(
  section: NavGroupSection,
  badges: Record<string, string | null | undefined>,
): NavBadgeTone {
  return rollupBadgeTone(sectionAllItems(section), badges);
}

export function subgroupBadgeTone(
  subgroup: NavSubgroup,
  badges: Record<string, string | null | undefined>,
): NavBadgeTone {
  return rollupBadgeTone(subgroup.items, badges);
}
