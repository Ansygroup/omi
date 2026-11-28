# Goal: local release gate

status: closed — 2026-11-28, evidence observed

## Objective
Add a deterministic gate command that checks offline invariants before delivery:
runtime, skills, routes, connectors, forbidden source patterns, docs, evals,
goal status lines and an optional audit chain.

## Observed evidence at close
- `npm test` -> 483 tests, 483 pass, 0 fail.
- `npm run verify` -> gate PASS, evals 4/4, VERIFY_OK.
- `omi gate --json` -> passed=true, 9 checks, 0 FAIL.
- No provider call, no network, no publish.

## Evidence to close
- `omi gate` prints PASS/FAIL per check and exits 0 only when all mandatory checks pass.
- Report includes a gate summary; verify.sh calls the gate.
- npm test >= 475, 0 fail; cold-start passes; no network/key patterns in src.
