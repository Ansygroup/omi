import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MemoryStore } from '../src/memory/store.ts'
import { startServer } from '../src/server/http.ts'

const at = '2026-11-27T00:00:00.000Z'
const input = { text: '  prefers   window seats  ', source: 'owner message' }

async function withServer(fn: (url: string, memory: MemoryStore) => Promise<void>) {
  const memory = new MemoryStore({ clock: () => new Date(at) })
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0, memory })
  try { await fn(`http://127.0.0.1:${port}`, memory) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('add normalizes text and records source and timestamp', () => {
  const m = new MemoryStore({ clock: () => new Date(at) })
  const n = m.add(input)
  assert.equal(n.text, 'prefers window seats')
  assert.equal(n.source, 'owner message')
  assert.equal(n.at, at)
})

test('note id is stable and short', () => {
  const m = new MemoryStore({ clock: () => new Date(at) })
  const a = m.add(input)
  const b = new MemoryStore({ clock: () => new Date(at) }).add(input)
  assert.equal(a.id, b.id)
  assert.match(a.id, /^[0-9a-f]{12}$/)
})

test('default scope is user', () => {
  const m = new MemoryStore({ clock: () => new Date(at) })
  assert.equal(m.add(input).scope, 'user')
})

test('explicit environment scope is preserved', () => {
  const m = new MemoryStore({ clock: () => new Date(at) })
  assert.equal(m.add({ ...input, scope: 'environment' }).scope, 'environment')
})

test('add rejects empty text', () => {
  assert.throws(() => new MemoryStore().add({ text: '  ', source: 'x' }), /required/)
})

test('add rejects empty source', () => {
  assert.throws(() => new MemoryStore().add({ text: 'x', source: '  ' }), /required/)
})

test('add rejects a note over the character cap', () => {
  const m = new MemoryStore({ maxChars: 10 })
  assert.throws(() => m.add({ text: 'x'.repeat(11), source: 'x' }), /too long/)
})

test('context includes source markers', () => {
  const m = new MemoryStore({ clock: () => new Date(at) })
  m.add(input)
  assert.match(m.context(), /prefers window seats \[owner message\]/)
})

test('correct preserves source and sets correctedAt', () => {
  const m = new MemoryStore({ clock: () => new Date(at) })
  const n = m.add(input)
  const c = m.correct(n.id, 'prefers aisle seats')
  assert.equal(c.text, 'prefers aisle seats')
  assert.equal(c.source, 'owner message')
  assert.equal(c.correctedAt, at)
})

test('correct rejects unknown and oversized text', () => {
  const m = new MemoryStore({ clock: () => new Date(at), maxChars: 10 })
  assert.throws(() => m.correct('nope', 'x'), /not found/)
  const n = m.add({ text: 'short', source: 'x' })
  assert.throws(() => m.correct(n.id, 'x'.repeat(11)), /invalid correction/)
})

test('forget removes the note', () => {
  const m = new MemoryStore({ clock: () => new Date(at) })
  const n = m.add(input)
  assert.equal(m.forget(n.id), true)
  assert.equal(m.get(n.id), undefined)
})

test('forget of unknown id returns false', () => {
  assert.equal(new MemoryStore().forget('nope'), false)
})

test('GET /memory lists notes', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/memory`)
    assert.deepEqual(await r.json(), [])
  })
})

test('POST /memory creates a note', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/memory`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...input, tier: 'owner' }) })
    const j = await r.json()
    assert.equal(r.status, 201)
    assert.equal(j.text, 'prefers window seats')
  })
})

test('POST /memory refuses a non-owner', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/memory`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...input, tier: 'stranger' }) })
    assert.equal(r.status, 403)
  })
})

test('POST /memory/item correct updates text', async () => {
  await withServer(async (url, memory) => {
    const n = memory.add(input)
    const r = await fetch(`${url}/memory/item`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: n.id, action: 'correct', text: 'prefers aisle seats', tier: 'owner' }) })
    const j = await r.json()
    assert.equal(j.text, 'prefers aisle seats')
    assert.equal(j.correctedAt, at)
  })
})

test('POST /memory/item forget removes text', async () => {
  await withServer(async (url, memory) => {
    const n = memory.add(input)
    const r = await fetch(`${url}/memory/item`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: n.id, action: 'forget', tier: 'owner' }) })
    assert.equal((await r.json()).forgotten, n.id)
    assert.equal(memory.list().length, 0)
  })
})

test('POST /memory/item rejects non-owner correction', async () => {
  await withServer(async (url, memory) => {
    const n = memory.add(input)
    const r = await fetch(`${url}/memory/item`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: n.id, action: 'correct', text: 'x', tier: 'friend' }) })
    assert.equal(r.status, 403)
  })
})

test('POST /memory/item rejects unknown id', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/memory/item`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'nope', action: 'correct', text: 'x', tier: 'owner' }) })
    assert.equal(r.status, 404)
  })
})

test('POST /memory/item rejects unknown action', async () => {
  await withServer(async (url, memory) => {
    const n = memory.add(input)
    const r = await fetch(`${url}/memory/item`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: n.id, action: 'delete', tier: 'owner' }) })
    assert.equal(r.status, 400)
  })
})

test('UI exposes a memory region', () => {
  const html = readFileSync('public/index.html', 'utf8')
  const js = readFileSync('public/app.js', 'utf8')
  assert.match(html, /id="memory"/)
  assert.match(js, /الذاكرة/)
})
