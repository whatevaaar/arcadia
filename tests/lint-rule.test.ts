// Arcadia — proof that the determinism ESLint rule actually fires (ADR-0002).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// Loads the custom rule and the deliberately-offending fixture, runs ESLint over
// the fixture with the rule enabled, and asserts a violation is reported for
// each banned construct. This guarantees a stray Math.random()/Date.now()/etc.
// in sim/engine code would fail `npm run lint`.

import { describe, it, expect } from 'vitest';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { ESLint } from 'eslint';
import tsParser from '@typescript-eslint/parser';
import arcadia from '../tools/eslint-rules/no-ambient-nondeterminism.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixturePath = resolve(here, 'fixtures/sim-nondeterminism.fixture.ts');

function makeLinter(): ESLint {
  return new ESLint({
    // Ignore the project's own config files; use only what we pass here.
    overrideConfigFile: true,
    // The fixture is normally ignored by the project config; force-include it.
    ignore: false,
    overrideConfig: [
      {
        files: ['**/*.ts'],
        languageOptions: {
          parser: tsParser,
          ecmaVersion: 2022,
          sourceType: 'module',
        },
        plugins: { arcadia },
        rules: {
          'arcadia/no-ambient-nondeterminism': 'error',
        },
      },
    ],
  });
}

describe('arcadia/no-ambient-nondeterminism', () => {
  it('reports violations on the offending fixture', async () => {
    const eslint = makeLinter();
    const results = await eslint.lintFiles([fixturePath]);
    expect(results).toHaveLength(1);
    const result = results[0];
    if (result === undefined) throw new Error('no lint result');

    // Every reported message must be from our rule, and there must be several.
    expect(result.errorCount).toBeGreaterThanOrEqual(4);
    for (const message of result.messages) {
      expect(message.ruleId).toBe('arcadia/no-ambient-nondeterminism');
    }

    const text = result.messages.map((m) => m.message).join('\n');
    expect(text).toMatch(/Math\.random/);
    expect(text).toMatch(/wall clock/);
    expect(text).toMatch(/bit-exact/); // the transcendental message
  });

  it('does NOT flag clean, deterministic code', async () => {
    const eslint = makeLinter();
    const cleanSource = [
      'export function add(a: number, b: number): number {',
      '  return a + b;',
      '}',
      'export function scale(x: number): number {',
      '  return Math.floor(x * 2) + Math.min(x, 3);',
      '}',
    ].join('\n');
    const results = await eslint.lintText(cleanSource, { filePath: 'clean.ts' });
    const result = results[0];
    if (result === undefined) throw new Error('no lint result');
    expect(result.errorCount).toBe(0);
  });
});

it.each([
  'Math["random"]()',
  'globalThis.Math.random()',
  'const { random } = Math; random()',
  'const { sin: wave } = Math; wave(1)',
  'globalThis["Math"]["sin"](1)',
  'new globalThis.Date()',
  'globalThis.performance["now"]()',
])('rejects ambient access: %s', async (source) => {
  const [result] = await makeLinter().lintText(source, { filePath: 'probe.ts' });
  expect(result?.errorCount).toBeGreaterThan(0);
});
