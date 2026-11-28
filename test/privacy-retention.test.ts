import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { RETENTION, isExpired, sweepPrivacy } from '../src/privacy/retention.ts'
import { MemoryStore } from '../src/memory/store.ts'
import { saveState, loadState } from '../src/state/persist.ts'
import { loadReceipts } from '../src/privacy/records.ts'
import { run } from '../src/cli.ts'
import { startServer } from '../src/server/http.ts'
import { findRoute } from '../src/api/catalog.ts'

const now = new Date('2026-11-28T00:00:00.000Z')
const DAY = 86400000
const receiptsFile = 'data/privacy-receipts.json'
function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'omi-retention-'))
  saveState(dir, 'data/state.json', { version: 1, savedAt: now.toISOString(), memory: [], routines: [], cards: [] })
  return dir
}
function cleanup(dir: string) { rmSync(dir, { recursive: true, force: true }) }
function store(at: Date, scope: 'user' | 'environment' = 'user') {
  const s = new MemoryStore({ clock: () => at })
  s.add({ text: `${scope} note`, source: 'owner', scope })
  return s
}
function cli(dir: string, argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd: dir, version: 'v26.4.0' })
  return { code, lines }
}

test('policy values are explicit', () => {
  assert.equal(RETENTION.memoryUserDays, 30)
  assert.equal(RETENTION.memoryEnvironmentDays, 7)
  assert.equal(RETENTION.receiptDays, 365)
})

test('isExpired respects the boundary', () => {
  assert.equal(isExpired(new Date(now.getTime() - 30 * DAY).toISOString(), now, 30), true)
  assert.equal(isExpired(new Date(now.getTime() - 29 * DAY).toISOString(), now, 30), false)
})

test('invalid timestamps fail closed as expired', () => {
  assert.equal(isExpired('not-a-date', now, 30), true)
})

test('user notes expire after 30 days', () => {
  const s = store(new Date(now.getTime() - 31 * DAY))
  const ids = s.list().map(n => n.id)
  const r = sweepPrivacy(s, [], now)
  assert.deepEqual(r.removedNotes, ids)
  assert.equal(s.list().length, 0)
})

test('recent user notes are kept', () => {
  const s = store(new Date(now.getTime() - 29 * DAY))
  const r = sweepPrivacy(s, [], now)
  assert.equal(r.removedNotes.length, 0)
  assert.equal(s.list().length, 1)
})

test('environment notes expire after 7 days', () => {
  const s = store(new Date(now.getTime() - 8 * DAY), 'environment')
  assert.equal(sweepPrivacy(s, [], now).removedNotes.length, 1)
  const fresh = store(new Date(now.getTime() - 6 * DAY), 'environment')
  assert.equal(sweepPrivacy(fresh, [], now).removedNotes.length, 0)
})

test('correction resets the retention clock', () => {
  const s = store(new Date(now.getTime() - 31 * DAY))
  const id = s.list()[0].id
  s.correct(id, 'fresh note')
  // correct() uses the store clock from creation; simulate a fresh correctedAt by importing.
  s.import([{ ...s.list()[0], correctedAt: now.toISOString() }])
  assert.equal(sweepPrivacy(s, [], now).removedNotes.length, 0)
})

test('expired receipts are dropped and one sweep receipt is appended', () => {
  const old = { id: 'del_old', at: new Date(now.getTime() - 366 * DAY).toISOString(),
    scope: 'memory' as const, targetId: 'x', reason: 'owner-request' }
  const fresh = { ...old, id: 'del_fresh', at: now.toISOString() }
  const r = sweepPrivacy(new MemoryStore({ clock: () => now }), [old, fresh], now)
  assert.deepEqual(r.expiredReceipts, ['del_old'])
  assert.equal(r.keptReceipts.length, 2)
  assert.equal(r.sweepReceipt.reason.includes('retention-sweep'), true)
})

test('CLI sweep writes state and receipts', () => {
  const dir = temp()
  try {
    const s = store(new Date(now.getTime() - 31 * DAY))
    saveState(dir, 'data/state.json', { version: 1, savedAt: now.toISOString(), memory: s.snapshot(), routines: [], cards: [] })
    const r = cli(dir, ['privacy', 'sweep', '--file', 'data/state.json', '--receipts', receiptsFile])
    assert.equal(r.code, 0)
    const out = r.lines.join('\n')
    assert.match(out, /removedNotes=1/)
    assert.match(out, /policy=user:30d environment:7d receipts:365d/)
    assert.equal(loadState(dir, 'data/state.json').memory.length, 0)
    assert.equal(loadReceipts(dir, receiptsFile).length, 1)
  } finally { cleanup(dir) }
})

test('sweep route is in the catalog', () => {
  assert.ok(findRoute('POST', '/privacy/sweep'))
})

async function withServer(fn: (url: string) => Promise<void>) {
  const dir = temp()
  const memory = store(new Date(now.getTime() - 31 * DAY))
  const { server, port } = await startServer({ cwd: dir, port: 0, clock: () => now, memory })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())); cleanup(dir) }
}

const post = (url: string, body: unknown) => fetch(url, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
})

test('server sweep requires owner', async () => {
  await withServer(async url => {
    assert.equal((await post(`${url}/privacy/sweep`, { tier: 'stranger' })).status, 403)
  })
})

test('server sweep removes expired notes and keeps a receipt', async () => {
  await withServer(async url => {
    const r = await post(`${url}/privacy/sweep`, { tier: 'owner' })
    assert.equal(r.status, 200)
    const j = await r.json()
    assert.equal(j.removedNotes.length, 1)
    assert.equal(j.receipts, 1)
    const e = await post(`${url}/privacy/export`, { tier: 'owner' }).then(x => x.json())
    assert.equal(e.counts.memory, 0)
  })
})
