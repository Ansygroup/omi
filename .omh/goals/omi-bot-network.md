# Goal: local trusted bot network

status: closed — 2026-11-27, evidence observed

## Objective
Simulate signed messages between bots with tier checks in-process. Messages arrive as
untrusted data; replay to a different recipient is refused. No external identity.

## Observed evidence at close
- `npm test` -> 348 tests, 348 pass, 0 fail.
- Signed delivery, tier denial, replay refusal and untrusted marker verified.
- `/bots`, `/bot/message` and UI region present.
- No provider call.

## Evidence to close
- bots register with valid tiers; invalid tiers refused.
- friend-to-friend delivers; stranger-to-friend denied with notice.
- replay to another recipient refused; inbound payload marked untrusted.
- /bots and /bot/message endpoints + UI region.
- npm test >= 345, 0 fail; cold-start passes; no provider call.
