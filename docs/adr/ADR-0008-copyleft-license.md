# ADR-0008: License — AGPL-3.0-or-later (copyleft)

- **Status:** Accepted
- **Date:** 2026-12-11
- **Deciders:** whatevaaar
- **Tags:** license, legal, governance

## Context

The project is a **public** repository at `github.com/whatevaaar/arcadia`, owned by GitHub
user `whatevaaar`. The brief mandates a **copyleft** license, naming **AGPL-3.0-or-later** as
the recommendation for a web application and **GPL-3.0** as acceptable, and requires adding a
`LICENSE` file plus the corresponding header/notice.

Arcadia is a **100% client-side web app** with **no backend**, deployed as static files. This
is relevant to the AGPL-vs-GPL choice: AGPL's distinguishing clause (Section 13) closes the
"application service provider / SaaS loophole" by requiring that users who interact with a
modified version **over a network** be offered the corresponding source. For a purely
client-side app, the JavaScript is already delivered to the user's browser, so in practice the
source-availability trigger is close to that of GPL. However:

- The app *could* later gain server-side components (the architecture anticipates Web Workers
  now and conceivably a backend later); AGPL future-proofs the copyleft intent against a SaaS
  deployment.
- AGPL is the strongest standard copyleft and matches the brief's explicit recommendation and
  the owner's clear copyleft intent.

"-or-later" lets the project adopt future FSF-published AGPL versions, which is the
conventional, flexible choice.

## Decision

1. **License the project under `AGPL-3.0-or-later`.**
2. Add a `LICENSE` file containing the full text of the GNU Affero General Public License
   version 3.
3. Add the standard **AGPL notice** and per-file header boilerplate (copyright line +
   "either version 3 of the License, or (at your option) any later version") to source files,
   and surface a visible source-availability notice/link in the app UI (satisfying the spirit
   of AGPL §13 for the deployed web app — e.g., a footer "source" link to the public repo).
4. Set `"license": "AGPL-3.0-or-later"` in `package.json` when scaffolding (Phase 0).
5. Copyright holder line: the project owner (`whatevaaar`), year 2026.
6. **Dependency compatibility:** only use dependencies with licenses compatible with
   AGPL-3.0-or-later (MIT, BSD, Apache-2.0, LGPL, (A)GPL). This is an added screen on the
   ADR-0001 dependency policy; incompatible-licensed dependencies are rejected.

## Consequences

**Positive**

- Strongest copyleft: any distributed or network-served modification must offer source,
  protecting the project's openness even under a future SaaS/backend deployment.
- Matches the brief's recommendation and the owner's intent; no ambiguity for contributors.
- "-or-later" keeps the project aligned with future FSF license updates without re-licensing
  effort.

**Negative / costs**

- AGPL is more restrictive and can deter some commercial adopters/integration; acceptable and
  intended given the copyleft mandate.
- Adds a per-file header and a dependency-license compatibility screen to the workflow.
- For a purely static client-side app today, AGPL §13's extra reach over GPL is largely
  latent; the practical benefit is future-proofing, not an immediate change.

**Neutral**

- Relicensing later requires consent of all copyright holders; with a single owner now, this
  is low-friction, but contributions will accrue copyright (consider a contributor policy if
  the project grows — not required for v1).

## Alternatives considered

- **GPL-3.0-or-later.** Acceptable per the brief and arguably sufficient for a client-side app
  (the JS is already delivered). Rejected in favor of AGPL only to future-proof against a
  server-side deployment and to match the explicit recommendation; it would be a reasonable
  fallback if AGPL ever proves impractical.
- **Permissive (MIT/Apache-2.0).** Rejected: not copyleft; contradicts the mandate.
- **MPL-2.0 (weak/file-level copyleft).** Rejected: weaker than required; allows proprietary
  combination at the module boundary.
- **AGPL without "-or-later" (bare AGPL-3.0).** Rejected: "-or-later" is the more flexible,
  conventional choice and avoids being pinned to a single version.
