# Delivery manifest — OMI 0.2.0

Delivered 2026-11-27. Local, offline, credential-free.

## Artifacts
| Path | Role |
|---|---|
| `README.md` | project overview |
| `RUNBOOK.md` | Arabic operator guide |
| `CHANGELOG.md` | version history |
| `LICENSE_INVENTORY.md` | license sources and notices |
| `THIRD_PARTY_NOTICES.md` | upstream notices |
| `scripts/verify.sh` | one-command verification |
| `src/` | 47 TypeScript modules |
| `test/` | 48 test files, 581 tests |
| `skills/` + `.claude/skills/` | 22 skills |
| `docs/` | 6 architecture/review/merge documents |
| `.omh/goals/` | goal ledgers (dispatch/result/review/CI/merge kept separate) |

## Latest version
0.2.23 (2026-11-28): delivery bundle extended to eight files with privacy receipts; 581 tests passing.

## Verification observed
- Working copy: `npm run verify` -> `VERIFY_OK`.
- Fresh copy `omi-delivery-coldstart`: `npm run verify` -> `VERIFY_OK`.
- `npm test` -> 287 tests, 287 pass, 0 fail.
- `doctor: OK`; `demo` -> `goal: closed`; `probe` -> `echo:delivery-smoke`.
- `engine check` for both CLIs -> binaries/configs found, `live=false`.
- `engine live` refused; no provider call.
- Forbidden network/key patterns in `src/` -> NONE.

## Out of scope
No commit, push, publish, real model call, payment, Telegram/WhatsApp, or external host.
