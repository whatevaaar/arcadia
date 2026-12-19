import { describe, expect, it } from 'vitest';
import { GENESIS_RULESET, LEGACY_RULESET, parseRuleset, rulesetUrl } from '../src/app/ruleset.js';

describe('versioned Arcadia links', () => {
  it('preserves existing seed links and unsupported rulesets', () => {
    expect(parseRuleset('?seed=ogfbmuitc2hr')).toBe(LEGACY_RULESET);
    expect(parseRuleset('?ruleset=unknown')).toBe(LEGACY_RULESET);
  });

  it('opens fresh worlds in Second Genesis', () => {
    expect(parseRuleset('')).toBe(GENESIS_RULESET);
    expect(parseRuleset('?ruleset=v1')).toBe(LEGACY_RULESET);
  });
  it('roundtrips a versioned experimental link with an escaped seed', () => {
    const url = new URL(rulesetUrl('https://example.com', '/', 'café & río', GENESIS_RULESET));
    expect(parseRuleset(url.search)).toBe(GENESIS_RULESET);
    expect(url.searchParams.get('seed')).toBe('café & río');
  });
});
