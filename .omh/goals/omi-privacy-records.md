# Goal: privacy export and erasure

status: closed — 2026-11-28, evidence observed

## Objective
Provide offline data-subject operations: export memory notes with deletion receipts,
erase notes by id or source, and persist tamper-evident erasure receipts.

## Observed evidence at close
- `npm test` -> 558 tests, 558 pass, 0 fail.
- Export, id/source erasure, receipts, owner gating and CLI verified.
- No provider call, no network, no publish.

## Evidence to close
- export returns notes and receipts with counts.
- erase removes only selected notes and appends bounded receipts.
- server endpoints require owner tier; CLI export/erase work on a state file.
- npm test >= 555, 0 fail; cold-start passes; no provider call.
