# Goal: approval cards for OMI

status: closed — 2026-11-27, evidence observed

## Objective
Turn a denied action into a pending approval card, and let a human approve/deny
locally with a time-bound grant, without any external identity or network.

## Evidence to close
- POST /chat with tier stranger -> status denied, approval.needed true, cardId.
- GET /cards lists the pending card.
- POST /approve with approval -> status closed, 5 rows; with denial -> card denied, no run.
- Expired and decided cards are refused.
- npm test >= 200, 0 fail; cold-start passes; docs updated.

## Observed evidence at close
- `npm test` -> 206 tests, 206 pass, 0 fail.
- Fresh copy `omi-a-coldstart` -> 206/206, no forbidden patterns, UI button present.
- No live provider call, no real payment, no external channel.

## Stop condition
No live provider call, no real payment, no external channel.
