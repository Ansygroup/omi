import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { loadLedger, saveLedger } from '../src/verification/store.ts'
import { run } from '../src/cli.ts'

const file = 'test/fixtures/.tmp-store.json'
const path = `${process.cwd()}/${file}`

function cli(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd: process.cwd(), version: 'v26.4.0' })
  return { code, lines }
}

test.beforeEach(() => { if (existsSync(path)) rmSync(path) })
test.afterEach(() => { if (existsSync(path)) rmSync(path) })

test('missing ledger file loads empty; round-trip preserves rows', () => {
  assert.deepEqual(loadLedger(path), [])
  const rows = [{ goal: 'g', phase: 'result' as const, actor: 'a', at: 'now', handle: 'h' }]
  saveLedger(path, rows)
  assert.deepEqual(loadLedger(path), rows)
})

test('malformed ledger is rejected', () => {
  writeFileSync(path, '[{"goal":"g","phase":"bogus","actor":"a","at":"now"}]', 'utf8')
  assert.throws(() => loadLedger(path), /invalid ledger file/)
})

test('CLI ledger add/show feeds the evidence gate', () => {
  assert.equal(cli(['ledger', 'show', '--file', file]).code, 0)
  for (const phase of ['dispatch', 'result', 'approval']) {
    const r = cli(['ledger', 'add', '--file', file, '--goal', 'g', '--phase', phase, '--actor', 'owner', '--handle', `h-${phase}`])
    assert.equal(r.code, 0)
  }
  const shown = cli(['ledger', 'show', '--file', file])
  assert.match(shown.lines[0], /rows=3/)
  assert.equal(cli(['verify', '--claim', 'agent-action', '--evidence', file]).code, 0)
  assert.equal(cli(['verify', '--claim', 'release', '--evidence', file]).code, 1)
})
