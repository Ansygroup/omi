import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LIMITS, bounded, inside, readLimitedBody } from '../src/security/limits.ts'
import { startServer } from '../src/server/http.ts'
import { run } from '../src/cli.ts'

const cwd = process.cwd()

async function withServer(fn: (url: string) => Promise<void>) {
  const { server, port } = await startServer({ cwd, port: 0 })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('limits expose numeric caps', () => {
  assert.equal(LIMITS.message, 2000)
  assert.equal(LIMITS.bodyBytes, 65536)
})

test('bounded normalizes a valid string', () => {
  assert.equal(bounded('  hello   world ', 'message'), 'hello world')
})

test('bounded falls back for non-strings', () => {
  assert.equal(bounded(123, 'message', 'fallback'), 'fallback')
})

test('bounded rejects an oversized value', () => {
  assert.throws(() => bounded('x'.repeat(2001), 'message'), /too long/)
})

test('inside accepts a normal child path', () => {
  assert.match(inside(cwd, 'public/index.html'), /public[/\\]index\.html$/)
})

test('inside rejects .. traversal', () => {
  assert.throws(() => inside(cwd, '../secret'), /outside project/)
})

test('inside rejects a Windows drive path', () => {
  assert.throws(() => inside(cwd, 'C:\\Windows\\x'), /outside project/)
})

test('readLimitedBody rejects an oversized stream', async () => {
  const req: any = new (await import('node:events')).EventEmitter()
  const p = readLimitedBody(req, 10)
  req.emit('data', Buffer.from('x'.repeat(11)))
  await assert.rejects(() => p, /body too large/)
})

test('oversized HTTP body returns 413', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'x'.repeat(70000) }) })
    assert.equal(r.status, 413)
  })
})

test('oversized chat message returns 400', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'x'.repeat(2001) }) })
    assert.equal(r.status, 400)
  })
})

test('oversized chat actor returns 400', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hello', actor: 'x'.repeat(81) }) })
    assert.equal(r.status, 400)
  })
})

test('oversized routine name returns 400', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/routines`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'x'.repeat(81), prompt: 'ok', intervalMs: 1000 }) })
    assert.equal(r.status, 400)
  })
})

test('oversized routine prompt returns 400', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/routines`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'ok', prompt: 'x'.repeat(2001), intervalMs: 1000 }) })
    assert.equal(r.status, 400)
  })
})

test('oversized memory text returns 400', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/memory`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'x'.repeat(281), source: 'owner', tier: 'owner' }) })
    assert.equal(r.status, 400)
  })
})

test('oversized correction returns 400', async () => {
  await withServer(async url => {
    const created = await fetch(`${url}/memory`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'short', source: 'owner', tier: 'owner' }) }).then(r => r.json())
    const r = await fetch(`${url}/memory/item`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: created.id, action: 'correct', text: 'x'.repeat(281), tier: 'owner' }) })
    assert.equal(r.status, 400)
  })
})

test('UI path serves normally after shared guard', async () => {
  await withServer(async url => {
    assert.equal((await fetch(`${url}/ui`)).status, 200)
  })
})

test('CLI still rejects traversal in verify', () => {
  const lines: string[] = []
  assert.throws(() => run(['verify', '--claim', 'agent-action', '--evidence', '../../secret.json'],
    { out: l => lines.push(l), cwd, version: 'v26.4.0' }), /outside project/)
})
