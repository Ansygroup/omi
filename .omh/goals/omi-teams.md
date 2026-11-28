# Goal: portable team packages

status: closed — 2026-11-27, evidence observed

## Objective
Add a portable Markdown/YAML-frontmatter team package that carries only bots,
channels, skills and paused routines. No credentials, chats, permissions, memory or
computer access can enter or leave.

## Observed evidence at close
- `npm test` -> 270 tests, 270 pass, 0 fail.
- Fresh copy `omi-t-coldstart` -> 270/270, no forbidden patterns, UI import marker present.
- Export/import round-trip, secret-like frontmatter rejected, routines installed paused.
- No live provider call.

## Evidence to close
- export -> deterministic frontmatter with format + name + four lists.
- import -> validates format, rejects secret-like fields and over-cap lists.
- imported routines are created paused in the scheduler.
- server + UI endpoints work locally.
- npm test >= 260, 0 fail; cold-start passes; no secrets in src.
