# Goal: gate checks UI assets

status: closed — 2026-11-28, evidence observed

## Objective
Add a tenth release gate check that verifies external UI assets and a CSP without
inline script/style exceptions.

## Observed evidence at close
- `npm test` -> 580 tests, 580 pass, 0 fail.
- `omi gate --json` -> 10 checks, ui-assets=PASS, 0 FAIL.
- Missing `public/app.js` makes the ui-assets check FAIL.
- No provider call, no network, no publish.
