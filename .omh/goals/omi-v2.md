# Goal: OMI v2 — local runnable harness

status: closed — 2026-11-27, all five evidence criteria observed

## Objective (measurable)
Convert OMI from a tested module scaffold into a locally runnable agent harness:
an injectable fake engine plus a CLI demo that completes one full cycle
(skill index → trust check → evidence ledger → goal close) with no network and no credentials.

## Evidence required to close
1. `node src/cli.ts demo` prints a 5-phase ledger and ends with `goal: closed` (exit 0).
2. `npm test` reports >= 100 tests, 0 fail (baseline observed: 57 pass).
3. A fresh copy of the project passes both commands (cold-start).
4. `grep -R "fetch(\|https.request\|api[_-]?key" src/` finds no real credential use.
5. docs/ARCHITECTURE.md and docs/REVIEW.md updated with the new flow.

## Scope
in: src/, test/, docs/, .omh/goals/ only.
out: commit, push, npm publish, Electron UI, Inkbox/Stripe accounts, any real secret.

## Stop condition
Any need for credentials, network identity or publish authorization stops the work and asks the user.

## KANO view of candidate work
- Must-be: fake engine, demo cycle, evidence gate, green tests, no secrets.
- One-dimensional: test count, cold-start, cycle determinism.
- Attractive: replayable ledger, multi-bot simulation, voice placeholder.
- Indifferent: extra skill files beyond 22, cosmetic renaming.
- Reverse: full access by default, plaintext keys, secrets typed in a page.

## Phases
P0 goal recorded + todo list declared.
P1 injectable fake engine + harness adapter.
P2 CLI demo wiring the full cycle.
P3 tests to 100 + cold-start + docs.
P4 review before claiming close.

## Observed evidence at close
- `node src/cli.ts demo "deploy a web app"` -> dispatch/result/review/ci/merge + `goal: closed`, exit 0.
- `npm test` -> 136 tests, 136 pass, 0 fail.
- Fresh copy `omi-v2-coldstart` -> same demo output + 136/136 + no forbidden patterns.
- `grep -R -E 'fetch\(|https\.request|api[_-]?key' src/` -> NONE.
- docs/ARCHITECTURE.md and docs/REVIEW.md updated with the v2 flow.

Note: no get_goal/create_goal tool is exposed in this session; tracking uses this
goal file and todo_list. No commit, push or deploy is claimed.
