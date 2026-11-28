# OpenMaus Instinct (OMI)

OpenMausBot × open-instinct × Hermes patterns. A chat-roster of real agents with a
tiered trust network, single-use payments, a unified skill index and an evidence gate.

## Run
```sh
npm test                         # node --test test/*.test.ts
node src/cli.ts demo "deploy a web app"
node src/cli.ts serve --port 0   # then open http://127.0.0.1:<port>/ui
```

Node 22.6+ runs the `.ts` sources directly via type stripping; no build step is needed.
Arabic operator guide: `RUNBOOK.md`. Changelog: `CHANGELOG.md`. Verify: `npm run verify`.
Delivery inventory: `DELIVERY_MANIFEST.md`. Licenses: `LICENSE_INVENTORY.md`.

## Layout
- `src/policy` — seven tiers, plain-English grants, tool guard
- `src/network` — signed agent-to-agent envelopes
- `src/payments` — Stripe Link style single-use cards
- `src/assets` — index-first skill registry over `.claude/skills` + `skills/`
- `src/memory`, `src/delegation`, `src/verification`, `src/tools`, `src/goals`
- `docs/` — architecture, trust, payments, merge notes

## Licence
Apache-2.0 base; MIT notices for adapted open-instinct material in THIRD_PARTY_NOTICES.md.
