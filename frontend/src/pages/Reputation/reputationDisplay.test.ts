import { describe, expect, it } from 'vitest';
import {
  reputationCategoryLabel,
  reputationErrorRu,
  reputationFormatLabel,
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
    expect(reputationSourceLabel('url')).toBe('URL');
    expect(reputationSourceLabel('upload')).toBe('Файл');
  });

  it('shortens feed URLs to filename', () => {
    expect(
      shortReputationUrl(
        'https://raw.githubusercontent.com/firehol/blocklist-ipsets/master/botscout_1d.ipset',
      ),
    ).toBe('botscout_1d.ipset');
    expect(shortReputationUrl('https://www.spamhaus.org/drop/drop_v4.json')).toBe('drop_v4.json');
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
  });
});
