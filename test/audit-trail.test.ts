import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { AuditTrail, verifyChain, saveAudit, loadAudit } from '../src/audit/trail.ts'
import { run } from '../src/cli.ts'
import { startServer } from '../src/server/http.ts'

const cwd = process.cwd()
const at = '2026-11-28T00:00:00.000Z'
const file = 'test/fixtures/.tmp-audit.json'
const path = join(cwd, file)
const clock = () => new Date(at)
const trail = () => new AuditTrail({ clock })

function cleanup() { if (existsSync(path)) rmSync(path) }
function cli(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  return { code, lines }
}

test('append creates a hash-chained entry', () => {
  const t = trail()
  const e = t.append({ event: 'request_completed', requestId: 'abcdef1234567890', statusClass: '2xx' })
  assert.equal(e.seq, 1)
  assert.equal(e.at, at)
  assert.equal(e.prev, '0'.repeat(64))
  assert.match(e.hash, /^[0-9a-f]{64}$/)
})

test('second entry points to the first hash', () => {
  const t = trail()
  const a = t.append({ event: 'first', requestId: 'abcdef1234567890' })
  const b = t.append({ event: 'second', requestId: 'abcdef1234567890' })
  assert.equal(b.prev, a.hash)
  assert.equal(b.seq, 2)
})

test('clean chain verifies', () => {
  const t = trail()
  t.append({ event: 'one', requestId: 'abcdef1234567890' })
  t.append({ event: 'two', requestId: 'abcdef1234567890' })
  assert.equal(t.verify(), true)
})

test('tampered chain fails verification', () => {
  const t = trail()
  t.append({ event: 'one', requestId: 'abcdef1234567890' })
  const entries = t.list().map(e => ({ ...e, summary: 'tampered' }))
  assert.equal(verifyChain(entries), false)
})

test('summary is redacted when secret-like', () => {
  const e = trail().append({ event: 'chat', requestId: 'abcdef1234567890', summary: 'my token is SECRET_X' })
  assert.equal(e.summary, '[REDACTED]')
})

test('invalid event name is refused', () => {
  assert.throws(() => trail().append({ event: 'Bad Event', requestId: 'abcdef1234567890' }), /invalid audit event/)
})

test('list respects the limit', () => {
  const t = trail()
  for (let i = 0; i < 5; i++) t.append({ event: 'tick', requestId: 'abcdef1234567890' })
  assert.equal(t.list(2).length, 2)
})

test('save and load round-trip entries', () => {
  cleanup()
  const t = trail()
  t.append({ event: 'one', requestId: 'abcdef1234567890' })
  saveAudit(cwd, file, t.list())
  assert.deepEqual(loadAudit(cwd, file), t.list())
  cleanup()
})

test('save refuses a non-json target', () => {
  assert.throws(() => saveAudit(cwd, 'data/audit.txt', []), /must be .json/)
})

test('save refuses traversal', () => {
  assert.throws(() => saveAudit(cwd, '../secret.json', []), /outside project/)
})

test('load refuses a missing file', () => {
  cleanup()
  assert.throws(() => loadAudit(cwd, file), /missing/)
})

test('CLI audit tail prints a saved chain', () => {
  cleanup()
  const t = trail()
  t.append({ event: 'one', requestId: 'abcdef1234567890', statusClass: '2xx' })
  saveAudit(cwd, file, t.list())
  const r = cli(['audit', 'tail', '--file', file])
  assert.equal(r.code, 0)
  assert.match(r.lines[0], /^verified=true$/)
  assert.match(r.lines.at(-1)!, /^entries=1$/)
  cleanup()
})

test('CLI audit tail refuses missing file', () => {
  cleanup()
  const r = cli(['audit', 'tail', '--file', file])
  assert.equal(r.code, 1)
  assert.match(r.lines[0], /missing/)
})

test('help lists audit', () => {
  const r = cli(['help'])
  assert.match(r.lines[0], /audit tail \[--file f\.json\]/)
})

async function withServer(fn: (url: string) => Promise<void>) {
  const audit = trail()
  const { server, port } = await startServer({ cwd, port: 0, audit })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('GET /audit returns verified entries after a request', async () => {
  await withServer(async url => {
    await fetch(`${url}/health`)
    const j = await fetch(`${url}/audit`).then(r => r.json())
    assert.equal(j.verified, true)
    assert.ok(j.entries.some((e: any) => e.event === 'request_completed'))
  })
})

test('POST /audit/save writes the trail', async () => {
  cleanup()
  await withServer(async url => {
    await fetch(`${url}/health`)
    const r = await fetch(`${url}/audit/save`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file }) })
    const j = await r.json()
    assert.equal(j.verified, true)
    assert.ok(j.entries > 0)
    assert.equal(existsSync(path), true)
  })
  cleanup()
})

test('UI exposes audit controls', () => {
  const html = readFileSync('public/index.html', 'utf8')
  assert.match(html, /id="audit-save"/)
  assert.match(html, /id="audit-status"/)
})
