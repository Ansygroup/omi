# Goal: eval coverage for backup and privacy

status: closed — 2026-11-28, evidence observed

## Objective
Add golden scenarios for state backup/restore and retention sweep, raise the gate
invariant, and cap persisted receipts to avoid unbounded local growth.

## Observed evidence at close
- `npm test` -> 579 tests, 579 pass, 0 fail.
- `omi eval` -> 9/9; `omi eval --json` -> 9 results.
- Receipts persist at most 1000 entries.
- No provider call, no network, no publish.
