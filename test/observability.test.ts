import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Telemetry, requestIdFrom, statusClass, percentile } from '../src/observability/telemetry.ts'
import { startServer } from '../src/server/http.ts'

const at = '2026-11-27T00:00:00.000Z'
const clock = () => new Date(at)

async function withServer(fn: (url: string) => Promise<void>) {
  const telemetry = new Telemetry({ clock })
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0, telemetry })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('requestIdFrom accepts a valid hex id', () => {
  assert.equal(requestIdFrom('abcdef1234567890'), 'abcdef1234567890')
})

test('requestIdFrom rejects junk and generates a short id', () => {
  const id = requestIdFrom('../../secret')
  assert.match(id, /^[a-f0-9]{16}$/)
})

test('statusClass maps codes to bounded classes', () => {
  assert.equal(statusClass(201), '2xx')
  assert.equal(statusClass(503), '5xx')
})

test('percentile uses p95 not an average', () => {
  assert.equal(percentile([1, 2, 3, 100], 95), 100)
  assert.equal(percentile([], 95), 0)
})

test('telemetry records structured events with clock and request id', () => {
  const t = new Telemetry({ clock })
  const e = t.record({ event: 'chat_cycle', level: 'info', requestId: 'abc123456789', fields: { status: 'closed' } })
  assert.equal(e.at, at)
  assert.equal(e.event, 'chat_cycle')
  assert.equal(e.fields?.status, 'closed')
})

test('telemetry rejects invalid event names and route labels', () => {
  const t = new Telemetry({ clock })
  assert.throws(() => t.record({ event: 'Bad Event', level: 'info', requestId: 'abc123456789' }), /invalid event/)
  assert.throws(() => t.record({ event: 'x', level: 'info', requestId: 'abc123456789', route: '../../etc' }), /invalid route/)
})

test('telemetry redacts secret-like values', () => {
  const t = new Telemetry({ clock })
  const e = t.record({ event: 'chat_cycle', level: 'info', requestId: 'abc123456789',
    fields: { status: 'closed', note: 'my token is SECRET_X', apiKeyLike: 'SECRET_Y' } })
  assert.equal(e.fields?.note, '[REDACTED]')
  assert.equal(e.fields?.apiKeyLike, '[REDACTED]')
})

test('telemetry caps event history', () => {
  const t = new Telemetry({ clock, maxEvents: 3 })
  for (let i = 0; i < 5; i++) t.record({ event: 'tick', level: 'info', requestId: 'abc123456789' })
  assert.equal(t.list().length, 3)
})

test('metrics expose RED and percentiles per route', () => {
  const t = new Telemetry({ clock })
  for (const d of [1, 2, 3, 10]) t.record({ event: 'request_completed', level: 'info', requestId: 'abc123456789', route: '/chat', statusClass: '2xx', durationMs: d })
  t.record({ event: 'request_completed', level: 'info', requestId: 'abc123456789', route: '/chat', statusClass: '5xx', durationMs: 20 })
  const m = t.metrics()
  assert.equal(m.requests, 5)
  assert.equal(m.errors, 1)
  assert.equal(m.byRoute['/chat'].p95, 20)
})

test('responses carry x-request-id', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/health`)
    assert.match(r.headers.get('x-request-id') ?? '', /^[a-f0-9]{16}$/)
  })
})

test('a valid incoming x-request-id is reused', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/health`, { headers: { 'x-request-id': 'abcdef1234567890' } })
    assert.equal(r.headers.get('x-request-id'), 'abcdef1234567890')
  })
})

test('GET /events lists JSON events with correlation ids', async () => {
  await withServer(async url => {
    await fetch(`${url}/health`)
    const j = await fetch(`${url}/events`).then(r => r.json())
    assert.ok(j.some((e: any) => e.event === 'request_completed'))
    assert.ok(j.every((e: any) => typeof e.requestId === 'string'))
  })
})

test('GET /metrics exposes request counters', async () => {
  await withServer(async url => {
    await fetch(`${url}/health`)
    const j = await fetch(`${url}/metrics`).then(r => r.json())
    assert.ok(j.requests >= 1)
    assert.equal(typeof j.latency.p95, 'number')
  })
})

test('chat events do not contain the raw message', async () => {
  await withServer(async url => {
    await fetch(`${url}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'my token is SECRET_X' }) })
    const j = await fetch(`${url}/events`).then(r => r.json())
    assert.doesNotMatch(JSON.stringify(j), /SECRET_X/)
    assert.ok(j.some((e: any) => e.event === 'chat_cycle'))
  })
})

test('approval decision emits a structured event', async () => {
  await withServer(async url => {
    const first = await fetch(`${url}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hello', tier: 'stranger' }) }).then(r => r.json())
    await fetch(`${url}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: first.approval.cardId, decision: 'approved' }) })
    const j = await fetch(`${url}/events`).then(r => r.json())
    assert.ok(j.some((e: any) => e.event === 'approval_decided' && e.fields.decision === 'approved'))
  })
})

test('route labels are bounded templates', async () => {
  await withServer(async url => {
    await fetch(`${url}/team/export`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    const j = await fetch(`${url}/events`).then(r => r.json())
    assert.ok(j.some((e: any) => e.route === '/team/*'))
    assert.ok(!j.some((e: any) => (e.route ?? '').includes('/team/export')))
  })
})

test('UI exposes telemetry region', () => {
  const html = readFileSync('public/index.html', 'utf8')
  const js = readFileSync('public/app.js', 'utf8')
  assert.match(html, /id="telemetry"/)
  assert.match(js, /p95/)
})
