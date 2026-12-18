import { describe, expect, it, vi } from 'vitest';
import type { AnomalyEvent } from '@/api/anomalies';
import {
  anomalyActionLabel,
  anomalyActionTone,
  anomalyCodeLabel,
  anomalyDetectedClock,
  anomalyEndpointLabel,
  anomalyRowName,
  anomalyEventsHours,
  anomalyEventsQuery,
  anomalyFiltersActive,
  anomalyMapHref,
  anomalyPeersHours,
  anomalyPeersPeriodLabel,
  anomalyPeersPeriodQuery,
  anomalyPeersScopeLabel,
  anomalySearchCountLabel,
  compareAnomalies,
  countOpenAnomalies,
  episodeLeadLabel,
  formatAlertCountRu,
  formatAnomalyDescription,
  formatAnomalyWindow,
  formatPeersPeriod,
  investigateHref,
  investigationTemplateName,
  matchesAnomalySearch,
  nextAnomalySort,
  peersLinesToCsv,
} from './anomalyDisplay';

describe('anomalyDisplay', () => {
  const item = {
    fingerprint: 'abc',
    title: 'Scan from 203.0.113.5',
    code: 'port_scan',
    src_ip: '203.0.113.5',
    map: { period: '15m', group: 'ip', filter: 'all', q: 'src:203.0.113.5' },
  } as AnomalyEvent;

  it('builds map href from anomaly map link', () => {
    const href = anomalyMapHref(item);
    expect(href).toContain('group=ip');
    expect(href).toContain('q=src%3A203.0.113.5');
    expect(href).toContain('alert=abc');
    expect(href).not.toContain('period=15m');
  });

  it('filters rows by search text', () => {
    expect(matchesAnomalySearch(item, '203.0.113')).toBe(true);
    expect(matchesAnomalySearch(item, 'missing')).toBe(false);
    expect(matchesAnomalySearch({ ...item, assigned_to: 'ivan' }, 'ivan')).toBe(true);
    expect(matchesAnomalySearch({ ...item, ack_by: 'olga' }, 'olga')).toBe(true);
  });

  it('treats the period window as outside the filters', () => {
    expect(anomalyFiltersActive({})).toBe(false);
    expect(anomalyFiltersActive({ search: '  ' })).toBe(false);
    expect(anomalyFiltersActive({ search: '10.0.0.1' })).toBe(true);
    expect(anomalyFiltersActive({ severity: 'warn', code: 'new_country_dst' })).toBe(true);
    expect(anomalyFiltersActive({ mineOnly: true, includeAcked: true, limit: '50' })).toBe(true);
  });

  it('counts open rows for the visible chips and names a search miss', () => {
    const rows = [
      { severity: 'warn', acknowledged: false },
      { severity: 'warn', acknowledged: false },
      { severity: 'high', acknowledged: true },
      { severity: 'info', acknowledged: false },
    ] as AnomalyEvent[];
    expect(countOpenAnomalies(rows)).toEqual({ high: 0, warn: 2, info: 1, open: 3 });
    expect(anomalySearchCountLabel(13, 0)).toBe('В периоде: 13, по поиску: 0');
    expect(anomalySearchCountLabel(2, 2)).toBe('Среди показанных: 2');
  });

  it('names a row by the visible subject and shows the detection clock', () => {
    const country = {
      code: 'new_country_dst',
      src_ip: '10.28.154.25',
      dst_country: 'США',
      title: 'Новая страна · 10.28.154.25 · США',
      detected_at: '2026-12-14T06:51:00.000Z',
    } as AnomalyEvent;
    expect(anomalyRowName(country)).toBe('10.28.154.25 → США');
    const d = new Date(country.detected_at!);
    const pad = (n: number) => String(n).padStart(2, '0');
    expect(anomalyDetectedClock(country.detected_at)).toBe(
      `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
    );
    expect(anomalyRowName({ code: 'port_scan' } as AnomalyEvent)).toBe('Сканирование портов');
  });

  it('finds a peer address from detail or from loaded связи', () => {
    const country = {
      ...item,
      code: 'new_country_dst',
      src_ip: '10.28.154.25',
      dst_country: 'США',
      title: 'Новая страна · 10.28.154.25 · США',
    } as AnomalyEvent;
    expect(matchesAnomalySearch(country, '50.57.13.219')).toBe(false);
    expect(matchesAnomalySearch(country, '50.57.13.219', '10.28.154.25 50.57.13.219')).toBe(true);
    expect(
      matchesAnomalySearch(
        {
          ...item,
          detail: { top_dst: [{ ip: '198.51.100.9', events: 4 }] },
        } as AnomalyEvent,
        '198.51.100.9',
      ),
    ).toBe(true);
  });

  it('maps detector codes to Russian labels', () => {
    expect(anomalyCodeLabel('horizontal_scan')).toBe('Обход подсети');
    expect(anomalyCodeLabel('port_scan')).toBe('Сканирование портов');
    expect(anomalyCodeLabel('lateral_fanout')).toBe('Обход хостов предприятия');
    expect(anomalyCodeLabel('beaconing')).toBe('Регулярные короткие сессии');
    expect(anomalyCodeLabel('rep_new_peer')).toBe('Контакт с отмеченным адресом');
    expect(anomalyCodeLabel('hunt_threshold')).toBe('Охота превысила порог');
    expect(anomalyCodeLabel('unknown_code')).toBe('unknown_code');
  });

  it('derives events hours and query for peers panel', () => {
    expect(anomalyEventsHours(item)).toBe(1);
    expect(anomalyEventsHours({ ...item, map: { ...item.map!, period: '1d' } })).toBe(24);
    expect(anomalyEventsHours({ ...item, map: { ...item.map!, period: '2h' } })).toBe(2);
    expect(anomalyEventsQuery(item)).toBe('src:203.0.113.5');
    expect(
      anomalyEventsQuery({ fingerprint: 'x', src_ip: '10.0.0.1' } as AnomalyEvent),
    ).toBe('src:10.0.0.1');
  });

  it('builds investigate href', () => {
    expect(investigateHref('fp/1')).toBe('/investigate?alert=fp%2F1');
    expect(investigateHref('')).toBe('/investigate');
  });

  it('serializes peers CSV', () => {
    const csv = peersLinesToCsv([
      {
        src: '10.0.0.1',
        dst: '1.2.3.4',
        dst_port: 443,
        last_action: 'allow',
        count: 12,
        bytes_sent: 100,
        bytes_recv: 200,
      },
      { src: 'a,b', dst: 'c', count: 1 },
    ]);
    expect(csv.startsWith('src,dst,dst_port,action,count,bytes_sent,bytes_recv\n')).toBe(true);
    expect(csv).toContain('10.0.0.1,1.2.3.4,443,allow,12,100,200');
    expect(csv).toContain('"a,b",c,,');
  });

  it('builds investigation template name', () => {
    const name = investigationTemplateName(item, new Date(Date.UTC(2026, 8, 1)));
    expect(name).toBe('IR port_scan 203.0.113.5 2026-09-01');
  });

  it('formats blocked surge description from detail', () => {
    const surge = {
      code: 'blocked_surge',
      code_label: 'Резкий рост блокировок',
      title: 'Резкий рост блокировок, 10.0.0.0/8 (Новосибирск), 680861 за 15 мин, было 103447',
      detail: {
        network: '10.0.0.0/8',
        label: 'Новосибирск',
        blocked_current: 680861,
        blocked_previous: 103447,
        window_minutes: 15,
      },
    } as AnomalyEvent;
    expect(formatAnomalyDescription(surge)).toEqual({
      subject: 'Новосибирск',
      detail: '10.0.0.0/8',
      delta: '680\u00a0861 за 15 мин, было 103\u00a0447',
    });
  });

  it('strips code prefix from generic titles', () => {
    expect(
      formatAnomalyDescription({
        ...item,
        title: 'Сканирование портов с 203.0.113.5',
      }),
    ).toEqual({
      subject: 'с 203.0.113.5',
    });
    expect(
      formatAnomalyDescription({
        ...item,
        code_label: 'Сканирование портов',
        title: 'Сканирование портов · с 203.0.113.5',
      }),
    ).toEqual({
      subject: 'с 203.0.113.5',
    });
    expect(formatAnomalyDescription(item)).toEqual({
      subject: 'Scan from 203.0.113.5',
    });
  });

  it('leads geo alerts with address and keeps the event count off the subject', () => {
    expect(
      formatAnomalyDescription({
        code: 'new_country_dst',
        code_label: 'Новая страна',
        title: 'Новая страна · 203.0.113.5 · US · 12 событий за час',
        src_ip: '203.0.113.5',
        dst_country: 'US',
        event_count: 12,
      } as AnomalyEvent),
    ).toEqual({
      subject: '203.0.113.5 → US',
      delta: '12 событий за час',
    });
    expect(
      formatAnomalyDescription({
        code: 'new_country_dst',
        code_label: 'Новая страна',
        title: 'Новая страна · 203.0.113.5 · Германия · 4 событий за час',
      } as AnomalyEvent),
    ).toEqual({
      subject: '203.0.113.5 → Германия',
      delta: '4 событий за час',
    });
    expect(
      formatAnomalyDescription({
        code: 'unknown_geo',
        src_ip: '10.0.0.8',
        dst_ip: '198.51.100.9',
        dst_city: 'Берлин',
        dst_country: 'Германия',
        event_count: 3,
      } as AnomalyEvent),
    ).toEqual({
      subject: '10.0.0.8 → Берлин, Германия',
      detail: '198.51.100.9',
    });
    expect(
      formatAnomalyDescription({
        code: 'new_country_dst',
        title: 'Новая страна · 10.1.1.1 · US · 9 событий',
        src_ip: '10.1.1.1',
        dst_country: 'US',
        event_count: 9,
      } as AnomalyEvent),
    ).toEqual({ subject: '10.1.1.1 → US' });
  });

  it('labels firewall actions and alert plurals', () => {
    expect(anomalyActionLabel('allow')).toBe('Разрешено');
    expect(anomalyActionLabel('allowed')).toBe('Разрешено');
    expect(anomalyActionLabel('accept')).toBe('Разрешено');
    expect(anomalyActionLabel('permit')).toBe('Разрешено');
    expect(anomalyActionLabel('pass')).toBe('Разрешено');
    expect(anomalyActionLabel('drop')).toBe('Заблокировано');
    expect(anomalyActionLabel('deny')).toBe('Заблокировано');
    expect(anomalyActionLabel('block')).toBe('Заблокировано');
    expect(anomalyActionLabel('blocked')).toBe('Заблокировано');
    expect(anomalyActionLabel('')).toBe('н/д');
    expect(anomalyActionLabel('custom')).toBe('custom');
    expect(anomalyActionTone('permit')).toBe('allow');
    expect(anomalyActionTone('deny')).toBe('block');
    expect(anomalyActionTone('custom')).toBe('');
    expect(formatAlertCountRu(1)).toBe('1 алерт');
    expect(formatAlertCountRu(2)).toBe('2 алерта');
    expect(formatAlertCountRu(5)).toBe('5 алертов');
    expect(formatAlertCountRu(11)).toBe('11 алертов');
    expect(formatAlertCountRu(21)).toBe('21 алерт');
  });

  it('names an episode by anchor, place, or a short fingerprint', () => {
    expect(episodeLeadLabel({ anchor_ip: '10.0.0.1', episode_id: 'abc' })).toEqual({
      label: '10.0.0.1',
      title: 'abc',
    });
    expect(episodeLeadLabel({ episode_id: 'deadbeef', fingerprints: ['fp-long-1'] }, 'Берлин')).toEqual({
      label: 'Берлин',
      title: 'deadbeef',
    });
    expect(episodeLeadLabel({ fingerprints: ['0123456789abcdef'] })).toEqual({
      label: '01234567',
      title: '0123456789abcdef',
    });
  });

  it('prefers IP then place for endpoint labels', () => {
    expect(anomalyEndpointLabel('10.0.0.1', 'Москва', 'RU')).toBe('10.0.0.1');
    expect(anomalyEndpointLabel('', 'Москва', 'RU')).toBe('Москва, RU');
    expect(anomalyEndpointLabel('', '', '', '10.0.0.0/8')).toBe('10.0.0.0/8');
    expect(anomalyEndpointLabel()).toBe('');
  });

  it('sorts anomalies and toggles direction', () => {
    const a = {
      fingerprint: 'a',
      detected_at: '2026-11-11T10:00:00Z',
      event_count: 10,
      severity: 'warn',
      code: 'port_scan',
    } as AnomalyEvent;
    const b = {
      fingerprint: 'b',
      detected_at: '2026-11-11T12:00:00Z',
      event_count: 5,
      severity: 'high',
      code: 'beaconing',
    } as AnomalyEvent;
    expect(compareAnomalies(a, b, 'detected_at', 'desc')).toBeGreaterThan(0);
    expect(compareAnomalies(a, b, 'event_count', 'desc')).toBeLessThan(0);
    expect(compareAnomalies(a, b, 'severity', 'desc')).toBeGreaterThan(0);
    expect(compareAnomalies(a, b, 'code', 'asc')).not.toBe(0);
    expect(nextAnomalySort('detected_at', 'desc', 'detected_at')).toEqual({
      key: 'detected_at',
      dir: 'asc',
    });
    expect(nextAnomalySort('detected_at', 'desc', 'event_count')).toEqual({
      key: 'event_count',
      dir: 'desc',
    });
  });

  it('formats same-day windows compactly', () => {
    const win = formatAnomalyWindow('2026-11-11T03:22:26.000Z', '2026-11-11T03:37:26.000Z');
    expect(win.title).toContain('→');
    expect(win.label).toMatch(/^\d{2}:\d{2}–\d{2}:\d{2}$/);
    const withDay = formatAnomalyWindow(
      '2026-11-11T03:22:26.000Z',
      '2026-11-11T03:37:26.000Z',
      { withDay: true },
    );
    expect(withDay.label).toMatch(/^\d{2}\.\d{2} \d{2}:\d{2}–\d{2}:\d{2}$/);
    const span = formatAnomalyWindow('2026-11-11T12:00:00.000Z', '2026-11-13T12:00:00.000Z');
    expect(span.label).toMatch(/^\d{2}\.\d{2} \d{2}:\d{2}–\d{2}\.\d{2} \d{2}:\d{2}$/);
  });

  it('builds human peers scope labels', () => {
    expect(
      anomalyPeersScopeLabel(
        { map: { q: 'city:Новосибирск' } } as AnomalyEvent,
        1,
      ),
    ).toBe('Связи за 1 ч, город Новосибирск');
    expect(anomalyPeersScopeLabel({ src_ip: '10.0.0.1' } as AnomalyEvent, 2)).toBe(
      'Связи за 2 ч, источник 10.0.0.1',
    );
    expect(
      anomalyPeersScopeLabel(
        {
          window_start: '2026-11-13T03:29:00.000Z',
          window_end: '2026-11-13T03:34:00.000Z',
          map: { q: 'src:1.0.1.50' },
        } as AnomalyEvent,
        24,
      ),
    ).toBe('Связи за 24 часа, источник 1.0.1.50');
  });

  it('widens peers period like the map jump (default ≥1d + alert age)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-19T12:00:00Z'));
    const old = {
      detected_at: '2026-08-19T00:00:00Z',
      window_start: '2026-08-18T23:00:00Z',
      window_end: '2026-08-19T00:00:00Z',
      map: { period: '1h', group: 'ip', filter: 'all', q: 'src:10.27.87.178 dst:США' },
    } as AnomalyEvent;
    expect(anomalyPeersPeriodQuery(old)).toBe('days=1');
    expect(anomalyPeersHours(old)).toBe(24);
    expect(anomalyPeersPeriodLabel(old)).toBe('1 день');
    expect(anomalyPeersPeriodQuery(item)).toBe('days=1');
    expect(formatPeersPeriod('hours=24', 24)).toBe('24 часа');
    expect(formatPeersPeriod('hours=3', 3)).toBe('3 ч');
    expect(formatPeersPeriod('hours=168', 168)).toBe('7 дней');
    expect(formatPeersPeriod('days=3', 72)).toBe('3 дня');
    expect(formatPeersPeriod('days=7', 168)).toBe('7 дней');
    expect(formatPeersPeriod('days=21', 504)).toBe('21 день');
    vi.useRealTimers();
  });
});
