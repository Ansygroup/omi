import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ApprovalBroker } from '../src/approval/broker.ts'
import { startServer } from '../src/server/http.ts'
import type { Tier } from '../src/policy/tiers.ts'

const at = '2026-11-27T00:00:00.000Z'
const clock = () => new Date(at)
const input = { actor: 'lee', tier: 'stranger' as Tier, prompt: 'hello', goal: 'chat' }

async function withServer(fn: (url: string, broker: ApprovalBroker) => Promise<void>) {
  const broker = new ApprovalBroker({ clock })
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0, broker })
  try { await fn(`http://127.0.0.1:${port}`, broker) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('broker opens a pending card with an id', () => {
  const b = new ApprovalBroker({ clock })
  const c = b.open(input)
  assert.equal(c.status, 'pending')
  assert.match(c.id, /^[0-9a-f]{12}$/)
  assert.equal(c.at, at)
})

test('broker lists cards and pending subset', () => {
  const b = new ApprovalBroker({ clock })
  const c = b.open(input)
  assert.equal(b.list().length, 1)
  assert.equal(b.pending().length, 1)
  b.decide(c.id, 'approved')
  assert.equal(b.pending().length, 0)
})

test('broker rejects a second decision', () => {
  const b = new ApprovalBroker({ clock })
  const c = b.open(input)
  b.decide(c.id, 'denied')
  assert.throws(() => b.decide(c.id, 'approved'), /already decided/)
})

test('broker rejects an unknown card', () => {
  assert.throws(() => new ApprovalBroker().decide('nope', 'approved'), /not found/)
})

test('broker grant is scoped to actor, verb and skill', () => {
  const b = new ApprovalBroker({ clock })
  const c = b.open({ ...input, skill: 'dining' })
  const g = b.grant(c)
  assert.equal(g.subject, 'lee')
  assert.equal(g.verb, 'message')
  assert.equal(g.scope, 'dining')
  assert.equal(g.issuedAt, at)
})

test('broker detects expired cards', () => {
  const b = new ApprovalBroker({ clock, ttlMs: 1000 })
  const c = b.open(input)
  assert.equal(b.expired(c), false)
  const later = new ApprovalBroker({ clock: () => new Date(new Date(at).getTime() + 2000), ttlMs: 1000 })
  assert.equal(later.expired(c), true)
})

test('a denied chat creates a pending card', async () => {
  await withServer(async (url, broker) => {
    const r = await fetch(`${url}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hello', tier: 'stranger' }) })
    const j = await r.json()
    assert.equal(j.status, 'denied')
    assert.equal(j.approval.needed, true)
    assert.equal(broker.pending().length, 1)
  })
})

test('GET /cards lists the created card', async () => {
  await withServer(async (url, broker) => {
    await fetch(`${url}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hello', tier: 'stranger' }) })
    const r = await fetch(`${url}/cards`)
    const j = await r.json()
    assert.equal(j.length, 1)
    assert.equal(j[0].status, 'pending')
    assert.equal(j[0].id, broker.pending()[0].id)
  })
})

test('approval reruns the cycle with the granted scope', async () => {
  await withServer(async (url, broker) => {
    const first = await fetch(`${url}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hello', tier: 'stranger' }) }).then(r => r.json())
    const r = await fetch(`${url}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: first.approval.cardId, decision: 'approved' }) })
    const j = await r.json()
    assert.equal(j.status, 'closed')
    assert.equal(j.card.status, 'approved')
    assert.equal(j.rows.length, 5)
  })
})

test('denial closes the card without running the engine', async () => {
  await withServer(async (url, broker) => {
    const first = await fetch(`${url}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ message: 'hello', tier: 'stranger' }) }).then(r => r.json())
    const r = await fetch(`${url}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: first.approval.cardId, decision: 'denied' }) })
    const j = await r.json()
    assert.equal(j.status, 'denied')
    assert.equal(j.card.status, 'denied')
    assert.equal(broker.pending().length, 0)
  })
})

test('approve requires id and decision', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}) })
    assert.equal(r.status, 400)
  })
})

test('approve rejects an unknown card', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'nope', decision: 'approved' }) })
    assert.equal(r.status, 404)
  })
})

test('expired card cannot be approved', async () => {
  let now = at
  const broker = new ApprovalBroker({ clock: () => new Date(now), ttlMs: 1 })
  const c = broker.open(input)
  now = new Date(new Date(at).getTime() + 100).toISOString()
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0, broker })
  try {
    const r = await fetch(`http://127.0.0.1:${port}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: c.id, decision: 'approved' }) })
    assert.equal(r.status, 410)
  } finally { await new Promise<void>(ok => server.close(() => ok())) }
})

test('UI exposes approve and deny buttons', () => {
  const js = readFileSync('public/app.js', 'utf8')
  assert.match(js, /وافق/);
  assert.match(js, /ارفض/)
})
