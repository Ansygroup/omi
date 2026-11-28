# Goal: privacy retention sweep

status: closed — 2026-11-28, evidence observed

## Objective
Define explicit TTL rules for memory notes and deletion receipts, and sweep expired
records through owner-gated CLI and HTTP paths with a receipt for the sweep itself.

## Observed evidence at close
- `npm test` -> 570 tests, 570 pass, 0 fail.
- TTLs, fail-closed invalid dates, sweep receipt and owner gate verified.
- No provider call, no network, no publish.

## Evidence to close
- user memory 30 days, environment memory 7 days, receipts 365 days.
- invalid timestamps fail closed as expired.
- sweep removes only expired records and appends one sweep receipt.
- npm test >= 570, 0 fail; cold-start passes; no provider call.
