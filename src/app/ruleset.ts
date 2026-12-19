// Arcadia — versioned world links. Historical seeds remain on the v1 ruleset.
export const LEGACY_RULESET = 'v1';
export const GENESIS_RULESET = 'genesis-v2';
export type Ruleset = typeof LEGACY_RULESET | typeof GENESIS_RULESET;

export function parseRuleset(search: string): Ruleset {
  const params = new URLSearchParams(search);
  const ruleset = params.get('ruleset');
  return ruleset === GENESIS_RULESET || (ruleset === null && !params.has('seed'))
    ? GENESIS_RULESET
    : LEGACY_RULESET;
}

export function rulesetUrl(
  origin: string,
  pathname: string,
  seed: string,
  ruleset: Ruleset,
): string {
  return `${origin}${pathname}?${new URLSearchParams({ seed, ruleset })}`;
}
