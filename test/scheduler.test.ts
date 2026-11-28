import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Scheduler } from '../src/scheduler/routine.ts'
import { startServer } from '../src/server/http.ts'
import { readFileSync } from 'node:fs'

const at = '2026-11-27T00:00:00.000Z'
const input = { name: 'price watch', prompt: 'check the price', intervalMs: 60000 }

async function withClock(fn: (url: string, now: { v: string }) => Promise<void>) {
  const now = { v: at }
  const clock = () => new Date(now.v)
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0, clock })
  try { await fn(`http://127.0.0.1:${port}`, now) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('routine is created paused', () => {
  const s = new Scheduler({ clock: () => new Date(at) })
  const r = s.create(input)
  assert.equal(r.enabled, false)
  assert.equal(r.runs, 0)
  assert.equal(r.nextAt, at)
})

test('routine id is deterministic and short', () => {
  const s = new Scheduler({ clock: () => new Date(at) })
  const a = s.create(input)
  const b = new Scheduler({ clock: () => new Date(at) }).create(input)
  assert.equal(a.id, b.id)
  assert.match(a.id, /^[0-9a-f]{12}$/)
})

test('create rejects an empty name', () => {
  assert.throws(() => new Scheduler().create({ ...input, name: '   ' }), /name and prompt/)
})

test('create rejects a non-positive interval', () => {
  assert.throws(() => new Scheduler().create({ ...input, intervalMs: 0 }), /intervalMs/)
})

test('enable sets enabled and schedules the first run after the interval', () => {
  let now = at
  const s = new Scheduler({ clock: () => new Date(now) })
  const r = s.create(input)
  now = new Date(new Date(at).getTime() + 1000).toISOString()
  const e = s.enable(r.id)
  assert.equal(e.enabled, true)
  assert.equal(e.nextAt, new Date(new Date(now).getTime() + input.intervalMs).toISOString())
})

test('disable sets enabled false', () => {
  const s = new Scheduler({ clock: () => new Date(at) })
  const r = s.create(input)
  s.enable(r.id)
  assert.equal(s.disable(r.id).enabled, false)
})

test('due list is empty while paused', () => {
  const s = new Scheduler({ clock: () => new Date(at) })
  s.create(input)
  assert.equal(s.due().length, 0)
})

test('due list contains an enabled routine after the interval', () => {
  const start = new Date(at).getTime()
  let now = at
  const s = new Scheduler({ clock: () => new Date(now) })
  const r = s.create(input)
  s.enable(r.id)
  now = new Date(start + input.intervalMs).toISOString()
  assert.equal(s.due().length, 1)
})

test('due list is empty before the interval', () => {
  const start = new Date(at).getTime()
  let now = at
  const s = new Scheduler({ clock: () => new Date(now) })
  const r = s.create(input)
  s.enable(r.id)
  now = new Date(start + 1000).toISOString()
  assert.equal(s.due().length, 0)
})

test('due list becomes non-empty at the interval', () => {
  const start = new Date(at).getTime()
  let now = at
  const s = new Scheduler({ clock: () => new Date(now) })
  const r = s.create(input)
  s.enable(r.id)
  now = new Date(start + 60000).toISOString()
  assert.equal(s.due().some(x => x.id === r.id), true)
})

test('markRun advances nextAt and increments runs', () => {
  let now = at
  const s = new Scheduler({ clock: () => new Date(now) })
  const r = s.create(input)
  s.enable(r.id)
  now = new Date(new Date(at).getTime() + 60000).toISOString()
  const done = s.markRun(r.id)
  assert.equal(done.runs, 1)
  assert.equal(done.lastRunAt, now)
  assert.equal(done.nextAt, new Date(new Date(now).getTime() + 60000).toISOString())
})

test('unknown routine decisions throw', () => {
  const s = new Scheduler()
  assert.throws(() => s.enable('nope'), /not found/)
  assert.throws(() => s.markRun('nope'), /not found/)
})

test('POST /routines creates a paused routine', async () => {
  await withClock(async url => {
    const r = await fetch(`${url}/routines`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input) })
    const j = await r.json()
    assert.equal(r.status, 201)
    assert.equal(j.enabled, false)
  })
})

test('GET /routines lists routines', async () => {
  await withClock(async url => {
    await fetch(`${url}/routines`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input) })
    const j = await fetch(`${url}/routines`).then(r => r.json())
    assert.equal(j.length, 1)
    assert.equal(j[0].enabled, false)
  })
})

test('POST /routine enable activates a routine', async () => {
  await withClock(async url => {
    const c = await fetch(`${url}/routines`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input) }).then(r => r.json())
    const r = await fetch(`${url}/routine`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: c.id, action: 'enable' }) }).then(r => r.json())
    assert.equal(r.enabled, true)
  })
})

test('POST /routine run refuses a paused routine', async () => {
  await withClock(async url => {
    const c = await fetch(`${url}/routines`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input) }).then(r => r.json())
    const res = await fetch(`${url}/routine`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: c.id, action: 'run' }) })
    assert.equal(res.status, 409)
    assert.match((await res.json()).error, /paused/)
  })
})

test('POST /routine run produces five evidence rows when due', async () => {
  await withClock(async (url, now) => {
    const c = await fetch(`${url}/routines`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input) }).then(r => r.json())
    await fetch(`${url}/routine`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: c.id, action: 'enable' }) })
    now.v = new Date(new Date(at).getTime() + input.intervalMs).toISOString()
    const r = await fetch(`${url}/routine`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: c.id, action: 'run' }) })
    const j = await r.json()
    assert.equal(j.status, 'closed')
    assert.equal(j.rows.length, 5)
    assert.equal(j.runs, 1)
  })
})

test('POST /routine rejects an unknown id', async () => {
  await withClock(async url => {
    const res = await fetch(`${url}/routine`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'nope', action: 'run' }) })
    assert.equal(res.status, 404)
  })
})

test('POST /routine rejects an unknown action', async () => {
  await withClock(async url => {
    const c = await fetch(`${url}/routines`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input) }).then(r => r.json())
    const res = await fetch(`${url}/routine`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: c.id, action: 'delete' }) })
    assert.equal(res.status, 400)
  })
})

test('UI exposes a routines region', () => {
  const html = readFileSync('public/index.html', 'utf8')
  const js = readFileSync('public/app.js', 'utf8')
  assert.match(html, /id="routines"/)
  assert.match(js, /موقوفة افتراضيًا/)
})
