import { describe, expect, it, vi } from 'vitest';

vi.mock('@deck.gl/layers', () => ({
  ArcLayer: class ArcLayer {},
  GeoJsonLayer: class GeoJsonLayer {},
  ScatterplotLayer: class ScatterplotLayer {},
  TextLayer: class TextLayer {},
}));

import { buildLineDetail } from './mapDetailBuilders';
import type { MapLine, MapPoint } from './mapTypes';

describe('buildLineDetail', () => {
  it('shows city from map points on endpoints', () => {
    const line: MapLine = {
      src: '173.0.106.19',
      dst: '10.93.0.49',
      src_lat: 37,
      src_lon: -122,
      dst_lat: 56.0184,
      dst_lon: 92.8672,
      count: 37,
      status: 'blocked',
      src_country: 'США',
      dst_country: 'Россия',
      src_zone: 'outside',
      dst_zone: 'inside',
    };
    const points: Record<string, MapPoint> = {
      '173.0.106.19': { lat: 37, lon: -122, country: 'США', city: '', count: 1 },
      '10.93.0.49': { lat: 56.0184, lon: 92.8672, country: 'Россия', city: 'Красноярск', count: 1 },
    };
    const detail = buildLineDetail(line, 'ip', { points });
    const dst = detail.endpoints?.find((e) => e.side === 'dst');
    expect(dst?.primary).toBe('10.93.0.49');
    expect(dst?.meta).toContain('Красноярск');
    expect(dst?.meta).toContain('Россия');
  });

  it('prefers point city over empty line fields for both endpoints', () => {
    const line: MapLine = {
      src: '1.1.1.1',
      dst: '8.8.8.8',
      src_lat: 1,
      src_lon: 2,
      dst_lat: 3,
      dst_lon: 4,
      count: 1,
      status: 'allowed',
      src_country: 'A',
      dst_country: 'B',
    };
    const points: Record<string, MapPoint> = {
      '1.1.1.1': { lat: 1, lon: 2, country: 'A', city: 'AlphaCity', count: 1 },
      '8.8.8.8': { lat: 3, lon: 4, country: 'B', city: 'BetaCity', count: 1 },
    };
    const detail = buildLineDetail(line, 'ip', { points });
    const src = detail.endpoints?.find((e) => e.side === 'src');
    const dst = detail.endpoints?.find((e) => e.side === 'dst');
    expect(src?.meta).toContain('AlphaCity');
    expect(dst?.meta).toContain('BetaCity');
  });

  it('does not repeat city in endpoint meta when groupBy is city', () => {
    const line: MapLine = {
      src: 'Бангалор',
      dst: 'Омск',
      src_label: 'Бангалор',
      dst_label: 'Омск',
      src_lat: 12.97,
      src_lon: 77.59,
      dst_lat: 54.99,
      dst_lon: 73.37,
      count: 10,
      status: 'blocked',
      src_port: 59555,
      dst_port: 445,
      src_country: 'Индия',
      dst_country: 'Россия',
    };
    const points: Record<string, MapPoint> = {
      Бангалор: { lat: 12.97, lon: 77.59, country: 'Индия', city: 'Бангалор', count: 1 },
      Омск: { lat: 54.99, lon: 73.37, country: 'Россия', city: 'Омск', count: 1 },
    };
    const detail = buildLineDetail(line, 'city', { points });
    const src = detail.endpoints?.find((e) => e.side === 'src');
    const dst = detail.endpoints?.find((e) => e.side === 'dst');
    expect(src?.primary).toBe('Бангалор');
    expect(dst?.primary).toBe('Омск');
    expect(src?.meta || '').not.toMatch(/Бангалор/);
    expect(dst?.meta || '').not.toMatch(/Омск/);
    expect(src?.meta).toMatch(/пример порта 59555/);
    expect(src?.meta).not.toMatch(/(^| · )порт 59555/);
    expect(src?.meta).toMatch(/Индия/);
  });

  it('keeps a precise port label when grouping is ip', () => {
    const line: MapLine = {
      src: '1.1.1.1',
      dst: '8.8.8.8',
      src_lat: 1,
      src_lon: 2,
      dst_lat: 3,
      dst_lon: 4,
      count: 1,
      status: 'blocked',
      src_port: 54201,
      dst_port: 443,
    };
    const detail = buildLineDetail(line, 'ip');
    const src = detail.endpoints?.find((e) => e.side === 'src');
    expect(src?.meta).toMatch(/порт 54201/);
    expect(src?.meta).not.toMatch(/пример порта/);
  });

  it('localizes deny/drop last_action when it differs from status', () => {
    const base: MapLine = {
      src: 'a',
      dst: 'b',
      src_lat: 1,
      src_lon: 2,
      dst_lat: 3,
      dst_lon: 4,
      count: 1,
      status: 'allowed',
    };
    const drop = buildLineDetail({ ...base, last_action: 'drop' }, 'ip');
    expect(drop.chips?.some((c) => c === 'Последнее событие: заблокировано')).toBe(true);
    expect(drop.chips?.join(' ')).not.toMatch(/\bdrop\b/i);

    // Same RU as status → chip omitted (no English leak).
    const blocked = buildLineDetail(
      { ...base, status: 'blocked', last_action: 'deny' },
      'ip',
    );
    expect(blocked.chips?.join(' ') || '').not.toMatch(/\bdeny\b/i);
    expect(blocked.chips?.some((c) => c.startsWith('Последнее событие:')) || false).toBe(false);
  });

  it('stores edge keys, merges allow/block into hero, chips params', () => {
    const line: MapLine = {
      src: 'a',
      dst: 'b',
      src_lat: 1,
      src_lon: 2,
      dst_lat: 3,
      dst_lon: 4,
      count: 1,
      status: 'allowed',
      last_action: 'allow',
      proto: 'tcp',
      rule: 'pass-web',
      device: 'fw-1',
      allowed_count: 10,
      blocked_count: 0,
    };
    const detail = buildLineDetail(line, 'city');
    expect(detail.edgeSrc).toBe('a');
    expect(detail.edgeDst).toBe('b');
    expect(detail.sections).toEqual([]);
    expect(detail.hero?.metrics?.some((m) => m.label === 'Разрешено' && m.value === '10')).toBe(
      true,
    );
    expect(detail.chips).toEqual(['tcp', 'pass-web', 'fw-1']);
    // last_action matches status — not duplicated as chip
    expect(detail.chips?.some((c) => c.startsWith('Последнее событие:'))).toBe(false);
  });

  it('adds last_action chip only when it differs from status', () => {
    const line: MapLine = {
      src: 'a',
      dst: 'b',
      src_lat: 1,
      src_lon: 2,
      dst_lat: 3,
      dst_lon: 4,
      count: 1,
      status: 'allowed',
      last_action: 'block',
    };
    const detail = buildLineDetail(line, 'ip');
    expect(detail.chips).toContain('Последнее событие: заблокировано');
  });

  it('maps FortiGate accept onto the Russian last-event chip', () => {
    const line: MapLine = {
      src: 'Тюмень',
      dst: 'Малайзия',
      src_lat: 57,
      src_lon: 65,
      dst_lat: 3,
      dst_lon: 102,
      count: 2982,
      status: 'blocked',
      allowed_count: 0,
      blocked_count: 2982,
      last_action: 'accept',
    };
    const detail = buildLineDetail(line, 'city');
    expect(detail.hero?.statusLabel).toBe('Заблокировано');
    expect(detail.chips).toContain('Последнее событие: разрешено');
    expect(detail.chips?.join(' ')).not.toMatch(/\baccept\b/i);
  });
});
