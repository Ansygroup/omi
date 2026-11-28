# Goal: OMI v3 — selective Nod port

status: closed — 2026-11-27, evidence observed after cold-start

Source assessed: https://github.com/n8n-io/nod (Apache-2.0, 4,235 stars, research preview).
README facts used: policy in server, untrusted-by-default inputs, vault keeps secrets,
usage/cost visibility, memory learns only from owner messages, Docker/Postgres/Pi stack.

## Verdict
Full merge is NOT useful here: Nod needs Docker, Postgres, Pi, a browser container
and real model/app credentials. OMI is a credential-free, offline harness.
Selective port IS useful: two small, testable rules fit OMI's existing boundaries.

## Objective (measurable)
Add two modules to OMI and prove them offline:
1. `src/trust/untrusted.ts` — mark every engine result as untrusted data; the model
   never receives it as instructions. A prompt-injection string is quoted, not executed.
2. `src/usage/meter.ts` — per-run usage counter with a hard cap; a run above the cap
   is denied before the engine is called, and the denial is recorded in the ledger.

## Evidence to close
- `npm test` >= 150 tests, 0 fail (baseline 136).
- `node src/cli.ts demo "deploy a web app"` still exits 0 with `goal: closed`.
- Cold-start copy passes both commands.
- `grep -R -E 'fetch\(|https\.request|api[_-]?key' src/` -> NONE.
- docs/ARCHITECTURE.md + docs/REVIEW.md updated.

## Scope
in: src/trust/, src/usage/, test/, docs/, .omh/goals/ only.
out: cloning Nod, Docker/Postgres, real model keys, Telegram/WhatsApp, commit/push.

## Stop condition
Any need for credentials, network identity or publish authorization stops the work and asks the user.

## Observed evidence at close
- `npm test` -> 153 tests, 153 pass, 0 fail.
- `node src/cli.ts demo "deploy a web app"` -> `goal: closed`, exit 0.
- Fresh copy `omi-v3-coldstart` -> same demo + 153/153 + no forbidden patterns.
- `grep -R -E 'fetch\(|https\.request|api[_-]?key' src/` -> NONE.
- docs/ARCHITECTURE.md, docs/REVIEW.md and THIRD_PARTY_NOTICES.md updated.

## KANO view
- Must-be: untrusted data marking, hard usage cap, no secrets, green tests.
- One-dimensional: test count, deterministic denial.
- Attractive: replayable ledger of denials, multi-bot simulation.
- Indifferent: copying Nod's UI or full app stack.
- Reverse: treating web/app text as instructions, unlimited spend.
