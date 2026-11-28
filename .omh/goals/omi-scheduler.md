# Goal: paused-by-default local scheduler

status: closed — 2026-11-27, evidence observed

## Objective
Add routines that are created paused, enabled explicitly, and run only when due.
Each run uses the same evidence cycle as chat, with an injectable clock and no
external provider call.

## Observed evidence at close
- `npm test` -> 226 tests, 226 pass, 0 fail.
- Fresh copy `omi-s-coldstart` -> 226/226, no forbidden patterns, UI routines marker present.
- Paused create, explicit enable, due-only run, 5 evidence rows, markRun -> nextAt advanced.
- No live provider call.

## Evidence to close
- Routine creation returns `enabled:false`.
- `enable` plus a due clock yields a run with 5 phase rows.
- Disabled or not-due routines are refused.
- npm test >= 220, 0 fail; cold-start passes; no secrets in src.
