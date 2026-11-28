# Goal: local observability

status: closed — 2026-11-27, evidence observed

## Objective
Make offline OMI diagnosable without leaking data: structured events with correlation
IDs, bounded labels, RED metrics, latency percentiles, and /events + /metrics endpoints.

## On-call questions
1. How many requests and which routes were used?
2. What failed and with which request ID?
3. Is latency rising? (p50/p95/p99, not averages)

## Observed evidence at close
- `npm test` -> 304 tests, 304 pass, 0 fail.
- `npm run verify` -> `VERIFY_OK` in working copy and fresh `omi-o-coldstart`.
- `x-request-id` generated/reused; `/events` and `/metrics` verified in tests.
- Forbidden network/key patterns in `src/` -> NONE.

## Evidence to close
- x-request-id returned on every response; accepted when valid.
- /events lists JSON events with stable names; no secret-like values.
- /metrics exposes rate, errors and p50/p95/p99 per route class.
- npm test >= 300, 0 fail; cold-start passes; no network/key patterns in src.
