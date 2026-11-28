# CLI

Run directly on Node 22.6+ (no build step):

```sh
npm run cli -- doctor
npm run cli -- skills
npm run cli -- skills "deploy web app"
npm run cli -- verify --claim agent-action --evidence test/fixtures/ledger.json
```

`doctor` checks Node version, skill count and the 60-character description cap.
`verify` reads a ledger JSON file and applies the same evidence gate as the modules.
`ledger add/show` persists evidence across processes, so a claim can be checked later:

```sh
npm run cli -- ledger add --file evidence.json --goal demo --phase dispatch --actor parent --handle d1
npm run cli -- ledger add --file evidence.json --goal demo --phase result --actor child --handle r1
npm run cli -- ledger show --file evidence.json
npm run cli -- verify --claim agent-action --evidence evidence.json
```
Malformed ledgers are rejected; unknown claims are denied by default.
