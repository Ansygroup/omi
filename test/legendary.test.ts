import { test } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from '../src/server/http.ts'
import { RealEngine, pickEngine } from '../src/engine/real.ts'
import { run } from '../src/cli.ts'

async function withServer<T>(fn: (url: string) => Promise<T>): Promise<T> {
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0 })
  try { return await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('server binds to loopback on an ephemeral port', async () => {
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0 })
  assert.ok(port > 0)
  assert.equal(server.listening, true)
  await new Promise<void>(ok => server.close(() => ok()))
})

test('GET /health reports ok and the skill count', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/health`)
    const j = await r.json()
    assert.equal(j.ok, true)
    assert.equal(j.skills, 22)
  })
})

test('GET /skills lists index entries without bodies', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/skills`)
    const j = await r.json()
    assert.equal(j.length, 22)
    assert.ok(j.every((e: any) => typeof e.name === 'string' && !('body' in e)))
  })
})

test('GET /ui serves the chat page', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/ui`)
    const html = await r.text()
    assert.match(html, /id="send"/)
    assert.match(html, /approval/)
  })
})

test('POST /chat returns a closed cycle with five rows', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'deploy a web app' }),
    })
    const j = await r.json()
    assert.equal(j.status, 'closed')
    assert.equal(j.rows.length, 5)
    assert.equal(j.approval.needed, false)
  })
})

test('POST /chat marks the reply as untrusted data', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'check price' }),
    })
    const j = await r.json()
    assert.equal(j.data.trusted, false)
    assert.equal(j.data.source, 'fake-engine')
  })
})

test('POST /chat denies a stranger before the engine', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hello', tier: 'stranger' }),
    })
    const j = await r.json()
    assert.equal(j.status, 'denied')
    assert.equal(j.rows.length, 0)
    assert.match(j.approval.reason, /cannot message/)
  })
})

test('POST /chat rejects an empty message', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: '   ' }),
    })
    assert.equal(r.status, 400)
  })
})

test('POST /chat rejects malformed json', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/chat`, { method: 'POST', body: '{bad' })
    assert.equal(r.status, 400)
  })
})

test('unknown routes return 404', async () => {
  await withServer(async url => {
    assert.equal((await fetch(`${url}/nope`)).status, 404)
  })
})

test('RealEngine uses the injected runner and never stores a key', async () => {
  const calls: string[] = []
  const e = new RealEngine(async (cmd, args) => { calls.push(`${cmd}:${args.join(',')}`); return '  real reply  ' }, 'claude', ['-p'])
  const r = await e.run({ prompt: 'do task', actor: 'a', tier: 'owner' })
  assert.equal(r.reply, 'real reply')
  assert.deepEqual(calls, ['claude:-p,do task'])
})

test('RealEngine rejects an empty prompt before calling the runner', async () => {
  let called = 0
  const e = new RealEngine(async () => { called++; return 'x' }, 'claude')
  await assert.rejects(() => e.run({ prompt: '', actor: 'a', tier: 'owner' }), /empty prompt/)
  assert.equal(called, 0)
})

test('pickEngine defaults to FakeEngine without a runner', () => {
  const e = pickEngine()
  assert.equal(e.constructor.name, 'FakeEngine')
})

test('pickEngine returns RealEngine with a runner and command', () => {
  const e = pickEngine(async () => 'ok', 'codex')
  assert.equal(e.constructor.name, 'RealEngine')
})

test('sync CLI points serve to the async entrypoint', () => {
  const lines: string[] = []
  const code = run(['serve'], { out: l => lines.push(l), cwd: process.cwd(), version: 'v26.4.0' })
  assert.equal(code, 2)
  assert.match(lines[0], /node src\/cli\.ts serve/)
})

test('help lists serve first', () => {
  const lines: string[] = []
  run(['help'], { out: l => lines.push(l), cwd: process.cwd(), version: 'v26.4.0' })
  assert.match(lines[0], /^omi <serve /)
})
