import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, rmSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { statePath, validateSnapshot, saveState, loadState } from '../src/state/persist.ts'
import { MemoryStore } from '../src/memory/store.ts'
import { Scheduler } from '../src/scheduler/routine.ts'
import { ApprovalBroker } from '../src/approval/broker.ts'
import { startServer } from '../src/server/http.ts'

const cwd = process.cwd()
const file = 'test/fixtures/.tmp-state.json'
const stateBody = JSON.stringify({ file })
const path = join(cwd, file)

function cleanup() { if (existsSync(path)) rmSync(path) }

const snap = { version: 1 as const, savedAt: '2026-11-27T00:00:00.000Z', memory: [], routines: [], cards: [] }

test('statePath keeps a valid project path', () => {
  assert.equal(statePath(cwd, file), path)
})

test('statePath rejects traversal', () => {
  assert.throws(() => statePath(cwd, '../secret.json'), /outside project/)
})

test('statePath requires .json', () => {
  assert.throws(() => statePath(cwd, 'data/state.txt'), /must be .json/)
})

test('validateSnapshot accepts a valid snapshot', () => {
  assert.equal(validateSnapshot(snap).version, 1)
})

test('validateSnapshot rejects a wrong version', () => {
  assert.throws(() => validateSnapshot({ ...snap, version: 2 }), /unsupported/)
})

test('validateSnapshot rejects a non-array field', () => {
  assert.throws(() => validateSnapshot({ ...snap, memory: 'x' }), /memory must/)
})

test('saveState writes JSON with a newline', () => {
  cleanup()
  saveState(cwd, file, snap)
  assert.match(readFileSync(path, 'utf8'), /\n$/)
  cleanup()
})

test('loadState round-trips a snapshot', () => {
  cleanup()
  saveState(cwd, file, snap)
  assert.deepEqual(loadState(cwd, file), snap)
  cleanup()
})

test('loadState refuses a missing file', () => {
  cleanup()
  assert.throws(() => loadState(cwd, file), /missing/)
})

test('loadState refuses malformed JSON', () => {
  cleanup()
  mkdirSync(join(cwd, 'test/fixtures'), { recursive: true })
  writeFileSync(path, '{bad', 'utf8')
  assert.throws(() => loadState(cwd, file), /Unexpected token|JSON/)
  cleanup()
})

test('memory store imports a snapshot and rejects bad notes', () => {
  const m = new MemoryStore()
  const n = m.add({ text: 'prefers window', source: 'owner' })
  const copy = new MemoryStore()
  copy.import(m.snapshot())
  assert.equal(copy.get(n.id)?.text, 'prefers window')
  assert.throws(() => copy.import([{ id: 'x' }]), /invalid note/)
})

test('scheduler imports a snapshot and rejects bad routines', () => {
  const s = new Scheduler()
  const r = s.create({ name: 'watch', prompt: 'check', intervalMs: 1000 })
  const copy = new Scheduler()
  copy.import(s.snapshot())
  assert.equal(copy.get(r.id)?.name, 'watch')
  assert.throws(() => copy.import([{ id: 'x' }]), /invalid routine/)
})

test('broker imports a snapshot and rejects bad cards', () => {
  const b = new ApprovalBroker()
  const c = b.open({ actor: 'a', tier: 'friend', prompt: 'x', goal: 'g' })
  const copy = new ApprovalBroker()
  copy.import(b.snapshot())
  assert.equal(copy.get(c.id)?.status, 'pending')
  assert.throws(() => copy.import([{ id: 'x' }]), /invalid card/)
})

async function withServer(fn: (url: string) => Promise<void>) {
  const { server, port } = await startServer({ cwd, port: 0 })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('GET /state returns counts', async () => {
  await withServer(async url => {
    const j = await fetch(`${url}/state`).then(r => r.json())
    assert.equal(j.version, 1)
    assert.equal(typeof j.memory, 'number')
  })
})

test('POST /state/save writes a file and reports counts', async () => {
  cleanup()
  await withServer(async url => {
    const r = await fetch(`${url}/state/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: stateBody })
    const j = await r.json()
    assert.equal(r.status, 200)
    assert.match(j.saved, /state\.json$/)
  })
  cleanup()
})

test('POST /state/load restores saved state', async () => {
  cleanup()
  await withServer(async url => {
    await fetch(`${url}/memory`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'keep me', source: 'owner', tier: 'owner' }) })
    const saved = await fetch(`${url}/state/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: stateBody }).then(r => r.json())
    const r = await fetch(`${url}/state/load`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: stateBody })
    const j = await r.json()
    assert.equal(j.loaded, true)
    assert.equal(j.memory, 1)
    assert.equal(saved.memory, 1)
  })
  cleanup()
})

test('POST /state/save refuses traversal', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/state/save`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ file: '../secret.json' }) })
    assert.equal(r.status, 400)
  })
})

test('POST /state/load refuses a missing file', async () => {
  cleanup()
  await withServer(async url => {
    const r = await fetch(`${url}/state/load`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: stateBody })
    assert.equal(r.status, 400)
  })
})

test('state events are recorded', async () => {
  cleanup()
  await withServer(async url => {
    await fetch(`${url}/state/save`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: stateBody })
    const j = await fetch(`${url}/events`).then(r => r.json())
    assert.ok(j.some((e: any) => e.event === 'state_saved'))
  })
  cleanup()
})

test('UI exposes state controls', () => {
  const html = readFileSync('public/index.html', 'utf8')
  assert.match(html, /id="state-save"/)
  assert.match(html, /id="state-load"/)
})
