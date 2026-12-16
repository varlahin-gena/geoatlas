import { describe, expect, it } from 'vitest';
import {
  filterNav,
  formatNavBadge,
  groupNav,
  ANOMALY_NAV_TONE_KEY,
  navBadgeTone,
  sectionAllItems,
  subgroupBadgeTotal,
  subgroupRollupBadge,
  sectionBadgeTitle,
  sectionBadgeTone,
  splitNavItems,
  PAGE_NAV,
  type NavItem,
} from './nav';

describe('filterNav role access', () => {
  it('operator and dashboard share non-admin nav (map + triage, no configure)', () => {
    const opts = { isAdmin: false, reputationEnabled: true, uiAuthEnabled: true };
    const operatorNav = filterNav(PAGE_NAV, opts);
    const dashboardNav = filterNav(PAGE_NAV, opts);
    expect(operatorNav.map((i) => i.href)).toEqual(dashboardNav.map((i) => i.href));
    expect(operatorNav.map((i) => i.href)).toEqual(['/', '/anomalies', '/hunts']);
    expect(operatorNav.some((i) => i.href === '/system')).toBe(false);
    expect(operatorNav.some((i) => i.href === '/users')).toBe(false);
  });
});

describe('groupNav', () => {
  it('orders sections and nests configure subgroups', () => {
    const items = filterNav(PAGE_NAV, {
      isAdmin: true,
      reputationEnabled: true,
      uiAuthEnabled: true,
    });
    const sections = groupNav(items);
    expect(sections.map((s) => s.id)).toEqual(['workspace', 'triage', 'configure']);
    expect(sections.find((s) => s.id === 'triage')?.items.map((i) => i.href)).toEqual([
      '/anomalies',
      '/hunts',
    ]);
    expect(sections.find((s) => s.id === 'triage')?.subgroups).toEqual([]);

    const configure = sections.find((s) => s.id === 'configure')!;
    expect(configure.subgroups.map((g) => g.id)).toEqual(['ops', 'parsers', 'geo', 'access']);
    expect(configure.subgroups.find((g) => g.id === 'ops')?.items.map((i) => i.href)).toEqual([
      '/system',
      '/system/backup',
      '/dozzle/',
      '/connectors',
    ]);
    expect(configure.items.map((i) => i.href)).toEqual(['/anomalies/engine', '/reputation']);
    expect(configure.subgroups.find((g) => g.id === 'parsers')?.items.map((i) => i.href)).toEqual([
      '/parsers',
      '/parser-test',
      '/parse-errors',
    ]);
    expect(sectionAllItems(configure).map((i) => i.href)).toEqual([
      '/anomalies/engine',
      '/reputation',
      '/system',
      '/system/backup',
      '/dozzle/',
      '/connectors',
      '/parsers',
      '/parser-test',
      '/parse-errors',
      '/geo-missing',
      '/geo-ranges',
      '/users',
      '/system/security',
      '/api-tokens',
      '/tls',
    ]);
  });

  it('hides workspace when adminLinksOnly', () => {
    const items = filterNav(PAGE_NAV, {
      isAdmin: true,
      reputationEnabled: false,
      uiAuthEnabled: false,
      adminLinksOnly: true,
    });
    const sections = groupNav(items);
    expect(sections.map((s) => s.id)).toEqual(['configure']);
    expect(sectionAllItems(sections[0]).every((i: NavItem) => i.adminOnly)).toBe(true);
  });
});

describe('splitNavItems', () => {
  it('separates workspace and sidebar sections', () => {
    const items = filterNav(PAGE_NAV, {
      isAdmin: true,
      reputationEnabled: true,
      uiAuthEnabled: true,
    });
    const { workspace, sections } = splitNavItems(items);
    expect(workspace.map((i) => i.href)).toEqual(['/']);
    expect(sections.map((s) => s.id)).toEqual(['triage', 'configure']);
    expect(sections.find((s) => s.id === 'triage')?.items.map((i) => i.label)).toEqual([
      'Аномалии',
      'Охоты',
    ]);
  });
});

describe('formatNavBadge', () => {
  it('formats counts and caps', () => {
    expect(formatNavBadge(0)).toBeNull();
    expect(formatNavBadge(-1)).toBeNull();
    expect(formatNavBadge(12)).toBe('12');
    expect(formatNavBadge(100, 99)).toBe('99+');
  });
});

describe('navBadgeTone', () => {
  it('uses danger for anomalies only when high alerts are open', () => {
    expect(navBadgeTone('/anomalies', { [ANOMALY_NAV_TONE_KEY]: 'danger' })).toBe('danger');
    expect(navBadgeTone('/anomalies', { '/anomalies': '5', [ANOMALY_NAV_TONE_KEY]: 'warn' })).toBe(
      'warn',
    );
    expect(navBadgeTone('/anomalies', { '/anomalies': '5' })).toBe('warn');
    expect(navBadgeTone('/parse-errors')).toBe('muted');
    expect(navBadgeTone('/geo-missing')).toBe('muted');
    const items = filterNav(PAGE_NAV, {
      isAdmin: true,
      reputationEnabled: true,
      uiAuthEnabled: true,
    });
    const { sections } = splitNavItems(items);
    const configure = sections.find((s) => s.id === 'configure')!;
    const triage = sections.find((s) => s.id === 'triage')!;
    expect(sectionBadgeTone(configure, { '/parse-errors': '99+' })).toBe('muted');
    expect(
      sectionBadgeTone(triage, { '/anomalies': '5', [ANOMALY_NAV_TONE_KEY]: 'danger' }),
    ).toBe('danger');
    expect(sectionBadgeTone(triage, { '/anomalies': '5', [ANOMALY_NAV_TONE_KEY]: 'warn' })).toBe(
      'warn',
    );
  });
});

describe('parsers nav noun and badge', () => {
  it('names the page Парсеры and keeps the error count off the group', () => {
    const parsersLink = PAGE_NAV.find((item) => item.href === '/parsers');
    expect(parsersLink?.label).toBe('Парсеры');
    expect(parsersLink?.title).toBe('Парсеры');
    const items = filterNav(PAGE_NAV, {
      isAdmin: true,
      reputationEnabled: true,
      uiAuthEnabled: true,
    });
    const configure = groupNav(items).find((section) => section.id === 'configure')!;
    const parsers = configure.subgroups.find((group) => group.id === 'parsers')!;
    const geo = configure.subgroups.find((group) => group.id === 'geo')!;
    expect(subgroupBadgeTotal(parsers, { '/parse-errors': '22' })).toBe('22');
    expect(subgroupRollupBadge(parsers, { '/parse-errors': '22' })).toBeNull();
    expect(subgroupRollupBadge(geo, { '/geo-missing': '3' })).toBe('3');
  });
});

describe('sectionBadgeTitle', () => {
  it('lists full item titles with badge counts', () => {
    const items = filterNav(PAGE_NAV, {
      isAdmin: true,
      reputationEnabled: true,
      uiAuthEnabled: true,
    });
    const { sections } = splitNavItems(items);
    const configure = sections.find((s) => s.id === 'configure')!;
    expect(sectionBadgeTitle(configure, {})).toBe('Настройка');
    expect(sectionBadgeTitle(configure, { '/geo-missing': '41' })).toBe(
      'Настройка: Без координат: 41',
    );
  });
});
