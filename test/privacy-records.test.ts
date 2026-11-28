import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MemoryStore } from '../src/memory/store.ts'
import { saveState, loadState } from '../src/state/persist.ts'
import { exportPrivacy, eraseNotes, saveReceipts, loadReceipts } from '../src/privacy/records.ts'
import { run } from '../src/cli.ts'
import { startServer } from '../src/server/http.ts'
import { findRoute } from '../src/api/catalog.ts'

const at = '2026-11-28T00:00:00.000Z'
const clock = () => new Date(at)
const receiptsFile = 'data/privacy-receipts.json'
function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'omi-privacy-'))
  saveState(dir, 'data/state.json', { version: 1, savedAt: at, memory: [], routines: [], cards: [] })
  return dir
}
function cleanup(dir: string) { rmSync(dir, { recursive: true, force: true }) }
function store() {
  const s = new MemoryStore({ clock })
  s.add({ text: 'prefers window', source: 'owner' })
  s.add({ text: 'server is linux', source: 'environment' })
  return s
}
function cli(dir: string, argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd: dir, version: 'v26.4.0' })
  return { code, lines }
}

test('export returns notes and counts', () => {
  const e = exportPrivacy(store(), [], { clock })
  assert.equal(e.counts.memory, 2)
  assert.equal(e.counts.receipts, 0)
  assert.equal(e.generatedAt, at)
})

test('erase by id removes only the selected note', () => {
  const s = store()
  const id = s.list()[0].id
  const r = eraseNotes(s, { ids: [id] }, [], { clock })
  assert.deepEqual(r.removed, [id])
  assert.equal(s.list().length, 1)
  assert.equal(r.receipts[0].targetId, id)
})

test('erase by source removes matching notes', () => {
  const s = store()
  const r = eraseNotes(s, { source: 'owner' }, [], { clock })
  assert.equal(r.removed.length, 1)
  assert.equal(s.list()[0].source, 'environment')
  assert.match(r.receipts[0].reason, /source:owner/)
})

test('erase requires a selector', () => {
  assert.throws(() => eraseNotes(store(), {}, [], { clock }), /ids or source required/)
})

test('receipts round-trip through a local file', () => {
  const dir = temp()
  try {
    const r = eraseNotes(store(), { source: 'owner' }, [], { clock })
    saveReceipts(dir, receiptsFile, r.receipts)
    assert.deepEqual(loadReceipts(dir, receiptsFile), r.receipts)
  } finally { cleanup(dir) }
})

test('receipts are bounded on save', () => {
  const dir = temp()
  try {
    const rows = Array.from({ length: 1005 }, (_, i) => ({ id: `del_${i}`, at, scope: 'memory' as const,
      targetId: `n${i}`, reason: 'owner-request' }))
    saveReceipts(dir, receiptsFile, rows)
    assert.equal(loadReceipts(dir, receiptsFile).length, 1000)
  } finally { cleanup(dir) }
})

test('receipt file refuses traversal and non-json', () => {
  const dir = temp()
  try {
    assert.throws(() => saveReceipts(dir, '../r.json', []), /outside project/)
    assert.throws(() => saveReceipts(dir, 'data/r.txt', []), /must be .json/)
  } finally { cleanup(dir) }
})

test('CLI export prints parsed data', () => {
  const dir = temp()
  try {
    const s = store()
    saveState(dir, 'data/state.json', { version: 1, savedAt: at, memory: s.snapshot(), routines: [], cards: [] })
    const r = cli(dir, ['privacy', 'export', '--file', 'data/state.json', '--receipts', receiptsFile])
    assert.equal(r.code, 0)
    assert.equal(JSON.parse(r.lines[0]).counts.memory, 2)
  } finally { cleanup(dir) }
})

test('CLI erase writes state and receipts', () => {
  const dir = temp()
  try {
    const s = store()
    const id = s.list()[0].id
    saveState(dir, 'data/state.json', { version: 1, savedAt: at, memory: s.snapshot(), routines: [], cards: [] })
    const r = cli(dir, ['privacy', 'erase', '--file', 'data/state.json', '--receipts', receiptsFile, '--ids', id])
    assert.equal(r.code, 0)
    assert.match(r.lines.join('\n'), /removed=1/)
    assert.equal(loadState(dir, 'data/state.json').memory.length, 1)
    assert.equal(loadReceipts(dir, receiptsFile).length, 1)
  } finally { cleanup(dir) }
})

test('privacy routes are in the catalog', () => {
  assert.ok(findRoute('POST', '/privacy/export'))
  assert.ok(findRoute('POST', '/privacy/erase'))
})

async function withServer(fn: (url: string) => Promise<void>) {
  const dir = temp()
  const memory = store()
  const { server, port } = await startServer({ cwd: dir, port: 0, clock, memory })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())); cleanup(dir) }
}

const post = (url: string, body: unknown) => fetch(url, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
})

test('server export refuses non-owner', async () => {
  await withServer(async url => {
    const r = await post(`${url}/privacy/export`, { tier: 'stranger' })
    assert.equal(r.status, 403)
  })
})

test('server export returns owner data', async () => {
  await withServer(async url => {
    const r = await post(`${url}/privacy/export`, { tier: 'owner' })
    assert.equal(r.status, 200)
    assert.equal((await r.json()).counts.memory, 2)
  })
})

test('server erase removes notes and persists receipts', async () => {
  await withServer(async url => {
    const before = await post(`${url}/privacy/export`, { tier: 'owner' }).then(r => r.json())
    const r = await post(`${url}/privacy/erase`, { tier: 'owner', ids: [before.memory[0].id] })
    assert.equal(r.status, 200)
    assert.equal((await r.json()).removed.length, 1)
    const after = await post(`${url}/privacy/export`, { tier: 'owner' }).then(r => r.json())
    assert.equal(after.counts.memory, 1)
    assert.equal(after.counts.receipts, 1)
  })
})

test('server erase refuses non-owner', async () => {
  await withServer(async url => {
    const r = await post(`${url}/privacy/erase`, { tier: 'friend', source: 'owner' })
    assert.equal(r.status, 403)
  })
})
