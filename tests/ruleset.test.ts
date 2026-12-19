import { describe, expect, it } from 'vitest';
import { buildWorldUrl, parseSeedFromSearch } from '../src/app/seed.js';

describe('Arcadia world links', () => {
  it('accepts old classic and Genesis URLs as seed inputs, not engine selectors', () => {
    expect(parseSeedFromSearch('?seed=ogfbmuitc2hr&ruleset=v1')).toBe('ogfbmuitc2hr');
    expect(parseSeedFromSearch('?seed=ogfbmuitc2hr&ruleset=genesis-v2')).toBe('ogfbmuitc2hr');
  });
  it('writes only the canonical seed URL', () => {
    const url = new URL(buildWorldUrl('https://example.com', '/', 'café & río'));
    expect(url.searchParams.has('ruleset')).toBe(false);
    expect(parseSeedFromSearch(url.search)).toBe('café & río');
  });
});
