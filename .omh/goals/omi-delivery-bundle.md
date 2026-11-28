# Goal: local delivery bundle

status: closed — 2026-11-28, evidence observed

## Objective
Build one local JSON bundle containing the acceptance report, release gate, route
catalog, goals, docs, evidence ledger and audit entries, each with SHA-256 and byte
count, plus a verify command that detects tampering.

## Observed evidence at close
- `npm test` -> 500 tests, 500 pass, 0 fail.
- `omi bundle build|verify` live-invoked with exit 0; tampering exits 1.
- No provider call, no network, no publish.

## Evidence to close
- build creates a manifest with hashes; verify passes on the clean bundle.
- tampered body or hash fails; traversal and non-json targets are refused.
- CLI `omi bundle build|verify` works; npm test >= 495, 0 fail; cold-start passes.
