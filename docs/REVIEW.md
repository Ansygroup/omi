# Self-review: OMI merge

Seven defects found and fixed after the first green run. Each has a regression test.

| # | Finding | Fix |
|---|---|---|
| 1 | `expired('today')` compared a date string to the word "today", so it never expired | anchored to `issuedAt`, expires at UTC midnight |
| 2 | `expired('this week')` used `now + 7 days`, so it never expired | anchored to the week containing `issuedAt`, ends Sunday 24:00 UTC |
| 3 | `childDone` accepted a dispatch row from the child | requires a `result` row with a handle from that child |
| 4 | `guardTool.via` labelled an expired grant as the reason | checks `!expired(g.until)` before labelling |
| 5 | `replyTo` was excluded from the envelope signature | included in the HMAC payload |
| 6 | `pay` accepted zero and negative amounts | rejects non-finite and `<= 0` before issuing a card |
| 7 | unused `basename` import in the skill registry | removed |

Also corrected a test that passed a function to `assert.doesNotMatch` (use `doesNotThrow`).

## Verification observed
- Working copy: `npm test` -> 34 tests, 34 pass, 0 fail.
- Fresh copy (`omi-coldstart`, no build step): `npm test` -> 34 tests, 34 pass, 0 fail.
- Skill descriptions: 22 files, none longer than 60 chars.

8. The first CLI version defined `run()` but had no entrypoint, so `node src/cli.ts` exited 0 silently; added a `pathToFileURL` main guard. Found by live invocation, covered by rerunning the CLI after patching.

Second hardening pass (driven by the verified-code-delivery guard list), each with a regression test:

| # | Finding | Fix |
|---|---|---|
| 9 | A wallet could issue a card with a different amount than requested | rejects `card.amount !== amount` before charging |
| 10 | Unknown claim names passed the evidence gate with any result | fail closed: unknown claim is DENIED |
| 11 | Vault guard missed `secret`, `token`, `bearer`, `pwd` | expanded the deny pattern |
| 12 | Stop words like "use when the" selected an arbitrary skill | strips stop words before scoring |
| 13 | A signed envelope could be replayed to a different recipient | optional `expectedTo` check in `route` |

Third pass: added `src/verification/store.ts` (validated ledger persistence) and the
`omi ledger add/show` commands so evidence survives across processes. `verify` now uses
the validated loader instead of raw `JSON.parse`. Three tests added

Verification after this pass: `npm test` -> 46 tests, 46 pass, 0 fail.

## External review disposition

An independent read-only reviewer reported 20 findings against an earlier snapshot
(34 tests). Disposition after verifying each against current code:

| Applied (13) | Fix |
|---|---|
| UTC `setUTCHours(24)` / Sunday edge / invalid `issuedAt` | explicit next-day arithmetic, `|| 7`, invalid `issuedAt` invalidates the grant |
| guard duplicated the grant predicate with a different clock | shared `grantAllows(action, grants, now)` |
| hard-coded message tier | `route(..., expectedTo?, minTier = 'friend')` |
| orphan card on failed charge | `wallet.revoke?.(card.id)` called on failure |
| registry path checks | `resolve` + prefix check + Windows drive rejection |
| mid-line context cut | trims to the last newline boundary |
| mutable tool catalog / reload per call | private map + `registerTool/listTools`, memoized loader |
| missing `auth` in vault deny pattern | added |
| unhandled step/judge errors | returns `status: 'error'` with turn count |
| CLI read outside project | `safePath` prefix check in `verify` and `ledger` |

| Already fixed before the review | Unknown claims failed open at the evidence gate; secret/token/bearer patterns were already expanded. |
|---|---|
| Rejected, with rationale | `chargeOnce` mutation is the single-use guarantee, not a leak; the daily cap is inclusive by definition; task-scope exclusion from context is intentional (procedures live in skills); the `goal` phase name is the documented close marker; `childDone` deliberately requires an exact `result` phase with a handle; the grant parser's multi-word edge case is low risk and documented. |

Eleven regression tests were added for external findings. Verification: `npm test` -> 57 tests, 57 pass, 0 fail.

## v2 review (fake engine + demo)

| Check | Result |
|---|---|
| `node src/cli.ts demo "deploy a web app"` | five phases + `goal: closed`, exit 0 |
| `npm test` | 136 tests, 136 pass, 0 fail |
| `grep -R -E 'fetch\(|https\.request|api[_-]?key' src/` | no matches |
| Denied tier before engine call | covered by `test/engine-fake.test.ts` |
| Deterministic output via injected clock | covered by the same file |
| Node 26 strip-only TS rejects constructor parameter properties | first `demo` run failed, rewrote `FakeEngine` with an explicit clock field, reran to exit 0 |

## v3 review (selective Nod port)

| Check | Result |
|---|---|
| `npm test` | 153 tests, 153 pass, 0 fail |
| `node src/cli.ts demo "deploy a web app"` | `goal: closed`, exit 0 |
| `grep -R -E 'fetch\(|https\.request|api[_-]?key' src/` | NONE |
| Denial before engine when cap exhausted | covered in `test/nod-port.test.ts` (`e.calls === 0`) |
| Untrusted data quoting + injection detector | covered in the same file |
| TS strip-only constraint | `UsageMeter` uses an explicit clock/cap field, not a parameter property |

Full merge rejected: different runtime needs (Docker/Postgres/Pi/real keys) would
break OMI's offline, credential-free guarantee. No code was copied from Nod;
only two documented rules were reimplemented and tested.

## Legendary Edition review

| Check | Result |
|---|---|
| `npm test` | 169 tests, 169 pass, 0 fail |
| Live `serve --port 18765` | printed `listening on http://127.0.0.1:18765` |
| `GET /health` | `{"ok":true,"skills":22,"node":"v26.4.0"}` |
| `POST /chat` | `status: closed`, `skill: web-apps`, 5 phase rows, `data.trusted:false` |
| `GET /ui` | contains `id="send"` |
| TS strip-only | no parameter properties in new modules; explicit fields used |
| `fetch(` in `src/` | none (UI `fetch` lives in `public/`, local loopback only) |

Two test corrections were needed: `/chat` returns five phase rows without the goal
row, and `help` now lists `serve` first. Both were fixed and re-run to zero failures.

## R1 review (safe local runner)

| Check | Result |
|---|---|
| `node src/cli.ts probe "hello local"` | `probe: echo:hello local`, exit 0 |
| `npm test` | 180 tests, 180 pass, 0 fail |
| `SECRET` env var | stripped: child sees `secret=none` |
| timeout fixture | killed with reason `timeout` |
| big-output fixture | reason `output too large` |
| unallowlisted command | reason `command not allowed` |
| script outside allowlist | rejected before spawn |
| `fetch(`/`https.request`/`api_key` in `src/` | none |

One live failure was fixed: `RealEngine` called the runner without the fixture script
in `baseArgs`, so the runner saw only the prompt and rejected it; after passing the
script as the first base argument, `probe` exited 0. ## C review (opt-in CLI connectors)

| Check | Result |
|---|---|
| `claude --version` | `2.1.206 (Claude Code)` |
| `codex --version` | `codex-cli 0.162.0` |
| `engine check claude` | `binary=true config=true baseArgs=-p live=false` |
| `engine check codex` | `binary=true config=true baseArgs=exec live=false` |
| `engine dry-run claude "say OK"` | prints `claude.cmd -p -- "say OK"` + safe env keys, `live=false` |
| `engine live claude` | refused, exit 2, no provider call |
| `npm test` | 192 tests, 192 pass, 0 fail |
| Provider keys in `safeEnv()` | none (explicit env allowlist) |

One test was corrected: `engine list` now emits one name per out-line instead of a
single joined line. No live model call was executed; that needs explicit user opt-in.

## Approval review

| Check | Result |
|---|---|
| `npm test` | 206 tests, 206 pass, 0 fail |
| denied chat -> card | pending card created with 12-hex id |
| approval rerun | `status: closed`, 5 phase rows |
| denial | card `denied`, no engine call |
| expired card | HTTP 410, no execution |
| UI | `وافق` / `ارفض` buttons present |

Three test defects were found and fixed: `require` is undefined in ESM tests (switched
to `readFileSync`), the UI button text was `وافق` not `أوافق`, and a grant built from a
frozen test clock was already expired (grant `until` now uses real `Date.now()`).
No live provider call was executed.

## Scheduler review

| Check | Result |
|---|---|
| `npm test` | 226 tests, 226 pass, 0 fail |
| Routine create | `enabled:false`, `runs:0` |
| Enable | `nextAt = now + intervalMs` (not immediately due) |
| Run while paused | HTTP 409 |
| Run when due | `status: closed`, 5 rows, `runs:1` |
| Unknown id/action | 404 / 400 |
| UI | `id="routines"` + `موقوفة افتراضيًا` |

Two test defects were fixed: `enable` previously made a routine immediately due, and
the server test used a frozen clock without advancing it; both were corrected before
the final green run. No live provider call was executed.

## Memory review

| Check | Result |
|---|---|
| `npm test` | 247 tests, 247 pass, 0 fail |
| add | normalized text, source, timestamp, 12-hex id |
| correct | source preserved, `correctedAt` stamped |
| forget | note removed, unknown id returns false |
| server add/correct/forget | owner only; non-owner -> HTTP 403 |
| unknown note/action | 404 / 400 |
| UI | `id="memory"` + `الذاكرة` |

No live provider call was executed. ## Team package review

| Check | Result |
|---|---|
| `npm test` | 270 tests, 270 pass, 0 fail |
| export | deterministic `omi-team/v1` frontmatter, quotes JSON-escaped |
| import | round-trip preserves name/bots/routines |
| secrets | rejected via frontmatter scan (body text ignored) |
| lists | capped: bots 20, channels 20, skills 50, routines 10 |
| imported routines | created `enabled:false` |
| UI | `team-md` + `team-import` present |

Three test defects were fixed: import was scanning the explanatory body for the word
"credentials", a quote-escaping regex was brittle, and the export test matched the
whole document instead of frontmatter. No live provider call was executed.

## Security sweep review

| Check | Result |
|---|---|
| `npm test` | 287 tests, 287 pass, 0 fail |
| oversized HTTP body | HTTP 413 |
| oversized message/actor/routine/memory fields | HTTP 400 |
| `inside()` traversal (`..`, Windows drive) | refused |
| shared path guard | CLI `verify` still refuses `../../` |
| UI path | HTTP 200 after guard change |
| `fetch(`/`https.request`/`api_key` in `src/` | none |

One test defect was fixed: `bounded()` only trimmed edges instead of collapsing
internal whitespace; normalized to `/\s+/g`. No live provider call was executed.

## Observability review

| Check | Result |
|---|---|
| `npm test` | 304 tests, 304 pass, 0 fail |
| `x-request-id` | generated and echoed; valid incoming id reused |
| `/events` | structured JSON events with correlation IDs |
| `/metrics` | RED counters and p50/p95/p99 per route class |
| secret redaction | `token` / `apiKeyLike` fields become `[REDACTED]` |
| chat raw message | never appears in events |
| route labels | `/team/*`, not raw `/team/export` |
| UI | `id="telemetry"` + `p95` present |

No external telemetry backend, no provider call, no commit/push.

## Persistence review

| Check | Result |
|---|---|
| `npm test` | 324 tests, 324 pass, 0 fail |
| save -> load | restores memory/routines/cards counts |
| atomic write | `.tmp` then `renameSync` |
| traversal / non-json | refused |
| malformed or missing file | HTTP 400 |
| store import validation | invalid notes/routines/cards rejected |
| UI | `state-save` + `state-load` controls |

One test defect was fixed: a previous save left the default `data/state.json`, so the
missing-file test used a unique fixture path. No live provider call was executed.

## Eval review

| Check | Result |
|---|---|
| `node src/cli.ts eval` | 4 scenarios PASS, exit 0 |
| `npm test` | 331 tests, 331 pass, 0 fail |
| Failure detection | stubbed failed check keeps its label and returns `passed:false` |
| Routine scenario | advancing clock in eval runner makes `nextAt` deterministically due |
| CLI syntax | a missing `?` in the help ternary was caught by live `eval` and fixed |

No provider call was executed. ## Bot network review

| Check | Result |
|---|---|
| `npm test` | 348 tests, 348 pass, 0 fail |
| signed delivery | envelope verifies with the local demo key |
| tier denial | stranger produces one notice, zero deliveries |
| replay | wrong recipient refused |
| inbound data | `trusted:false`, source `bot:<id>` |
| server + UI | `/bots`, `/bot/message`, `id="bots"` present |

Two test defects were fixed: Node's type stripper rejects `.bind(this)` inside an
object-literal method (switched to a `self` closure), and notices say `asked to`, not
`cannot message`. No provider call was executed.

## Onboarding review

| Check | Result |
|---|---|
| `npm test` | 363 tests, 363 pass, 0 fail |
| initial state | three steps, none done |
| completion | steps done, owner/botId recorded, `completedAt` stamped |
| side effects | default owner bot + sourced memory notes |
| non-owner | HTTP 403 |
| telemetry | `onboarding_completed` emitted |
| UI | `on-name` + `on-submit` present |

No provider call was executed. ## Channels review

| Check | Result |
|---|---|
| `npm test` | 382 tests, 382 pass, 0 fail |
| channel kinds | local / sim-telegram / sim-whatsapp accepted; unknown refused |
| owner gate | add/post by non-owner -> HTTP 403 |
| untrusted entries | `trusted:false`, normalized text, bounded length |
| inbox cap | 100 entries max |
| telemetry | `channel_message` field only channel id and trust flag |

No external transport or provider call was executed. ## Rate-limit review

| Check | Result |
|---|---|
| `npm test` | 395 tests, 395 pass, 0 fail |
| allow/deny/reset | fixed window with injected clock |
| key isolation | separate clients and route classes have separate budgets |
| HTTP | 429 + `Retry-After` + `x-ratelimit-remaining` |
| telemetry | `rate_limited` event recorded |
| key safety | client/route keys normalized and capped |

A patch collision initially replaced the `/metrics` branch with `/channels`; live test
failures exposed it and the branch was restored before the final green run. No provider
call was executed. ## API catalog review

| Check | Result |
|---|---|
| `npm test` | 408 tests, 408 pass, 0 fail |
| route catalog | 30 routes across all implemented groups |
| endpoints | `/routes` and `/openapi.json` derive from one array |
| CLI | `omi api` and `omi api --json` work |
| UX | UI shows route count |

Same defect class as before recurred in the help ternary (missing `?`) and was caught
by running the CLI; fixed before the final green run. No provider call was executed.

## Rust boundary review

| Check | Result |
|---|---|
| `omi toolchain check` | `installed=false`, all three binaries `not found`, `live=false` |
| `omi toolchain install` | refused with exit 2 |
| `npm test` | 432 tests, 432 pass, 0 fail |
| approval gate | pending/denied/non-owner/expired cards never run cargo |
| offline build | args always include `--offline`; approved owner card ran with fake runner |
| path safety | traversal and missing `Cargo.toml` refused |
| API | 33 routes; `/toolchain`, `/toolchain/build`, `/toolchain/approve` live |
| UI | `id="tc-check"` + `live=false` present |

Four test defects were fixed: a double-escaped regex in the test file, a help regex,
an expired-card test using the default 1 h TTL, and the duplicated `api` CLI branch from
the previous phase. No Rust was installed and no live provider call was made.

## Acceptance report review

| Check | Result |
|---|---|
| `npm test` | 449 tests, 449 pass, 0 fail |
| `omi report --md` | sections Inventory, Toolchain, Goals, Boundaries present |
| `omi report --json` | parsed object with `mode: offline-local` |
| `GET /report` | same shape; no `liveProvider:true` |
| determinism | injected clock -> identical objects |
| inventory | 22 skills, 34 routes, 38 modules, 39 test files |

No provider call was executed. ## Audit trail review

| Check | Result |
|---|---|
| `npm test` | 466 tests, 466 pass, 0 fail |
| hash chain | clean chain verifies; tampered summary fails |
| redaction | secret-like summary becomes `[REDACTED]` |
| persistence | save/load round-trip; traversal and non-json refused |
| server | `/audit` verified after requests; `/audit/save` writes file |
| CLI | `omi audit tail` prints verified chain and entry count |

One test regex needed a single-escaped bracket after the CLI help string changed.
No provider call was executed. ## Release gate review

| Check | Result |
|---|---|
| `npm test` | 483 tests, 483 pass, 0 fail |
| `npm run verify` | `gate: PASS`, `VERIFY_OK`, evals 4/4 |
| `omi gate --json` | passed=true, 9 checks, 0 FAIL |
| golden invocation | old runtime, missing docs and forbidden source all produce FAIL |
| report | embeds gate result and named checks |

Two live invocation defects were found and fixed: an unescaped `(` in the dynamic
forbidden-pattern regex, and passing the product version into the runtime check.
No provider call was executed. ## Delivery bundle review

| Check | Result |
|---|---|
| `npm test` | 500 tests, 500 pass, 0 fail |
| build | 7 files, gate PASS, verified=true |
| verify | clean file exits 0; tampered body exits 1 |
| persistence | save/load round-trip; traversal and non-json refused |
| CLI | build and verify live-invoked with exit 0 |

One test defect was fixed: a leftover write truncated the file before loading it in
the tamper case. No provider call was executed. ## HTTP header review

| Check | Result |
|---|---|
| `npm test` | 511 tests, 511 pass, 0 fail |
| `/health`, `/ui`, `/app.js`, `/app.css` | CSP + nosniff + DENY + no-referrer + no-store |
| CSP | no `unsafe-inline`; `object-src 'none'`; `frame-ancestors 'none'` |
| assets | correct `text/javascript` / `text/css` content types |
| HTML | no inline `<script>` or `<style>` |

Three older UI tests asserted Arabic snippets inside `index.html`; they now read
`public/app.js`. No provider call was executed. ## Origin guard review

| Check | Result |
|---|---|
| `npm test` | 526 tests, 526 pass, 0 fail |
| plain CLI request | 200 |
| same-origin browser request | 200 |
| hostile origin | 403 with `origin not loopback` |
| hostile or missing Host | refused in unit tests |
| rejection | security headers kept; `origin_rejected` audited |

No provider call was executed. ## Golden eval expansion review

| Check | Result |
|---|---|
| `npm test` | 531 tests, 531 pass, 0 fail |
| `omi eval` | 7/7, all named PASS |
| `omi eval --json` | `passed=7 total=7`, 7 results |
| gate invariant | `evals=7`, `>= 7` required |
| new scenarios | security headers, origin guard, audit chain |

No provider call was executed. ## State backup review

| Check | Result |
|---|---|
| `npm test` | 545 tests, 545 pass, 0 fail |
| rotation | five backups keep generations 3, 4, 5 |
| hash | clean read passes; tampered file fails |
| restore | validated snapshot written atomically to target |
| CLI/server | backup, list and restore live-invoked; invalid generation 400 |

No provider call was executed. ## Privacy records review

| Check | Result |
|---|---|
| `npm test` | 558 tests, 558 pass, 0 fail |
| export | notes, receipts and counts returned |
| erase | only selected notes removed; receipt persisted |
| gating | stranger/friend export and erase return 403 |
| CLI | export and erase live-invoked on a state file |

No provider call was executed. ## Retention review

| Check | Result |
|---|---|
| `npm test` | 570 tests, 570 pass, 0 fail |
| TTL boundaries | 30d user, 7d environment, 365d receipts |
| fail-closed | invalid timestamp treated as expired |
| sweep | removes only expired notes/receipts; appends one receipt |
| gating | non-owner sweep returns 403 |

No provider call was executed. ## HTTP limits review

| Check | Result |
|---|---|
| `npm test` | 574 tests, 574 pass, 0 fail |
| live server | all five limits match the constants |
| doctor | `http_limits=15000/10000/5000/100/16384` |
| ordering | header timeout is shorter than request timeout |

No provider call was executed. ## Eval coverage review

| Check | Result |
|---|---|
| `npm test` | 579 tests, 579 pass, 0 fail |
| `omi eval` | 9/9 |
| `omi eval --json` | 9 results |
| new scenarios | backup follows the latest generation; sweep requires owner and keeps a receipt |
| receipt cap | save keeps the latest 1000 entries |

No provider call was executed. ## Final verification 0.2.21

| Check | Result |
|---|---|
| `omi gate --json` | passed=true, 9 checks, 0 FAIL |
| `omi report --md` | version 0.2.21, skills 22, goals 32/33, gate PASS |
| `omi bundle build|verify` | 7 files, verified=true |
| fresh cold-start | evals 9/9, gate PASS, forbidden NONE, VERIFY_OK |
| inventory | modules 47, test files 48 |

No provider call was executed. ## UI asset gate review

| Check | Result |
|---|---|
| `npm test` | 580 tests, 580 pass, 0 fail |
| `omi gate --json` | 10 checks, ui-assets=PASS, 0 FAIL |
| negative case | missing `public/app.js` makes ui-assets FAIL |

No provider call was executed. ## Privacy bundle review

| Check | Result |
|---|---|
| `npm test` | 581 tests, 581 pass, 0 fail |
| bundle files | 8, including `privacy.json` |
| determinism | injected receipts avoid races with retention-sweep evals |
| verify | clean bundle verified=true |

No provider call was executed. No commit, push or deploy is claimed.
