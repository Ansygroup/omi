# Changelog

All notable changes to OMI are documented here. Dates are absolute (2026-11-27).

## 0.2.23 — 2026-11-28

### Added
- Privacy receipts included in the delivery bundle as `privacy.json`.

### Verified
- `npm test` -> 581 tests, 581 pass, 0 fail; bundle 8 files verified.

## 0.2.22 — 2026-11-28

### Added
- Tenth release gate check for external UI assets and strict CSP.

### Verified
- `npm test` -> 580 tests, 580 pass, 0 fail; gate 10 checks.

## 0.2.21 — 2026-11-28

### Added
- Golden scenarios for state backup/restore and privacy sweep; receipt cap of 1000.

### Verified
- `npm test` -> 579 tests, 579 pass, 0 fail; evals 9/9.

## 0.2.20 — 2026-11-28

### Added
- Explicit HTTP request, header, keep-alive and per-socket limits; shown in `omi doctor`.

### Verified
- `npm test` -> 574 tests, 574 pass, 0 fail.

## 0.2.19 — 2026-11-28

### Added
- Explicit retention TTLs and owner-gated privacy sweep with a sweep receipt.

### Verified
- `npm test` -> 570 tests, 570 pass, 0 fail.

## 0.2.18 — 2026-11-28

### Added
- Owner-gated privacy export and erasure with local deletion receipts.

### Verified
- `npm test` -> 558 tests, 558 pass, 0 fail.

## 0.2.17 — 2026-11-28

### Added
- Rotated, SHA-256 state backups with verified restore via CLI and HTTP.

### Verified
- `npm test` -> 545 tests, 545 pass, 0 fail.

## 0.2.16 — 2026-11-28

### Added
- Three golden eval scenarios for CSP, origin guard and audit chain; `omi eval --json`.

### Verified
- `npm test` -> 531 tests, 531 pass, 0 fail; evals 7/7.

## 0.2.15 — 2026-11-28

### Added
- Loopback Origin/Host guard against DNS rebinding, with audit and telemetry on rejection.

### Verified
- `npm test` -> 526 tests, 526 pass, 0 fail.

## 0.2.14 — 2026-11-28

### Added
- Strict security headers on all responses; external UI JS/CSS for CSP without inline exceptions.

### Verified
- `npm test` -> 511 tests, 511 pass, 0 fail.

## 0.2.13 — 2026-11-28

### Added
- Local delivery bundle with SHA-256 manifest and `omi bundle build|verify`.

### Verified
- `npm test` -> 500 tests, 500 pass, 0 fail.

## 0.2.12 — 2026-11-28

### Added
- Local release gate with nine named checks; embedded in report and verify script.

### Verified
- `npm test` -> 483 tests, 483 pass, 0 fail; `npm run verify` -> gate PASS.

## 0.2.11 — 2026-11-28

### Added
- Hash-chained append-only audit trail with redaction, verification and local save/load.

### Verified
- `npm test` -> 466 tests, 466 pass, 0 fail.

## 0.2.10 — 2026-11-28

### Added
- Deterministic acceptance report via `omi report` and `GET /report`.

### Verified
- `npm test` -> 449 tests, 449 pass, 0 fail.

## 0.2.9 — 2026-11-28

### Added
- Safe Rust boundary: toolchain probe, refused install, approval-gated offline cargo builds.

### Verified
- `npm test` -> 432 tests, 432 pass, 0 fail; no Rust installed.

## 0.2.8 — 2026-11-28

### Added
- Generated API catalog: 30 routes, `omi api`, `/routes` and `/openapi.json`.

### Verified
- `npm test` -> 408 tests, 408 pass, 0 fail.

## 0.2.7 — 2026-11-28

### Added
- In-process fixed-window rate limiting with 429, Retry-After and telemetry.

### Verified
- `npm test` -> 395 tests, 395 pass, 0 fail.

## 0.2.6 — 2026-11-27

### Added
- Local channels with owner-only creation/posting and an untrusted inbox.

### Verified
- `npm test` -> 382 tests, 382 pass, 0 fail.

## 0.2.5 — 2026-11-27

### Added
- Owner-only first-run onboarding with sourced memory notes and a default owner bot.

### Verified
- `npm test` -> 363 tests, 363 pass, 0 fail.

## 0.2.4 — 2026-11-27

### Added
- Local bot-network simulation with signed messages, tier checks and untrusted inbound data.

### Verified
- `npm test` -> 348 tests, 348 pass, 0 fail.

## 0.2.3 — 2026-11-27

### Added
- Offline golden evals via `omi eval`: four scripted scenarios against the loopback server.

### Verified
- `node src/cli.ts eval` -> 4/4 PASS; `npm test` -> 331 tests, 331 pass.

## 0.2.2 — 2026-11-27

### Added
- Local JSON state save/load with atomic writes, schema validation and project-scoped paths.

### Verified
- `npm test` -> 324 tests, 324 pass, 0 fail.

## 0.2.1 — 2026-11-27

### Added
- Local observability: structured events, request correlation IDs, RED metrics and p50/p95/p99 via `/events` and `/metrics`.

### Verified
- `npm test` -> 304 tests, 304 pass, 0 fail; cold-start `VERIFY_OK`.

## 0.2.0 — 2026-11-27

### Added
- Offline product core: loopback HTTP server with `/health`, `/skills`, `/ui`, `/chat`.
- Approval broker: pending cards, time-bound grants, `/cards` and `/approve`.
- Scheduler: paused-by-default routines, `/routines` and `/routine` with due-only runs.
- Sourced memory: `/memory` and `/memory/item` with owner-only correct/forget.
- Portable team packages: `omi-team/v1` Markdown export/import with paused routines.
- Safe local runner and opt-in `claude`/`codex` connectors; no live provider call performed.
- Shared input limits: 64 KiB body cap, bounded fields, single `inside()` path guard.

### Verified
- `npm test` -> 287 tests, 287 pass, 0 fail.
- Fresh copy cold-start -> same tests and no forbidden network/key patterns in `src/`.
- `node src/cli.ts demo` -> `goal: closed`; `probe` -> local process echo.

### Constraints
No real credentials, no provider call, no payment, no external channel, no commit/push.

## 0.1.0 — 2026-11-27

Initial offline scaffold: 14 modules, 22 skills, evidence ledger, trust tiers,
single-use payment model, scoped memory, CLI doctor/skills/verify/ledger.
