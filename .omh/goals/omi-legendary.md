# Goal: OMI Legendary Edition — offline product core

status: closed — 2026-11-27, evidence observed

## Objective
Turn the verified OMI scaffold into a locally runnable product core: a loopback
HTTP server, a minimal chat UI with approval cards, and an injectable real-engine
adapter — all without external credentials, Docker or Postgres.

## Evidence to close
1. `node src/cli.ts serve --port 0` starts a loopback server and prints a URL.
2. `GET /health` -> JSON `{ok:true, skills:22}`; `POST /chat` -> reply + ledger.
3. `GET /ui` serves a chat page containing a send button and approval placeholder.
4. `npm test` >= 165 tests, 0 fail.
5. Cold-start copy passes the same tests.
6. `grep -R -E 'fetch\(|https\.request|api[_-]?key' src/` -> NONE.

## Scope
in: src/server/, public/, src/engine/real.ts, test/, docs/, .omh/goals/.
out: real API keys, Telegram/WhatsApp, Stripe, Docker/Postgres, commit/push.

## Stop condition
Any need for credentials, network identity or publish authorization stops the work and asks the user.

## Observed evidence at close
- `npm test` -> 169 tests, 169 pass, 0 fail.
- `node src/cli.ts serve --port 18765` -> `listening on http://127.0.0.1:18765`.
- `GET /health` -> `{"ok":true,"skills":22,"node":"v26.4.0"}`.
- `POST /chat` -> `status: closed`, `skill: web-apps`, 5 phase rows, `data.trusted:false`.
- `GET /ui` -> contains `id="send"`.
- `grep -R -E 'fetch\(|https\.request|api[_-]?key' src/` -> NONE (only local `fetch` in public/ UI).
- Docs and README updated; fresh copy `omi-legendary-coldstart` passed 169/169, demo `goal: closed`, no forbidden patterns, UI marker present.

## Why not full merge
Upstream repos are ready for their own stacks; their histories and runtimes do not
share ancestry. OMI composes their rules behind interfaces instead of copying code.
