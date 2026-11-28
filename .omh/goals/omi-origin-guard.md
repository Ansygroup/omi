# Goal: loopback origin and host guard

status: closed — 2026-11-28, evidence observed

## Objective
Reject cross-origin browser requests and non-loopback Host headers before rate limiting,
while keeping CLI/curl requests without an Origin header working.

## Observed evidence at close
- `npm test` -> 526 tests, 526 pass, 0 fail.
- Allowed: plain and same-origin; refused: hostile origin/host, port mismatch, null origin.
- Rejection keeps security headers and appends an audit entry.
- No provider call, no network, no publish.

## Evidence to close
- missing Origin with loopback Host is allowed.
- loopback Origin with matching port is allowed; hostile Origin or Host gets 403.
- npm test >= 520, 0 fail; cold-start passes; no provider call.
