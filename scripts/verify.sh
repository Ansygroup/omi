#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
echo "== node =="
node --version
echo "== tests =="
npm test
echo "== doctor =="
node src/cli.ts doctor
echo "== eval =="
node src/cli.ts eval
echo "== demo =="
node src/cli.ts demo "delivery smoke" | tail -1
echo "== probe =="
node src/cli.ts probe "delivery-smoke"
echo "== engines =="
node src/cli.ts engine check claude
node src/cli.ts engine check codex
node src/cli.ts engine dry-run claude "say OK" | tail -1
node src/cli.ts engine live claude "no" >/dev/null 2>&1 && echo "ERROR: live call allowed" && exit 1 || echo "live refused"
echo "== release gate =="
node src/cli.ts gate | tail -1
echo "== forbidden patterns =="
if grep -R -n -E 'fetch\(|https\.request|api[_-]?key' src/ --include='*.ts'; then
  echo "ERROR: forbidden pattern in src"; exit 1
else
  echo NONE
fi
echo "== inventory =="
echo "modules=$(find src -name '*.ts' | wc -l)"
echo "test_files=$(find test -name '*.test.ts' | wc -l)"
echo "skills=$(find skills .claude/skills -name SKILL.md | wc -l)"
echo "docs=$(find docs -name '*.md' | wc -l)"
echo "VERIFY_OK"
