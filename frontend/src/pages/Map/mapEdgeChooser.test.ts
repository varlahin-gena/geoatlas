import { describe, expect, it } from 'vitest';
import {
  edgeChooserLabel,
  uniqueLinesFromEdgePicks,
} from './mapEdgeChooser';
import type { MapLine } from './mapTypes';

function line(partial: Partial<MapLine> & Pick<MapLine, 'src' | 'dst'>): MapLine {
  return {
    src_lat: 1,
    src_lon: 2,
    dst_lat: 3,
    dst_lon: 4,
    count: 1,
    ...partial,
  };
}

describe('uniqueLinesFromEdgePicks', () => {
  it('returns primary alone when no other hits', () => {
    const primary = line({ src: 'a', dst: 'b', count: 5 });
    expect(uniqueLinesFromEdgePicks([], primary)).toEqual([primary]);
    expect(uniqueLinesFromEdgePicks(null, primary)).toEqual([primary]);
  });

  it('dedupes by edge key and keeps primary first', () => {
    const primary = line({ src: 'a', dst: 'b', count: 2, src_label: 'A' });
    const other = line({ src: 'c', dst: 'd', count: 90, src_label: 'C' });
    const dup = line({ src: 'a', dst: 'b', count: 2 });
    const hits = [
      { object: other, layer: { id: 'arcs' } },
      { object: dup, layer: { id: 'arcs-hi' } },
      { object: { foo: 1 }, layer: { id: 'arcs' } },
      { object: line({ src: 'e', dst: 'f' }), layer: { id: 'nodes' } },
    ];
    const out = uniqueLinesFromEdgePicks(hits, primary);
    expect(out.map((l) => l.src)).toEqual(['a', 'c']);
    expect(out[0]).toBe(primary);
  });

  it('sorts siblings by count and respects limit', () => {
    const primary = line({ src: 'a', dst: 'b', count: 1 });
    const hits = [
      { object: line({ src: 'x', dst: '1', count: 3 }), layer: { id: 'arcs' } },
      { object: line({ src: 'x', dst: '2', count: 30 }), layer: { id: 'arcs' } },
      { object: line({ src: 'x', dst: '3', count: 10 }), layer: { id: 'arcs' } },
    ];
    const out = uniqueLinesFromEdgePicks(hits, primary, 3);
    expect(out).toHaveLength(3);
    expect(out[1].dst).toBe('2');
    expect(out[2].dst).toBe('3');
  });
});

describe('edgeChooserLabel', () => {
  it('joins endpoints, count and RU status', () => {
    expect(
      edgeChooserLabel(
        line({
          src: 'a',
          dst: 'b',
          src_label: 'Бангалор',
          dst_label: 'Омск',
          count: 750,
          status: 'blocked',
        }),
      ),
    ).toBe('Бангалор → Омск · 750 · заблокировано');
  });
});
