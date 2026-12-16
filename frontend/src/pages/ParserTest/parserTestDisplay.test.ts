import { describe, expect, it } from 'vitest';
import {
  actionPresentation,
  errorsChipLabel,
  formatByteMeasure,
  formatMeasure,
  formatParseCell,
  geoField,
  humanizeSkipReason,
  normalizeParseSamples,
  parseRowStatus,
  parseRowStatusLabel,
  parseTestSentence,
  presetLabel,
  readParserTestEditor,
  resultIsStale,
  sampleDescLine,
  shortParseLine,
  skipIsWarn,
  skipMissingIpv4Pair,
  vendorDisplayName,
} from './parserTestDisplay';

describe('parserTestDisplay', () => {
  it('maps status and labels', () => {
    expect(parseRowStatus({ parsed: true })).toBe('parsed');
    expect(parseRowStatus({ skipped: true })).toBe('skipped');
    expect(parseRowStatus({})).toBe('error');
    expect(parseRowStatusLabel('parsed')).toBe('Разобрано');
    expect(parseRowStatusLabel('skipped')).toBe('Пропущено');
    expect(parseRowStatusLabel('error')).toBe('Ошибка');
  });

  it('keeps zero and uses an em dash for empty cells', () => {
    expect(formatParseCell('allow')).toBe('allow');
    expect(formatParseCell('  ')).toBe('—');
    expect(formatParseCell(undefined)).toBe('—');
    expect(formatParseCell(null)).toBe('—');
    expect(formatParseCell(0)).toBe('0');
    expect(formatParseCell(443)).toBe('443');
    expect(formatMeasure(undefined)).toBe('0');
    expect(formatMeasure(0)).toBe('0');
    expect(formatByteMeasure(undefined, '')).toBe('—');
    expect(formatByteMeasure(0, '')).toBe('—');
    expect(formatByteMeasure(0, 'bytes')).toBe('0');
    expect(formatByteMeasure(12, 'in')).toBe('12');
    expect(shortParseLine('a'.repeat(90)).endsWith('…')).toBe(true);
  });

  it('labels actions and writes a dry-run sentence', () => {
    expect(actionPresentation('accept')).toEqual({ label: 'Разрешено', raw: 'accept' });
    expect(actionPresentation('deny')).toEqual({ label: 'Блок', raw: 'deny' });
    expect(actionPresentation('close').label).toBe('Неизвестно');
    expect(
      parseTestSentence({
        parsed: true,
        src_ip: '10.0.0.1',
        src_port: 123,
        dst_ip: '10.0.0.2',
        dst_port: 443,
        action: 'allow',
        src_zone: 'inside',
        dst_zone: 'outside',
        rule: 'AllowOut',
      }),
    ).toBe(
      'Разобрано: источник 10.0.0.1:123, назначение 10.0.0.2:443, действие Разрешено, зоны inside → outside, правило AllowOut.',
    );
    expect(parseTestSentence({ skipped: true, reason: 'нет пары IPv4 (src/dst)' })).toMatch(/пары IPv4/);
    expect(
      parseTestSentence({
        skipped: true,
        reason: 'нет пары IPv4 (src/dst)',
        line: '%ASA-4-106023: Deny ... 10.1.1.2',
      }),
    ).toMatch(/пары IPv4/);
    expect(parseTestSentence({ reason: 'формат' })).toBe('Не разобрано.');
  });

  it('warns when a skip still shows an incomplete address', () => {
    expect(skipMissingIpv4Pair({ skipped: true, reason: 'нет пары IPv4 (src/dst)', line: 'src=10.0.0.1' })).toBe(
      true,
    );
    expect(skipIsWarn({ skipped: true, reason: 'нет пары IPv4 (src/dst)', line: 'src=10.0.0.1' })).toBe(true);
    expect(skipIsWarn({ skipped: true, reason: 'нет пары IPv4 (src/dst)', line: 'no addresses' })).toBe(false);
    expect(skipIsWarn({ skipped: true, reason: 'служебное', line: 'from 10.1.1.1' })).toBe(true);
    expect(skipIsWarn({ skipped: true, reason: 'служебное', line: 'no addresses' })).toBe(false);
    expect(geoField('')).toBe('нет');
    expect(geoField('RU')).toBe('RU');
  });

  it('declines error chips and shows vendor names', () => {
    expect(errorsChipLabel(0)).toBe('ошибок');
    expect(errorsChipLabel(1)).toBe('ошибка');
    expect(errorsChipLabel(2)).toBe('ошибки');
    expect(errorsChipLabel(5)).toBe('ошибок');
    expect(vendorDisplayName('cisco-asa')).toBe('Cisco ASA');
    expect(vendorDisplayName('usergate')).toBe('UserGate');
    expect(
      humanizeSkipReason('распознано парсером «cisco-asa», событие осознанно пропущено', {
        vendor: 'cisco-asa',
        parser_name: 'Cisco ASA',
      }),
    ).toContain('«Cisco ASA»');
  });

  it('uses human preset labels and sample descriptions', () => {
    expect(presetLabel('cisco-asa')).toBe('Cisco ASA');
    expect(presetLabel('generic')).toBe('Ключ=значение');
    expect(presetLabel('custom')).toBe('custom');
    expect(sampleDescLine([{ line: 'a', desc: 'один' }, { line: 'b', desc: 'один' }, { line: 'c', desc: 'два' }])).toBe(
      'один · два',
    );
  });

  it('reads the richer samples payload and the old line lists', () => {
    expect(
      normalizeParseSamples({
        samples: { usergate: [{ line: 'CEF', desc: 'трафик' }] },
      }),
    ).toEqual({ usergate: [{ line: 'CEF', desc: 'трафик' }] });
    expect(normalizeParseSamples({ fortigate: ['raw'] })).toEqual({
      fortigate: [{ line: 'raw', desc: '' }],
    });
  });

  it('keeps prefill until it is acknowledged, then restores the draft', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    expect(readParserTestEditor(storage)).toEqual({ text: '', fromErrors: false, bomStripped: false });
    store.set('nm.parserTest.prefill', '\uFEFFsrc=1.1.1.1');
    expect(readParserTestEditor(storage)).toEqual({
      text: 'src=1.1.1.1',
      fromErrors: true,
      bomStripped: true,
    });
    store.set('nm.parserTest.draft', 'src=1.1.1.1 dst=8.8.8.8');
    expect(readParserTestEditor(storage).text).toBe('src=1.1.1.1 dst=8.8.8.8');
    expect(readParserTestEditor(storage).fromErrors).toBe(true);
    expect(resultIsStale('a', 'b', true)).toBe(true);
    expect(resultIsStale('a', 'a', true)).toBe(false);
    expect(resultIsStale(null, 'a', true)).toBe(false);
  });
});
