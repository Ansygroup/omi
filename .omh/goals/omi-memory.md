# Goal: sourced durable memory

status: closed — 2026-11-27, evidence observed

## Objective
Add a local memory store whose notes carry source and timestamp, can be corrected,
forgotten, and added only from an owner-tagged channel. No web text becomes memory.

## Observed evidence at close
- `npm test` -> 247 tests, 247 pass, 0 fail.
- Fresh copy `omi-m-coldstart` -> 247/247, no forbidden patterns, UI memory region present.
- Owner-only add/correct/forget; non-owner -> HTTP 403.
- Source and at preserved; `correctedAt` stamped; forget removes.
- No live provider call.

## Evidence to close
- add -> note has id/source/at; list/get work.
- correct -> new text + correctedAt, source preserved.
- forget -> note removed; unknown id refused.
- server /memory add/list and /memory/item correct/forget.
- npm test >= 240, 0 fail; cold-start passes; no secrets in src.
