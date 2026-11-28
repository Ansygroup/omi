import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkLoopbackRequest } from '../src/server/origin.ts'
import { startServer } from '../src/server/http.ts'

const cwd = process.cwd()
const req = (headers: Record<string, any>) => ({ headers })

async function withServer(fn: (url: string) => Promise<void>) {
  const { server, port } = await startServer({ cwd, port: 0 })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('loopback host without origin is allowed', () => {
  assert.deepEqual(checkLoopbackRequest(req({ host: '127.0.0.1:18765' })), { ok: true, reason: 'no origin' })
})

test('missing host is refused', () => {
  assert.equal(checkLoopbackRequest(req({})).ok, false)
})

test('hostile host is refused', () => {
  const r = checkLoopbackRequest(req({ host: 'evil.test:18765' }))
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'host not loopback')
})

test('matching loopback origin is allowed', () => {
  const r = checkLoopbackRequest(req({ host: '127.0.0.1:18765', origin: 'http://localhost:18765' }))
  assert.equal(r.ok, true)
  assert.equal(r.reason, 'loopback origin')
})

test('origin port mismatch is refused', () => {
  const r = checkLoopbackRequest(req({ host: '127.0.0.1:18765', origin: 'http://127.0.0.1:9999' }))
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'origin port mismatch')
})

test('hostile origin is refused', () => {
  const r = checkLoopbackRequest(req({ host: '127.0.0.1:18765', origin: 'http://evil.test:18765' }))
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'origin not loopback')
})

test('null origin is refused', () => {
  const r = checkLoopbackRequest(req({ host: '127.0.0.1:18765', origin: 'null' }))
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'invalid origin')
})

test('https origin is refused on the http loopback server', () => {
  const r = checkLoopbackRequest(req({ host: '127.0.0.1:18765', origin: 'https://127.0.0.1:18765' }))
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'origin not loopback')
})

test('malformed origin is refused', () => {
  const r = checkLoopbackRequest(req({ host: '127.0.0.1:18765', origin: 'not a url' }))
  assert.equal(r.ok, false)
})

test('ipv6 loopback host is allowed', () => {
  const r = checkLoopbackRequest(req({ host: '[::1]:18765' }))
  assert.equal(r.ok, true)
})

test('plain CLI request is allowed by the server', async () => {
  await withServer(async url => {
    assert.equal((await fetch(`${url}/health`)).status, 200)
  })
})

test('same-origin browser request is allowed', async () => {
  await withServer(async url => {
    assert.equal((await fetch(`${url}/health`, { headers: { origin: url } })).status, 200)
  })
})

test('cross-origin request is refused with 403', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/health`, { headers: { origin: 'http://evil.test' } })
    assert.equal(r.status, 403)
    assert.equal((await r.json()).reason, 'origin not loopback')
  })
})

test('rejection still carries security headers', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/health`, { headers: { origin: 'http://evil.test' } })
    assert.equal(r.headers.get('x-frame-options'), 'DENY')
    assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'self'/)
  })
})

test('rejection is written to the audit trail', async () => {
  await withServer(async url => {
    await fetch(`${url}/health`, { headers: { origin: 'http://evil.test' } })
    const j = await fetch(`${url}/audit`).then(r => r.json())
    assert.ok(j.entries.some((e: any) => e.event === 'origin_rejected'))
  })
})
