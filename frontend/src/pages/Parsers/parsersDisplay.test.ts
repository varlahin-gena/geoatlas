import { describe, expect, it } from 'vitest';
import type { ParserItem } from '@/api/parsers';
import {
  apiFieldErrors,
  applyKind,
  builtinNote,
  compileIdentity,
  isUserGateDraft,
  parserMatchesQuery,
  unparsedCountLabel,
  USERGATE_BYTE_HINT,
  compileSpec,
  CREATE_PRIORITY,
  draftFromItem,
  dryRunLead,
  dryRunSentence,
  duplicateDraft,
  fieldMapOccupied,
  kindLabel,
  loadFailureText,
  matchSummary,
  newDraft,
  parseFieldsJSON,
  saveConsequence,
  sourceLabel,
} from './parsersDisplay';

function item(partial: Partial<ParserItem> & Pick<ParserItem, 'id'>): ParserItem {
  return {
    name: partial.name ?? partial.id,
    vendor: partial.vendor ?? partial.id,
    enabled: partial.enabled ?? true,
    priority: partial.priority ?? 100,
    source: partial.source ?? 'db',
    editable: partial.editable ?? true,
    ...partial,
  };
}

describe('parsersDisplay', () => {
  it('labels match, kind, and source without a fake type', () => {
    const cef = item({
      id: 'usergate',
      name: 'UserGate CEF',
      vendor: 'usergate',
      seed: true,
      kind: 'cef',
      spec: { kind: 'cef', match: { cef_vendor: 'Usergate' }, fields: { src: 'src', dst: 'dst' } },
    });
    expect(matchSummary(cef)).toBe('CEF: Usergate');
    expect(kindLabel(cef)).toBe('CEF');
    expect(sourceLabel(cef)).toBe('шаблон');

    const kv = item({
      id: 'generic',
      kind: 'kv',
      spec: { kind: 'kv', match: { required_keys: ['src', 'dst'] }, fields: { src: 'src', dst: 'dst' } },
    });
    expect(matchSummary(kv)).toBe('ключи: src, dst');
    expect(kindLabel(kv)).toBe('Ключ=значение');

    const asa = item({ id: 'cisco-asa', source: 'builtin', editable: false });
    const ftd = item({ id: 'cisco-ftd', source: 'builtin', editable: false });
    expect(matchSummary(asa)).toBe('%ASA-');
    expect(matchSummary(ftd)).toBe('%FTD-');
    expect(kindLabel(asa)).toBe('Встроенный');
    expect(kindLabel(asa)).not.toBe('н/д');
    expect(builtinNote('cisco-asa')?.maps.join(' ')).toMatch(/разрешено \(allow\)/);
    expect(builtinNote('cisco-asa')?.maps.join(' ')).toMatch(/запрещено \(deny\)/);
    expect(builtinNote('cisco-asa')?.maps.join(' ')).not.toMatch(/allow или deny/);
    expect(builtinNote('cisco-ftd')?.match).toBe('%FTD-');
    expect(builtinNote('cisco-ftd')?.maps[0]).toMatch(/SrcIP/);
    expect(builtinNote('usergate')).toBeNull();
  });

  it('rejects an empty priority and does not coerce it to zero', () => {
    const draft = { ...newDraft(), name: 'Мой', id: 'moy-mse', cefVendor: 'Vendor' };
    expect(draft.priorityText).toBe(CREATE_PRIORITY);
    expect(compileIdentity({ ...draft, priorityText: '' }, true).errors.priority).toMatch(/не заменяется нулём/);
    expect(compileIdentity({ ...draft, priorityText: '' }, true).priority).toBeUndefined();
    expect(compileIdentity({ ...draft, priorityText: '0' }, true).errors.priority).toMatch(/250/);
    expect(compileIdentity({ ...draft, priorityText: '15' }, false).priority).toBe(15);
    expect(compileIdentity({ ...draft, priorityText: '0' }, false).priority).toBe(0);
  });

  it('reports Russian field errors for map, CEF, JSON, and kind', () => {
    const draft = { ...newDraft(), name: 'Мой', id: 'moy-mse', cefVendor: '' };
    const missingVendor = compileSpec(draft);
    expect(missingVendor.ok).toBe(false);
    if (!missingVendor.ok) expect(missingVendor.errors.cefVendor).toMatch(/CEF/);

    const cleared = {
      ...draft,
      cefVendor: 'Vendor',
      fields: { ...draft.fields, src: '', dst: '' },
    };
    const missingIps = compileSpec(cleared);
    expect(missingIps.ok).toBe(false);
    if (!missingIps.ok) expect(missingIps.errors.fields).toMatch(/источника/);

    expect(parseFieldsJSON('{"foo":"bar"}').ok).toBe(false);
    expect(parseFieldsJSON('{').ok).toBe(false);
    expect(compileSpec({ ...draft, kind: '' }).ok).toBe(false);

    expect(apiFieldErrors('cef: match.cef_vendor is required')?.cefVendor).toMatch(/CEF/);
    expect(apiFieldErrors('fields.src and fields.dst are required')?.fields).toMatch(/назначения/);
    expect(apiFieldErrors('unknown kind "xml"')?.kind).toMatch(/Неизвестный тип/);
    expect(apiFieldErrors('invalid character')).toBeTruthy();
  });

  it('confirms a non-empty map before a kind switch replaces it', () => {
    const draft = newDraft();
    expect(fieldMapOccupied(draft)).toBe(true);
    const next = applyKind(draft, 'kv');
    expect(next.kind).toBe('kv');
    expect(next.fields.rule).toBe('rule');
    expect(next.fieldsJSON).toBeNull();
    const empty = { ...draft, fields: { ...draft.fields, src: '', dst: '', spt: '', dpt: '', act: '', proto: '' } };
    expect(fieldMapOccupied(empty)).toBe(false);
  });

  it('duplicates a seed into a new draft and explains save and load', () => {
    const seed = item({
      id: 'usergate',
      name: 'UserGate CEF',
      seed: true,
      priority: 100,
      spec: {
        kind: 'cef',
        match: { cef_vendor: 'Usergate' },
        fields: { src: 'src', dst: 'dst' },
        samples: ['CEF:0|Usergate|one'],
      },
    });
    const copy = duplicateDraft(seed);
    expect(copy.id).toBe('usergate-copy');
    expect(copy.name).toBe('UserGate CEF (копия)');
    expect(copy.cefVendor).toBe('Usergate');
    expect(copy.samplesText).toBe('CEF:0|Usergate|one');
    expect(draftFromItem(seed).priorityText).toBe('100');

    expect(saveConsequence(true)).toMatch(/парсер/i);
    expect(saveConsequence(true)).not.toMatch(/правил[оа]/i);
    expect(saveConsequence(false)).toMatch(/выключенным/);
    expect(loadFailureText('Failed to fetch')).toMatch(/парсеры/i);
    expect(loadFailureText('internal server error')).toMatch(/parser_rules/);
  });

  it('puts a Russian dry-run outcome ahead of the raw row', () => {
    expect(
      dryRunSentence({
        n: 1,
        line: 'x',
        parsed: true,
        skipped: false,
        src_ip: '10.0.0.1',
        dst_ip: '10.0.0.2',
        action: 'allow',
        src_zone: 'inside',
        dst_zone: 'outside',
        rule: 'AllowOut',
      }),
    ).toBe('Разобрано: источник 10.0.0.1, назначение 10.0.0.2, действие allow, зоны inside → outside, правило AllowOut.');
    expect(dryRunSentence({ n: 1, line: 'x', parsed: false, skipped: false, reason: 'no match' })).toBe(
      'Не разобрано: no match',
    );
    expect(
      dryRunLead({
        received: 2,
        parsed: 1,
        skipped: 0,
        errors: 1,
        results: [
          { n: 1, line: 'a', parsed: true, skipped: false, src_ip: '1.1.1.1', dst_ip: '2.2.2.2', action: 'deny' },
          { n: 2, line: 'b', parsed: false, skipped: false },
        ],
      }),
    ).toBe('Разобрано 1 из 2.');
  });

  it('names unparsed lines and finds a parser by name or match', () => {
    expect(unparsedCountLabel(0)).toBeNull();
    expect(unparsedCountLabel(1)).toBe('1 строка не разобрана');
    expect(unparsedCountLabel(2)).toBe('2 строки не разобраны');
    expect(unparsedCountLabel(5)).toBe('5 строк не разобраны');
    expect(unparsedCountLabel(11)).toBe('11 строк не разобраны');
    expect(unparsedCountLabel(21)).toBe('21 строка не разобрана');
    expect(unparsedCountLabel(33)).toBe('33 строки не разобраны');
    expect(unparsedCountLabel(100)).toBe('99+ строк не разобраны');

    const cef = item({
      id: 'usergate',
      name: 'UserGate CEF',
      vendor: 'usergate',
      kind: 'cef',
      spec: { kind: 'cef', match: { cef_vendor: 'Usergate' }, fields: { src: 'src', dst: 'dst' } },
    });
    expect(parserMatchesQuery(cef, '')).toBe(true);
    expect(parserMatchesQuery(cef, 'usergate')).toBe(true);
    expect(parserMatchesQuery(cef, 'CEF: Usergate')).toBe(true);
    expect(parserMatchesQuery(cef, 'fortinet')).toBe(false);
    expect(isUserGateDraft({ vendor: 'usergate', cefVendor: '' })).toBe(true);
    expect(isUserGateDraft({ vendor: 'cisco', cefVendor: 'Usergate' })).toBe(true);
    expect(isUserGateDraft({ vendor: 'fortinet', cefVendor: 'Fortinet' })).toBe(false);
    expect(USERGATE_BYTE_HINT).toMatch(/in/);
  });
});
