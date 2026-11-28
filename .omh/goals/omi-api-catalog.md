# Goal: API catalog

status: closed — 2026-11-28, evidence observed

## Objective
Expose a single source of truth for all loopback HTTP routes, with an OpenAPI-lite
spec and CLI listing, so the product can be consumed without guessing endpoints.

## Observed evidence at close
- `npm test` -> 408 tests, 408 pass, 0 fail.
- `omi api` -> 30 routes; `/routes` and `/openapi.json` verified.
- No provider call.

## Evidence to close
- catalog lists every implemented route group with method and gate.
- /routes and /openapi.json return consistent JSON.
- `omi api` lists routes; npm test >= 405, 0 fail; cold-start passes.
