import { test } from 'node:test'
import assert from 'node:assert/strict'
import { run } from '../src/cli.ts'

function capture(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd: process.cwd(), version: 'v26.4.0' })
  return { code, lines }
}

test('doctor reports a healthy install', () => {
  const r = capture(['doctor'])
  assert.equal(r.code, 0)
  assert.match(r.lines.join('\n'), /skills=22 longest_description=60/)
  assert.match(r.lines.at(-1)!, /OK/)
})

test('skills selects one entry and lists all', () => {
  const q = capture(['skills', 'deploy web app'])
  assert.equal(q.code, 0)
  assert.equal(q.lines[0], 'web-apps')
  const all = capture(['skills'])
  assert.match(all.lines.at(-1)!, /total=22/)
})

test('verify enforces the evidence gate from a ledger file', () => {
  const ok = capture(['verify', '--claim', 'agent-action', '--evidence', 'test/fixtures/ledger.json'])
  assert.equal(ok.code, 0)
  assert.match(ok.lines[0], /ALLOWED/)
  const no = capture(['verify', '--claim', 'release', '--evidence', 'test/fixtures/ledger.json'])
  assert.equal(no.code, 1)
  assert.match(no.lines[0], /DENIED/)
})

test('unknown command fails and help succeeds', () => {
  assert.equal(capture(['nope']).code, 1)
  assert.equal(capture(['help']).code, 0)
})
