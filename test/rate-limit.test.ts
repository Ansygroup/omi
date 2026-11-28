import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RateLimiter } from '../src/security/rate-limit.ts'
import { startServer } from '../src/server/http.ts'

const at = new Date('2026-11-28T00:00:00.000Z').getTime()

test('allows up to max then denies', () => {
  let now = at
  const l = new RateLimiter({ clock: () => new Date(now), max: 2, windowMs: 1000 })
  assert.equal(l.take('a', '/chat').allowed, true)
  assert.equal(l.take('a', '/chat').allowed, true)
  const third = l.take('a', '/chat')
  assert.equal(third.allowed, false)
  assert.ok(third.retryAfterMs > 0)
})

test('window resets after windowMs', () => {
  let now = at
  const l = new RateLimiter({ clock: () => new Date(now), max: 1, windowMs: 1000 })
  assert.equal(l.take('a', '/chat').allowed, true)
  assert.equal(l.take('a', '/chat').allowed, false)
  now += 1001
  assert.equal(l.take('a', '/chat').allowed, true)
})

test('separate clients have independent budgets', () => {
  const l = new RateLimiter({ clock: () => new Date(at), max: 1 })
  assert.equal(l.take('a', '/chat').allowed, true)
  assert.equal(l.take('b', '/chat').allowed, true)
})

test('separate route classes have independent budgets', () => {
  const l = new RateLimiter({ clock: () => new Date(at), max: 1 })
  assert.equal(l.take('a', '/chat').allowed, true)
  assert.equal(l.take('a', '/memory*').allowed, true)
})

test('client and route keys are bounded', () => {
  const l = new RateLimiter({ clock: () => new Date(at), max: 1 })
  assert.equal(l.take('a'.repeat(100), '../../secret').allowed, true)
  assert.equal(l.take('a'.repeat(100), '../../secret').allowed, false)
})

test('reset clears all buckets', () => {
  const l = new RateLimiter({ clock: () => new Date(at), max: 1 })
  l.take('a', '/chat'); l.reset()
  assert.equal(l.take('a', '/chat').allowed, true)
})

test('remaining decreases and never goes negative', () => {
  const l = new RateLimiter({ clock: () => new Date(at), max: 2 })
  assert.equal(l.take('a', '/chat').remaining, 1)
  assert.equal(l.take('a', '/chat').remaining, 0)
  assert.equal(l.take('a', '/chat').remaining, 0)
})

test('invalid client ids are normalized to local', () => {
  const l = new RateLimiter({ clock: () => new Date(at), max: 1 })
  assert.equal(l.take('../../secret', '/chat').allowed, true)
  assert.equal(l.take('secret', '/chat').allowed, false)
})

test('maxKeys evicts the oldest bucket', () => {
  const l = new RateLimiter({ clock: () => new Date(at), max: 1, maxKeys: 2 })
  l.take('a', '/chat'); l.take('b', '/chat'); l.take('c', '/chat')
  assert.equal(l.take('a', '/chat').allowed, true)
})

async function withLimiter(fn: (url: string, limiter: RateLimiter) => Promise<void>) {
  const limiter = new RateLimiter({ clock: () => new Date(at), max: 1, windowMs: 1000 })
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0, limiter })
  try { await fn(`http://127.0.0.1:${port}`, limiter) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('HTTP returns 429 after the budget is used', async () => {
  await withLimiter(async url => {
    assert.equal((await fetch(`${url}/health`)).status, 200)
    const r = await fetch(`${url}/health`)
    assert.equal(r.status, 429)
    assert.equal(r.headers.get('retry-after'), '1')
  })
})

test('HTTP sets x-ratelimit-remaining', async () => {
  await withLimiter(async url => {
    const r = await fetch(`${url}/health`)
    assert.equal(r.headers.get('x-ratelimit-remaining'), '0')
  })
})

test('rate limit event is recorded', async () => {
  await withLimiter(async url => {
    await fetch(`${url}/health`)
    await fetch(`${url}/health`)
    const j = await fetch(`${url}/events`).then(r => r.json()).catch(() => ({}))
    assert.ok(Array.isArray(j) && j.some((e: any) => e.event === 'rate_limited'))
  })
})

test('x-client-id is used as the budget key', async () => {
  await withLimiter(async url => {
    assert.equal((await fetch(`${url}/health`, { headers: { 'x-client-id': 'a' } })).status, 200)
    assert.equal((await fetch(`${url}/health`, { headers: { 'x-client-id': 'b' } })).status, 200)
  })
})
