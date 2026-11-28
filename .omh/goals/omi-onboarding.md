# Goal: first-run onboarding

status: closed — 2026-11-27, evidence observed

## Objective
Add a local, owner-only first-run wizard that records the owner's name and an
optional preference as sourced memory notes and creates a default owner bot.

## Observed evidence at close
- `npm test` -> 363 tests, 363 pass, 0 fail.
- Owner completion creates bot + sourced notes; non-owner refused.
- No provider call.

## Evidence to close
- GET /onboard shows three steps, all initially incomplete.
- POST /onboard with tier=owner marks all steps done and writes two notes.
- Non-owner POST refused (403).
- npm test >= 360, 0 fail; cold-start passes; no provider call.
