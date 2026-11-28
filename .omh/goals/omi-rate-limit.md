# Goal: local rate limiting

status: closed — 2026-11-28, evidence observed

## Objective
Protect the loopback server from accidental floods with a bounded fixed-window
limiter keyed by client and route class; emit 429 and telemetry, no secrets.

## Observed evidence at close
- `npm test` -> 395 tests, 395 pass, 0 fail.
- HTTP 429, Retry-After, remaining header and `rate_limited` event verified.
- No provider call.

## Evidence to close
- allow up to max then deny; window resets with injected clock.
- separate clients/routes have independent budgets.
- HTTP 429 with Retry-After and `rate_limited` event.
- npm test >= 395, 0 fail; cold-start passes; no provider call.
