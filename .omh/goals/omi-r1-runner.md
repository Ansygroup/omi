# Goal: OMI R1 — safe local process runner

status: closed — 2026-11-27, evidence observed

## Objective
Replace the imaginary engine boundary with a real, bounded local process runner:
allowlisted command, no shell, trimmed environment, timeout, output cap, and a
CLI `probe` that proves a local CLI can be invoked without storing any secret.

## Evidence to close
- `node src/cli.ts probe "hello local"` -> `probe: echo:hello local`, exit 0.
- `npm test` >= 180 tests, 0 fail.
- Cold-start copy passes both.
- `grep -R -E 'fetch\(|https\.request|api[_-]?key' src/` -> NONE.
- docs/ARCHITECTURE.md + docs/REVIEW.md updated.

## Scope
in: src/engine/runner.ts, src/cli.ts, test/, docs/, .omh/goals/.
out: real model keys, external commands beyond allowlist, network, commit/push.

## Observed evidence at close
- `node src/cli.ts probe "hello local"` -> `probe: echo:hello local`, exit 0.
- `npm test` -> 180 tests, 180 pass, 0 fail.
- Fresh copy `omi-r1-coldstart` -> same probe + 180/180 + no forbidden patterns.
- docs/ARCHITECTURE.md + docs/REVIEW.md updated.

## Stop condition
Any request to add a real credential or unallowlisted command stops and asks the user.
