# Goal: local channels

status: closed — 2026-11-27, evidence observed

## Objective
Add in-process channels that accept owner-sent messages and store them as untrusted
inbox entries, with bounded text and no external transport.

## Observed evidence at close
- `npm test` -> 382 tests, 382 pass, 0 fail.
- Owner-only channel create/post, untrusted inbox entries, bounded text and inbox cap verified.
- No external transport or provider call.

## Evidence to close
- channel create/list; message post; inbox returns entries with trusted:false.
- non-owner refused; unknown channel refused; text bounded.
- /channels, /channel/message, /channel/inbox endpoints + UI region.
- npm test >= 375, 0 fail; cold-start passes; no provider call.
