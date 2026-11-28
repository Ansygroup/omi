# Architecture

```
agent chat (OpenMausBot UI) -> harness -> policy guard -> tool
                                     -> memory scopes
                                     -> skill index -> one body on demand
                                     -> evidence ledger -> claim
network envelopes <-> Inkbox iMessage/SMS/email/WhatsApp
payments -> single-use card -> owner approval -> charge
```

Every module is dependency-injected: transports, wallets, judges and notifiers are
interfaces, so tests run without real identities or credentials.

## v2 local harness

```
omi demo [prompt]
  -> indexAll(skills) -> select(intent)              # index first, one body on demand
  -> runCycle({engine: FakeEngine, grants})          # trust check via guardTool
  -> ledger rows: dispatch, result, review, ci, merge
  -> gate('release', rows) -> closeGoal -> "goal: closed"
```

`FakeEngine` accepts an injected clock, rejects an empty prompt and never calls
the network. A denied tier stops before the engine is invoked, so no ledger is
written. The demo is the offline replacement for real Inkbox/Stripe identities.

## v3 selective Nod port

Nod (n8n-io/nod, Apache-2.0) is useful as a design reference, not as a git merge:
it needs Docker, PostgreSQL, Pi and real credentials. Two of its rules were ported:

```
engine result -> markUntrusted(value, source) -> <untrusted source="...">data</untrusted>
usage meter  -> peek(units) -> deny BEFORE engine when cap exceeded -> record on success
```

`safePrompt(intent, data[])` keeps user intent separate from quoted tool/web data.
`isInstructionAttempt()` is a detector, never an executor: suspicious data is
quoted and reported, not obeyed. `UsageMeter` denies over-cap runs before the engine
is called, and `runCycle` records the denial reason in its result.

## Legendary Edition offline product core

```
CLI serve -> loopback http server
  GET  /health -> {ok, skills, node}
  GET  /skills -> index only
  GET  /ui     -> public/index.html (chat + approval card placeholder)
  POST /chat   -> runCycle(FakeEngine) -> {reply, untrusted data marker, 5 rows, approval}
```

`public/index.html` uses local `fetch('/chat')` only; there is no external network call.
`src/engine/real.ts` provides `RealEngine(runner, command, args)` with an injected runner:
a real CLI can be swapped in without putting keys in OMI. `pickEngine()` defaults to
`FakeEngine`. This is the offline product core, not a hosted product.

## R1 safe local runner

```
omi probe "text"
  -> nodeRunner(cwd, allowScripts)
  -> runLocal({command: process.execPath, args:[script, text],
                allow:[process.execPath], timeoutMs, maxBytes,
                env:{PATH}})
  -> RealEngine.reply = stdout.trim()
```

The runner has no shell, rejects any command not in the allowlist, rejects scripts
outside the project, kills long runs, caps output and strips all environment
variables except `PATH`. This is the first real process boundary; no API key is
read, stored or forwarded.

## C opt-in CLI connectors

| Engine | Binary | Mode | Env |
|---|---|---|---|
| claude | `%USERPROFILE%/AppData/Roaming/npm/claude.cmd` | `-p` (print) | PATH/HOME/USERPROFILE/APPDATA/LOCALAPPDATA/SYSTEMROOT/TEMP/TMP/COMSPEC |
| codex | `%USERPROFILE%/AppData/Local/Programs/OpenAI/Codex/bin/codex.exe` | `exec` | same |

`src/engine/connectors.ts` discovers both binaries and their config dirs, but
`live` is always false until explicit user opt-in. `omi engine check|dry-run`
shows the exact command and safe env keys without contacting a provider.
Provider API keys are never read or forwarded by OMI; the CLI uses its own saved login.

## Approval broker

```
denied /chat -> ApprovalBroker.open(card) -> GET /cards
approve -> broker.decide('approved') -> broker.grant(card) -> runCycle with time-bound grant
deny    -> broker.decide('denied') -> no engine call
```

Cards are in-memory, have a stable id from a hash, expire after a TTL, and cannot be
decided twice. The grant is scoped to actor + verb + scope + issuedAt, so approval
does not become a permanent escalation. The UI renders وافق / ارفض buttons.

## Scheduler

```
POST /routines        -> created paused (enabled:false)
POST /routine enable  -> nextAt = now + intervalMs (first run is NOT immediate)
POST /routine run     -> only when enabled AND due -> runCycle -> 5 rows -> markRun
```

`src/scheduler/routine.ts` uses an injectable clock. `markRun` advances `nextAt` by
the interval and increments `runs`. Disabled routines are never due. The UI shows a
routines region; no routine executes in the background in this offline edition.

## Sourced memory

```
GET  /memory       -> list notes
POST /memory       -> owner only -> {text, source, scope} -> note with id/at
POST /memory/item  -> owner only -> correct(id,text) | forget(id)
```

`src/memory/store.ts` normalizes text, caps length, keeps `source` and `at`, stamps
`correctedAt` on edits, and renders context as `text [source]`. Web text never
becomes a note: the server requires an owner tag for add/correct/forget. Scope is
limited to `user` and `environment`; task procedures belong in skills, not memory.

## Team packages

```
POST /team/export {name,bots,channels,skills,routines} -> omi-team/v1 markdown
POST /team/import {markdown}                          -> validate -> scheduler.create() paused
```

`src/teams/package.ts` exports only four lists plus `name` and `format`, with JSON
escaping in the frontmatter. Import rejects secret-like content in the frontmatter,
over-cap lists, wrong format and bad routines. Bots/channels/skills are returned as
counts; only routines are installed, and always `enabled:false`. No chats, keys,
permissions, memory notes or computer access travel with a package.

## Input boundaries

`src/security/limits.ts` is the single guard for:
- HTTP body size (64 KiB) -> HTTP 413 before JSON parsing;
- message 2000, actor 80, routine name 80, routine prompt 2000, memory text 280;
- `inside(root, file)` shared by the UI path, CLI `verify`/`ledger` and import paths.

`bounded()` normalizes whitespace, rejects non-strings and over-cap values. The CLI's
own `safePath` now delegates to `inside()`; no second path policy can drift.

## Local observability

```
every HTTP request -> requestIdFrom(header) -> x-request-id response header
  -> structured events: chat_cycle, approval_decided, routine_run, request_completed
  -> /events (JSON list, redacted fields)
  -> /metrics (requests, errors, p50/p95/p99 by bounded route class)
```

`src/observability/telemetry.ts` keeps labels bounded (`/team/*`, `/memory*`, `/chat`),
never logs request bodies, and redacts secret-like field names/values. Latency uses
percentiles, not averages. Nothing is sent outside the process.

## Local persistence

```
GET  /state          -> counts of memory/routines/cards
POST /state/save     -> validate path (.json, inside project) -> write .tmp -> rename
POST /state/load     -> read -> validate version/shape -> import three stores
```

`src/state/persist.ts` writes atomically and rejects traversal or a non-JSON target.
Snapshots contain only memory notes, routines and approval cards — no keys, chats or
telemetry events. `import()` on each store validates item shape before replacing state.

## HTTP resource limits

`src/server/limits.ts` bounds the loopback server at 15 s request timeout, 10 s
header timeout, 5 s keep-alive, 100 requests per socket and a 16 KiB header size.
`startServer` applies them at creation; `omi doctor` prints the same values.

## Retention sweep

`src/privacy/retention.ts` sets explicit TTLs: 30 days for user memory notes, 7 days
for environment notes, 365 days for deletion receipts. Invalid timestamps fail closed
as expired. `omi privacy sweep` and `POST /privacy/sweep` (owner tier only) remove
expired records, save the remaining receipts and append a `retention-sweep` receipt.

## Privacy records

`src/privacy/records.ts` exports memory notes with erasure receipts and supports
deletion by note id or source. `POST /privacy/export` and `POST /privacy/erase` require
owner tier; CLI `omi privacy export|erase` operates on a local state snapshot. Every
erasure appends a bounded receipt with target id, time and reason, persisted locally.

## Rotated backups

`src/state/backup.ts` keeps up to three generation-stamped snapshots in a manifest
with SHA-256 and byte counts. Restore verifies the hash and the versioned snapshot
shape before atomically replacing the live state file. CLI: `omi state backup|list|restore`;
HTTP: `GET /state/backups`, `POST /state/backup`, `POST /state/restore`. Traversal and
non-json targets are refused; rejected restores never touch the current state.

## Golden evals

`omi eval` starts a loopback server with an advancing test clock, then runs nine
scripted scenarios: `chat-owner-closed`, `stranger-approval`,
`routine-paused-then-due`, `memory-owner-only`, `security-headers`, `origin-guard`,
`audit-chain`, `state-backup-restore` and `privacy-sweep`. `localRequest()` uses `node:http.request` against `127.0.0.1`, accepts
optional headers for hostile-origin checks and captures response headers for CSP
checks; no external provider is contacted. `omi eval --json` emits a parsed result,
and each scenario returns named checks so a failure names the exact broken promise.

## Local bot network

`src/network/simulation.ts` registers in-process bots with tiers and exchanges signed
envelopes: `/bots` lists/adds, `/bot/message` delivers or returns a notice. Delivery
requires tier or an exact time-bound grant; a message replayed to another recipient is
refused. The receiver sees the payload as `untrusted` data, never as instructions.
`LOCAL_DEMO_KEY` is a demo constant, not a credential.

## First-run onboarding

```
GET  /onboard -> {done:false, steps:[identity, preference, default_bot]}
POST /onboard {name, preference?, botId?, tier:'owner'}
  -> validates owner-only, creates bot with tier owner,
     writes memory notes with source 'onboarding', emits onboarding_completed
```

The preference step stays incomplete when no preference is given; the wizard never
asks for a secret, a provider key or a network identity.

## Local channels

`src/channels/inbox.ts` registers `local`, `sim-telegram` and `sim-whatsapp` channels.
Only the owner tier can create channels or post messages. Every inbox entry is marked
`trusted:false`, normalized, capped at 100 retained entries and never logged as text —
only the channel id and the trust flag are emitted as telemetry fields.

## Rate limiting

`src/security/rate-limit.ts` applies a fixed window per client + route class (default
60/min, 500 keys). HTTP responses carry `x-ratelimit-remaining`; an over-budget request
gets HTTP 429, `Retry-After`, and a `rate_limited` event. Client IDs are normalized and
bounded before becoming keys; the limiter is in-process and offline.

## API catalog

`src/api/catalog.ts` is the single source of truth for 34 loopback routes. `omi api`
prints method/path/gate/summary; `omi api --json`, `GET /openapi.json` and `GET /routes`
all derive from the same array, so documentation cannot drift from the server list.

## Acceptance report

`src/audit/report.ts` builds one deterministic report from local evidence:
inventory (skills/routes/modules/test files), toolchain status, goal ledgers, docs,
boundaries and the verification command. `omi report --json|--md` and `GET /report`
return the same object; the report never claims a live provider or a secret.

## Append-only audit trail

`src/audit/trail.ts` chains entries with SHA-256 (`seq|at|event|requestId|route|status|prev|summary`).
Every HTTP completion appends an entry; summaries with secret-like text become `[REDACTED]`.
## Origin guard

`src/server/origin.ts` runs before rate limiting. It requires a loopback `Host`
(`127.0.0.1`, `localhost`, `::1`) and, when the browser sends `Origin`, the same
loopback authority with the same port. Requests without `Origin` (curl/CLI) pass.
Rejections return 403, keep the security headers, emit a telemetry event and append
an `origin_rejected` audit entry — closing the DNS-rebinding path to the loopback API.

## HTTP hardening

`src/server/headers.ts` applies one header set to every loopback response: strict CSP
(`script-src 'self'`, no `unsafe-inline`, `object-src 'none'`, `frame-ancestors 'none'`),
nosniff, DENY framing, no-referrer, no-store, permissions policy and same-origin resource
policy. UI script and stylesheet live in `/app.js` and `/app.css` so the CSP needs no
inline exceptions. HSTS is intentionally absent because the server is HTTP loopback only.

## Delivery bundle

`src/delivery/bundle.ts` collects the report, gate text, route catalog, goal files,
docs, evidence ledger, privacy receipts (`privacy.json`) and audit entries into one
JSON bundle. Every body is listed in a manifest with SHA-256 and byte count; receipts
can be injected for deterministic builds. `omi bundle build|verify --file f.json`
writes and checks it locally, refusing traversal and non-json targets.

## Release gate

`src/release/gate.ts` turns the delivery invariants into named checks: runtime,
UI assets (external JS/CSS and no inline script/style under a strict CSP),
skill count/description length, route uniqueness, offline connectors, forbidden
source patterns, required docs, eval scenarios, goal-status lines and an optional
audit chain. `omi gate --json` and `scripts/verify.sh` use the same result; a FAIL
in any mandatory check gives exit 1. The acceptance report embeds the same summary.

`GET /audit` returns entries plus `verified`, `POST /audit/save` writes a local JSON file,
and `omi audit tail --file f.json` verifies and prints the last N entries. Tampering
with any entry breaks the chain check.

## Rust boundary

```
omi toolchain check -> reports rustc/cargo/rustup presence, live=false
omi toolchain install -> REFUSES; installation needs explicit user authorization
POST /toolchain/build {projectDir, command, tier:'owner'} -> ApprovalCard(goal rust-build)
POST /toolchain/approve {id, decision:'approved'}
  -> RustBuilder.build(cardId) -> inside(project) -> Cargo.toml
  -> cargo <build|test> --offline [--release] [--quiet]
  -> bounded stdout/stderr + injected runner
```

`src/build/rust.ts` never installs, never downloads crates (`--offline`), never runs
outside the project directory, and refuses pending/denied/non-owner/expired cards.
Generic `/approve` refuses `rust-build` cards so a build cannot be triggered by the
chat-style approval path.
