# Goal: rotated state backups

status: closed — 2026-11-28, evidence observed

## Objective
Keep up to three generation-stamped state backups with SHA-256 manifests and a restore
path that validates the hash and snapshot shape before touching the live state file.

## Observed evidence at close
- `npm test` -> 545 tests, 545 pass, 0 fail.
- Rotation, hash verification, tamper refusal, traversal refusal and restore verified.
- CLI and server endpoints live-invoked successfully.
- No provider call, no network, no publish.

## Evidence to close
- rotation keeps at most three generations; hashes match.
- tampered backup is refused; traversal and non-json targets are refused.
- CLI and server backup/restore paths work; npm test >= 540, 0 fail; cold-start passes.
