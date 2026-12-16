import { describe, expect, it } from 'vitest';
import {
  invisibleRawNotes,
  parseErrorFilterQuery,
  parseErrorKind,
  parseErrorParsers,
  parseErrorReasonCounts,
  parseErrorReasonLabel,
  parseErrorTriageHint,
  parserDisplayName,
  shortParseErrorRaw,
  sortParseErrorRows,
  stripBom,
} from './parseErrorDisplay';

describe('parseErrorDisplay', () => {
  it('shortens common reason strings', () => {
    expect(
      parseErrorReasonLabel(
        'формат распознан парсером(ами) [generic], но строку не удалось разобрать',
      ),
    ).toBe('Не разобрано · Ключ=значение');
    expect(
      parseErrorReasonLabel(
        'формат распознан парсером(ами) [generic], но строку не удалось разобрать',
        new Map([['generic', 'Свой шаблон']]),
      ),
    ).toBe('Не разобрано · Свой шаблон');
    expect(parseErrorReasonLabel('ни один парсер не подошёл (неизвестный формат)')).toBe(
      'Формат не распознан',
    );
    expect(parseErrorReasonLabel('формат не распознан')).toBe('Формат не распознан');
    expect(parseErrorReasonLabel('нет пары IPv4 (src/dst)')).toBe('Пропущено · нет IPv4');
    expect(parseErrorReasonLabel('')).toBe('н/д');
  });

  it('extracts parsers, kind, and filter queries', () => {
    const unparsed = 'формат распознан парсером(ами) [generic], но строку не удалось разобрать';
    expect(parseErrorParsers(unparsed)).toEqual(['generic']);
    expect(parseErrorKind(unparsed)).toBe('unparsed');
    expect(parseErrorFilterQuery(unparsed)).toBe('generic');
    expect(parseErrorKind('ни один парсер не подошёл (неизвестный формат)')).toBe('unknown');
    expect(parseErrorFilterQuery('ни один парсер не подошёл (неизвестный формат)')).toBe(
      'неизвестный формат',
    );
    expect(parserDisplayName('generic')).toBe('Ключ=значение');
    expect(parserDisplayName('cisco-asa')).toBe('Cisco ASA');
    expect(parseErrorTriageHint('unparsed', ['generic'])).toMatch(/проверочный разбор/);
    expect(parseErrorTriageHint('unparsed', ['generic'])).toMatch(/Ключ=значение/);
  });

  it('truncates raw lines, strips BOM, and aggregates reason counts', () => {
    expect(shortParseErrorRaw('src=1.2.3.4 dst=5.6.7.8')).toBe('src=1.2.3.4 dst=5.6.7.8');
    expect(shortParseErrorRaw('a'.repeat(80)).endsWith('…')).toBe(true);
    expect(stripBom('\uFEFFsrc=1')).toBe('src=1');
    expect(invisibleRawNotes('\uFEFFsrc=1')[0]).toMatch(/BOM/);
    expect(invisibleRawNotes('\uFEFFsrc=1')[0]).toMatch(/ломает разбор/);
    expect(
      parseErrorReasonCounts([
        { reason: 'формат распознан парсером(ами) [generic], но строку не удалось разобрать' },
        { reason: 'формат распознан парсером(ами) [generic], но строку не удалось разобрать' },
        { reason: 'ни один парсер не подошёл (неизвестный формат)' },
      ]),
    ).toEqual([
      {
        label: 'Не разобрано · Ключ=значение',
        count: 2,
        kind: 'unparsed',
        filter: 'generic',
        parsers: ['generic'],
        sampleReason: 'формат распознан парсером(ами) [generic], но строку не удалось разобрать',
      },
      {
        label: 'Формат не распознан',
        count: 1,
        kind: 'unknown',
        filter: 'неизвестный формат',
        parsers: [],
        sampleReason: 'ни один парсер не подошёл (неизвестный формат)',
      },
    ]);
  });

  it('pins unparsed rows above unknown noise', () => {
    const sorted = sortParseErrorRows([
      { reason: 'ни один парсер не подошёл (неизвестный формат)', timestamp: '2026-12-04T10:00:00Z' },
      {
        reason: 'формат распознан парсером(ами) [generic], но строку не удалось разобрать',
        timestamp: '2026-12-02T10:00:00Z',
      },
    ]);
    expect(parseErrorKind(sorted[0].reason)).toBe('unparsed');
  });
});
