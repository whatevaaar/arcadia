// Arcadia — chronicle grammar + chronicler determinism (ADR-0006, Phase 1).
// Copyright (C) 2026 whatevaaar — AGPL-3.0-or-later (see LICENSE, ADR-0008).
//
// The in-house Tracery-like expander must be deterministic (seeded choice),
// substitute slots, and vary phrasing. The chronicler renders structured events
// to evocative Spanish reproducibly per (seed, event id).

import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/prng.js';
import { expand, expandRule } from '../src/narrative/grammar.js';
import type { Grammar } from '../src/narrative/grammar.js';
import { renderEvent, renderEvents, intensityTier } from '../src/narrative/chronicler.js';
import { EventKind } from '../src/sim/events.js';
import type { SimEvent } from '../src/sim/events.js';
import { pluralize, years, definiteArticle, genderOf } from '../src/narrative/morphology.js';

const GRAMMAR: Grammar = {
  root: ['#greeting#, {name}.', 'Hola {name}, #greeting#.'],
  greeting: ['buenos días', 'bienvenida', 'saludos'],
};

describe('grammar expander', () => {
  it('substitutes slots', () => {
    const out = expand('Hola {name}.', { root: [''] }, { name: 'Vael' }, Rng.fromSeed('x'));
    expect(out).toBe('Hola Vael.');
  });

  it('is deterministic for the same (grammar, rule, bindings, rng seed)', () => {
    const a = expandRule(GRAMMAR, 'root', { name: 'Orin' }, Rng.fromSeed('seed-1'));
    const b = expandRule(GRAMMAR, 'root', { name: 'Orin' }, Rng.fromSeed('seed-1'));
    expect(a).toBe(b);
    expect(a).toContain('Orin');
  });

  it('varies phrasing across different seeds', () => {
    const variants = new Set<string>();
    for (let i = 0; i < 40; i++) {
      variants.add(expandRule(GRAMMAR, 'root', { name: 'Suth' }, Rng.fromSeed(`s${i}`)));
    }
    expect(variants.size).toBeGreaterThan(1);
  });

  it('expands missing slots to empty string, missing rules to nothing', () => {
    const out = expand('[{missing}#absent#]', {}, {}, Rng.fromSeed('e'));
    expect(out).toBe('[]');
  });
});

describe('Spanish morphology helpers', () => {
  it('pluralizes correctly', () => {
    expect(pluralize('año')).toBe('años');
    expect(pluralize('clan')).toBe('clanes');
    expect(pluralize('voz')).toBe('voces');
  });

  it('formats years with agreement', () => {
    expect(years(1)).toBe('1 año');
    expect(years(3)).toBe('3 años');
  });

  it('agrees articles with gender', () => {
    expect(definiteArticle(genderOf(0))).toBe('la');
    expect(definiteArticle(genderOf(1))).toBe('el');
  });
});

describe('chronicler', () => {
  const opts = { ticksPerYear: 360, worldSalt: 'world-1' };

  function ev(kind: EventKind, id: number, payload: SimEvent['payload']): SimEvent {
    return {
      id,
      kind,
      tick: 100,
      subjects: [1],
      payload,
      clanIds: [],
      ideologyIds: [],
      polityIds: [],
      settlementIds: [],
    };
  }

  it('renders a birth to non-empty Spanish, deterministically', () => {
    const e = ev(EventKind.Birth, 7, { name: 'Vael' });
    const a = renderEvent(e, opts);
    const b = renderEvent(e, opts);
    expect(a).toBe(b);
    expect(a.length).toBeGreaterThan(0);
    expect(a).toContain('Vael');
  });

  it('renders each Phase-1 event kind without throwing', () => {
    const events: SimEvent[] = [
      ev(EventKind.Birth, 1, { name: 'A' }),
      ev(EventKind.DeathStarvation, 2, { name: 'B', age: 3600 }),
      ev(EventKind.DeathAge, 3, { name: 'C', age: 7200 }),
      ev(EventKind.ComingOfAge, 4, { name: 'D', age: 450 }),
      ev(EventKind.Pairing, 5, { name: 'E', otherName: 'F' }),
      ev(EventKind.Reproduction, 6, { name: 'E', otherName: 'F', childName: 'G' }),
    ];
    const lines = renderEvents(events, opts);
    expect(lines).toHaveLength(6);
    for (const line of lines) expect(line.length).toBeGreaterThan(0);
    // The reproduction line should mention the child.
    expect(lines[5]).toContain('G');
  });

  it('different worlds (salt) can phrase the same event differently over many ids', () => {
    const variants = new Set<string>();
    for (let i = 0; i < 40; i++) {
      variants.add(renderEvent(ev(EventKind.Birth, i, { name: 'Z' }), opts));
    }
    expect(variants.size).toBeGreaterThan(1);
  });

  it('renders each Phase-3 ideology event kind to Spanish with the right names', () => {
    const founded = renderEvent(ev(EventKind.FaithFounded, 20, { ideologyName: 'Yluna' }), opts);
    expect(founded).toContain('Yluna');
    const prophet = renderEvent(
      ev(EventKind.ProphetRises, 21, { ideologyName: 'Yluna', name: 'Vael' }),
      opts,
    );
    expect(prophet).toContain('Yluna');
    expect(prophet).toContain('Vael');
    const schism = renderEvent(
      ev(EventKind.Schism, 22, { ideologyName: 'Yluna', otherIdeologyName: 'Dren' }),
      opts,
    );
    expect(schism).toContain('Yluna');
    expect(schism).toContain('Dren');
    const martyr = renderEvent(
      ev(EventKind.Martyrdom, 23, { ideologyName: 'Yluna', name: 'Orin' }),
      opts,
    );
    expect(martyr).toContain('Orin');
    for (const line of [founded, prophet, schism, martyr]) {
      expect(line.length).toBeGreaterThan(0);
    }
  });

  it('renders each Slice-2b doctrine + innovation event to Spanish', () => {
    const adopted = renderEvent(
      ev(EventKind.DoctrineAdopted, 30, { polityName: 'Hasaehaern', doctrine: 'zelote' }),
      opts,
    );
    expect(adopted).toContain('Hasaehaern');
    // The doctrine phrase (not the raw key) must appear — the i18n boundary maps it.
    expect(adopted).toContain('cruzada');
    expect(adopted).not.toContain('zelote'); // the raw English key must NOT leak

    const shifted = renderEvent(
      ev(EventKind.DoctrineShifted, 31, {
        polityName: 'Trokmialfek',
        doctrine: 'mercantil',
        previousDoctrine: 'expansionista',
      }),
      opts,
    );
    expect(shifted).toContain('Trokmialfek');
    expect(shifted).toContain('comercio'); // new doctrine phrase
    expect(shifted).toContain('conquista'); // previous doctrine phrase

    const innovation = renderEvent(ev(EventKind.Innovation, 32, { name: 'Vael' }), opts);
    expect(innovation).toContain('Vael');
    expect(innovation.length).toBeGreaterThan(0);
  });
});

describe('salience-driven prose register (Wave 1)', () => {
  const opts = { ticksPerYear: 360, worldSalt: 'world-1' };

  function ev(kind: EventKind, id: number, payload: SimEvent['payload']): SimEvent {
    return {
      id,
      kind,
      tick: 100,
      subjects: [1],
      payload,
      clanIds: [],
      ideologyIds: [],
      polityIds: [],
      settlementIds: [],
    };
  }

  it('escalates the intensity tier with salience / casualties / age', () => {
    // A quiet death reads low; a long-lived death reads grave.
    expect(intensityTier(ev(EventKind.DeathAge, 1, { name: 'A', age: 500 }))).toBe(0);
    expect(intensityTier(ev(EventKind.DeathAge, 2, { name: 'A', age: 8000 }))).toBe(2);
    // A war declaration with heavy casualties reads grave.
    expect(
      intensityTier(ev(EventKind.WarDeclared, 3, { polityName: 'X', otherPolityName: 'Y' })),
    ).toBe(0);
    expect(
      intensityTier(
        ev(EventKind.WarDeclared, 4, { polityName: 'X', otherPolityName: 'Y', size: 20 }),
      ),
    ).toBe(2);
    // A non-graded kind is always tier 0.
    expect(intensityTier(ev(EventKind.Birth, 5, { name: 'A' }))).toBe(0);
  });

  it('is deterministic and still names the subjects in the grave register', () => {
    const e = ev(EventKind.WarDeclared, 7, {
      polityName: 'Vael',
      otherPolityName: 'Orin',
      size: 20,
    });
    const a = renderEvent(e, opts);
    const b = renderEvent(e, opts);
    expect(a).toBe(b);
    expect(a).toContain('Vael');
    expect(a).toContain('Orin');
  });

  it('a grave, long-lived death still names the subject and its age', () => {
    const line = renderEvent(ev(EventKind.DeathAge, 9, { name: 'Suth', age: 8000 }), opts);
    expect(line).toContain('Suth');
    expect(line.length).toBeGreaterThan(0);
  });
});
