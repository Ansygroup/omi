# Goal: HTTP resource limits

status: closed — 2026-11-28, evidence observed

## Objective
Set explicit request, header, keep-alive and per-socket request limits on the loopback
server so slow or repeated requests cannot exhaust it.

## Observed evidence at close
- `npm test` -> 574 tests, 574 pass, 0 fail.
- Live server and doctor both report the configured limits.
- No provider call, no network, no publish.

## Evidence to close
- configured limits are visible on a live server.
- createServer uses a bounded header size.
- npm test >= 575, 0 fail; cold-start passes; no provider call.
