# Goal: append-only audit trail

status: closed — 2026-11-28, evidence observed

## Objective
Add a hash-chained audit trail with redacted summaries, local JSON persistence,
chain verification, /audit endpoints and `omi audit tail`.

## Observed evidence at close
- `npm test` -> 466 tests, 466 pass, 0 fail.
- Chain verification, redaction, save/load, CLI tail and server endpoints verified.
- No provider call, no network, no publish.

## Evidence to close
- append creates seq/at/prev/hash; verify passes on clean chain and fails on tampering.
- save/load round-trip; traversal refused.
- server records request_completed and exposes /audit + /audit/save.
- npm test >= 465, 0 fail; cold-start passes; no network/key patterns in src.
