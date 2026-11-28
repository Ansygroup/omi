# Goal: offline security sweep

status: closed — 2026-11-27, evidence observed

## Objective
Close input-boundary gaps found by review: unbounded HTTP bodies, unbounded
message/actor strings, and duplicated path checks. Add shared limits and guard,
with regression tests, without a live provider call.

## Observed evidence at close
- `npm test` -> 287 tests, 287 pass, 0 fail.
- Fresh copy `omi-x-coldstart` -> 287/287, no forbidden patterns.
- HTTP body cap 413 and field caps 400 covered by regression tests.
- Shared `inside()` used by UI and CLI; traversal refused.
- No live provider call.

## Evidence to close
- Oversized HTTP body -> 413; oversized fields -> 400.
- Path traversal on UI/team/ledger/verify -> refused.
- npm test >= 285, 0 fail; cold-start passes; no secrets in src.
