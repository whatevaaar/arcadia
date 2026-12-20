# Technical hardening — phase 35 onward

Keep the existing game behavior and deterministic state as the contract. Each
phase is a separate PR; merge only with successful CI and Sonar Quality Gate
on the exact head commit, in dependency order. A skipped or absent check is not
a pass. If Sonar is not provisioned, keep the phases stacked and unmerged.

| Phase | Scope                       | Acceptance                                                                     |
| ----- | --------------------------- | ------------------------------------------------------------------------------ |
| 35    | Quality gate                | Disjoint FAST/SLOW, active-code LCOV, coverage floor, required Sonar scan      |
| 36    | Checkpoints and determinism | Corrupt inputs rejected; bypasses caught; same seeded replay                   |
| 37    | Browser regression          | Real Chromium desktop/mobile, save/reload, canvas and interaction assertions   |
| 38    | App structure               | Extract persistence and observation state/logic; maintain UI and replay tests  |
| 39    | Simulation and rendering    | Extract bounded, cohesive rules from agency/stories/render; exact replay       |
| 40    | Invariants                  | Seeded generative tests; mutation probes fail on meaningful behavioral changes |
| 41    | Performance                 | Active Genesis baseline, history indexing where justified, long-run metrics    |
| 42    | Legacy boundary             | Explicit classic versus active test/metric ownership; no behavior changes      |

## Phase 35 starting baseline

Measured on the active production module set (including unexecuted entry and
renderer modules), FAST: 375 tests, 48 files. Lines/statements 83.19%, branches
90.27%, functions 88.64%. Genesis domain lines 98.68%, branches 95.29%.
Rendering lines 41.22%; coverage alone does not demonstrate visual correctness.
Set initial whole-scope floors at 83/83/90/88 and domain floors at 85/80; ratchet
up as tests improve. Do not lower them to accommodate new features.

## Required repository setup

In SonarQube Cloud import Arcadia into the correct organization and disable
automatic analysis (CI provides LCOV). In GitHub configure:

- secret `SONAR_TOKEN` (analysis permission; never commit or share it);
- variables `SONAR_PROJECT_KEY`, `SONAR_ORGANIZATION`.

Select the appropriate quality gate on Sonar with a new-code coverage target
and no new serious reliability/security issues. Require the **Fast gate (lint,
format, typecheck, fast tests)** and **Sonar Quality Gate** status checks on
main in a ruleset, with PRs required, no bypass, and up-to-date branches.
Once the browser job exists require it too. Settings administration must be
verified separately; workflow configuration is not branch protection.

The Sonar job fails closed if setup is missing. It waits for the actual gate,
not simply scanner upload. Scheduled classic regression remains separate;
all new production-critical invariants must run on every PR.

## Completion criteria and residual debt

The final FAST baseline covers 419 tests, including seeded invariants and
180-day replay/checkpoint checks. Active-scope coverage floors are 91% lines and
statements, 90% branches, and 92% functions. Three targeted mutation probes must
fail by assertion; they are not a comprehensive mutation score. The browser
gate checks desktop and mobile behavior and reviewed canvas snapshots.

The active import boundary and recorded complexity baseline cover 31 TypeScript
modules. The architectural ratchet prevents additional measured violations;
existing functions such as `drawBeing` (74 cyclomatic complexity),
`loadWorld` (66), and `completeIntention` (60) remain refactoring candidates.
A baseline change is an explicit review decision, not a way to silence CI.
Classic sources are retained and their FAST and SLOW regressions remain
available. Require the browser and behavioral mutation jobs alongside the
fast and Sonar jobs in repository rules once all four checks are provisioned.
