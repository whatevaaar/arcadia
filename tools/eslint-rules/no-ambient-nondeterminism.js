// Arcadia — custom ESLint rule: ban ambient non-determinism in sim/engine code.
// Copyright (C) 2026 whatevaaar
// This program is free software: you can redistribute it and/or modify it under
// the terms of the GNU Affero General Public License as published by the Free
// Software Foundation, either version 3 of the License, or (at your option) any
// later version. See the LICENSE file and ADR-0008.
//
// Enforces ADR-0002: no ambient randomness or wall-clock time may enter the
// deterministic simulation. The rule is applied (via eslint.config.js file-path
// scoping) to src/sim/** and src/engine/**; render/UI code is exempt because it
// may read the real clock for interpolation/presentation only.
//
// It flags:
//   - Math.random
//   - Date.now, new Date() / new Date(nowRelative), bare `Date` reads
//   - performance.now
//   - crypto.getRandomValues, crypto.randomUUID
//   - engine-variant transcendentals (Math.sin/cos/tan/pow/exp/log/atan2/...),
//     which are not guaranteed bit-exact across JS engines and must route
//     through the sanctioned `simMath.*` helpers instead.

/** Member expressions `object.property` that are forbidden outright. */
const FORBIDDEN_MEMBERS = new Map([
  ['Math.random', 'Math.random is non-deterministic; use the injected seeded Rng (ADR-0002).'],
  ['Date.now', 'Date.now reads the wall clock; the sim must be tick-driven (ADR-0002/0005).'],
  [
    'performance.now',
    'performance.now reads the wall clock; the sim must be tick-driven (ADR-0002/0005).',
  ],
  [
    'crypto.getRandomValues',
    'crypto.getRandomValues is non-deterministic; use the injected seeded Rng (ADR-0002).',
  ],
  [
    'crypto.randomUUID',
    'crypto.randomUUID is non-deterministic; derive ids deterministically (ADR-0002).',
  ],
]);

/**
 * Engine-variant transcendental Math members. These are not guaranteed to be
 * bit-identical across JS engines, so they may not feed the hashed sim state.
 * The sanctioned replacement is a deterministic `simMath.*` helper (ADR-0002).
 */
const TRANSCENDENTAL_METHODS = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'atan2',
  'pow',
  'exp',
  'expm1',
  'log',
  'log2',
  'log10',
  'log1p',
  'sinh',
  'cosh',
  'tanh',
  'cbrt',
  'hypot',
]);

/** Recognize direct/globalThis references and static computed property names. */
function propertyName(node) {
  if (!node.computed && node.property.type === 'Identifier') return node.property.name;
  if (node.computed && node.property.type === 'Literal' && typeof node.property.value === 'string')
    return node.property.value;
  return null;
}
function ambientName(node) {
  if (node.type === 'Identifier') return node.name;
  if (
    node.type === 'MemberExpression' &&
    node.object.type === 'Identifier' &&
    ['globalThis', 'window', 'self', 'global'].includes(node.object.name)
  )
    return propertyName(node);
  return null;
}
function memberName(node) {
  const object = ambientName(node.object);
  const property = propertyName(node);
  return object && property ? `${object}.${property}` : null;
}

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Ban ambient randomness and wall-clock time (and engine-variant transcendentals) in Arcadia sim/engine code (ADR-0002).',
      recommended: true,
    },
    schema: [],
    messages: {
      forbidden: '{{reason}}',
      transcendental:
        'Math.{{method}} is not guaranteed bit-exact across JS engines; use a deterministic simMath.{{method}} helper in sim/engine code (ADR-0002).',
      newDate:
        'new Date() reads the wall clock; the sim must be tick-driven (ADR-0002/0005). Pass time in as ticks.',
      bareDate: '`Date` references the wall clock; the sim must be tick-driven (ADR-0002/0005).',
    },
  },
  create(context) {
    return {
      VariableDeclarator(node) {
        if (!node.init || node.id.type !== 'ObjectPattern') return;
        const object = ambientName(node.init);
        for (const prop of node.id.properties) {
          if (prop.type !== 'Property') continue;
          const key =
            prop.key.type === 'Identifier' && !prop.computed
              ? prop.key.name
              : prop.key.type === 'Literal'
                ? prop.key.value
                : null;
          const forbidden = FORBIDDEN_MEMBERS.get(`${object}.${key}`);
          if (forbidden)
            context.report({ node: prop, messageId: 'forbidden', data: { reason: forbidden } });
          else if (object === 'Math' && TRANSCENDENTAL_METHODS.has(key))
            context.report({ node: prop, messageId: 'transcendental', data: { method: key } });
        }
      },
      MemberExpression(node) {
        const name = memberName(node);
        if (name === null) return;

        const forbidden = FORBIDDEN_MEMBERS.get(name);
        if (forbidden !== undefined) {
          context.report({ node, messageId: 'forbidden', data: { reason: forbidden } });
          return;
        }

        // Engine-variant transcendentals: Math.<transcendental>
        if (ambientName(node.object) === 'Math' && TRANSCENDENTAL_METHODS.has(propertyName(node))) {
          context.report({
            node,
            messageId: 'transcendental',
            data: { method: propertyName(node) },
          });
        }
      },

      // `new Date(...)` — constructing from the ambient clock.
      NewExpression(node) {
        if (ambientName(node.callee) === 'Date') {
          context.report({ node, messageId: 'newDate' });
        }
      },

      // Bare `Date` used as a value (e.g. passed around), not as a type.
      Identifier(node) {
        if (node.name !== 'Date') return;
        const parent = node.parent;
        if (parent === undefined || parent === null) return;
        // Allow `Date.now`-style member access handled above (parent is the
        // MemberExpression object) and `new Date` handled above (parent callee).
        if (parent.type === 'MemberExpression' && parent.object === node) return;
        if (parent.type === 'NewExpression' && parent.callee === node) return;
        // Allow property keys / declarations named Date (not references).
        if (parent.type === 'Property' && parent.key === node && !parent.computed) return;
        if (
          (parent.type === 'FunctionDeclaration' ||
            parent.type === 'VariableDeclarator' ||
            parent.type === 'ClassDeclaration') &&
          parent.id === node
        ) {
          return;
        }
        // Everything else that is an actual value reference to Date is flagged.
        context.report({ node, messageId: 'bareDate' });
      },
    };
  },
};

const plugin = {
  meta: { name: 'arcadia', version: '0.0.0' },
  rules: {
    'no-ambient-nondeterminism': rule,
  },
};

export default plugin;
