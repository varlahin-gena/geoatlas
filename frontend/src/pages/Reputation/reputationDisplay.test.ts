import { describe, expect, it } from 'vitest';
import {
  reputationCategoryFormatHint,
  reputationCategoryLabel,
  reputationErrorRu,
  reputationFormatLabel,
  reputationFormatShort,
  reputationOverlapNotes,
  reputationSourceLabel,
  shortReputationUrl,
} from './reputationDisplay';

describe('reputationDisplay', () => {
  it('maps known categories and formats', () => {
    expect(reputationCategoryLabel('attacks')).toBe('Атаки');
    expect(reputationCategoryLabel('C2')).toBe('Командные серверы (C2)');
    expect(reputationCategoryLabel('block')).toBe('Репутационный блоклист');
    expect(reputationCategoryLabel('drop')).toBe('Spamhaus DROP');
    expect(reputationCategoryLabel('weird')).toBe('weird');
    expect(reputationFormatLabel('netset')).toBe('Список IP (netset)');
    expect(reputationFormatLabel('spamhaus_json')).toBe('Spamhaus JSON');
    expect(reputationFormatShort('netset')).toBe('');
    expect(reputationFormatShort('spamhaus_json')).toBe('Spamhaus JSON');
    expect(reputationFormatShort('csv_ip')).toBe('CSV');
    expect(reputationSourceLabel('url')).toBe('URL');
    expect(reputationSourceLabel('upload')).toBe('Файл');
  });

  it('shortens feed URLs to host / file', () => {
    expect(
      shortReputationUrl(
        'https://raw.githubusercontent.com/firehol/blocklist-ipsets/master/botscout_1d.ipset',
      ),
    ).toBe('raw.githubusercontent.com / botscout_1d.ipset');
    expect(shortReputationUrl('https://www.spamhaus.org/drop/drop_v4.json')).toBe(
      'spamhaus.org / drop_v4.json',
    );
    expect(shortReputationUrl('')).toBe('н/д');
    expect(shortReputationUrl('not a url but somehow long enough to need truncation!!!!')).toMatch(
      /…/,
    );
  });

  it('translates known API errors', () => {
    expect(reputationErrorRu('invalid feed name (use letters, digits, _-; max 64)')).toMatch(
      /латиница/i,
    );
    expect(reputationErrorRu('url is required')).toMatch(/URL/i);
    expect(reputationErrorRu('feed "x" already exists')).toMatch(/уже есть/);
    expect(reputationErrorRu('missing required columns: Network, List, Category')).toMatch(
      /Network/,
    );
    expect(reputationErrorRu('connection refused')).toMatch(/Не удалось/);
  });

  it('flags overlapping alternate sources', () => {
    expect(reputationOverlapNotes(['spamhaus_drop', 'spamhaus_drop_official', 'dshield'])).toHaveLength(
      1,
    );
    expect(reputationOverlapNotes(['dshield', 'feodo'])).toEqual([]);
  });

  it('hints unusual category×format pairs without blocking', () => {
    expect(reputationCategoryFormatHint('drop', 'spamhaus_json')).toBeNull();
    expect(reputationCategoryFormatHint('attacks', 'netset')).toBeNull();
    expect(reputationCategoryFormatHint('spam', 'spamhaus_json')).toMatch(/Spamhaus DROP/);
  });
});
