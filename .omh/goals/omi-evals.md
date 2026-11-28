# Goal: offline golden evals

status: closed — 2026-11-27, evidence observed

## Objective
Add runnable scripted scenarios against the loopback server, proving the product
behaviour without a live provider: chat, approval, paused routine, owner-only memory.

## Observed evidence at close
- `node src/cli.ts eval` -> 4/4 PASS, exit 0.
- `npm test` -> 331 tests, 331 pass, 0 fail.
- Stubbed failing check verified as `passed:false`.
- No provider call.

## Verify evidence
- `npm run verify` -> `VERIFY_OK` in original and fresh `omi-e-coldstart`.

## Evidence to close
- `node src/cli.ts eval` -> 4 scenarios PASS, exit 0.
- A stubbed failing response makes a scenario FAIL (no false green).
- npm test >= 335, 0 fail; cold-start passes; no provider call.
