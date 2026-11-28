# Goal: opt-in claude/codex connectors

status: closed — 2026-11-27, evidence observed

## Objective
Wire the installed local CLIs behind OMI's safe runner without executing a live
provider call: claude uses `-p`, codex uses `exec`; absolute binary paths, config
dirs, safe env only, explicit opt-in required for live.

## Evidence to close
- `node src/cli.ts engine check claude` -> binary=true config=true baseArgs=-p live=false.
- `node src/cli.ts engine check codex` -> binary=true config=true baseArgs=exec live=false.
- `node src/cli.ts engine dry-run claude "say OK"` -> command + safe env keys, live=false.
- `node src/cli.ts engine live ...` -> refused (exit 2), no provider call.
- `npm test` >= 190 tests, 0 fail; cold-start passes; no secrets in src.

## Observed evidence at close
- Both checks: claude `binary=true config=true baseArgs=-p live=false`; codex `... baseArgs=exec live=false`.
- `engine live claude` -> refusal, exit 2, no provider call.
- `npm test` -> 192 tests, 192 pass, 0 fail.
- Fresh copy `omi-c-coldstart` -> same checks + 192/192 + no forbidden patterns.
- No live model call was executed.

## Stop condition
A live call needs explicit user opt-in because it uses the user's login/network and may cost money.
