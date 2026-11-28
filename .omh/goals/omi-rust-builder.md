# Goal: safe Rust toolchain boundary

status: closed — 2026-11-28, evidence observed

## Objective
Add a Rust toolchain probe and a build path that never installs anything, forces
offline cargo, runs only inside the project, and requires an approved card.

## Observed evidence at close
- `omi toolchain check` -> installed=false, live=false; install refused with exit 2.
- `npm test` -> 432 tests, 432 pass, 0 fail.
- Build card flow, offline flag, path/Cargo.toml checks and fake-runner success verified.
- No Rust installed, no network, no provider call.

## Evidence to close
- `omi toolchain check` reports not installed on this host; `live=false`.
- `omi toolchain install` refuses without authorization.
- pending/denied/non-owner/expired cards never run cargo.
- approved owner card runs with `--offline`, bounded output and injected runner.
- `/toolchain`, `/toolchain/build`, `/toolchain/approve` endpoints + UI region.
- npm test >= 420, 0 fail; cold-start passes; no network/key patterns in src.
