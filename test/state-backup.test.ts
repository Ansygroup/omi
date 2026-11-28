import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { backupState, listBackups, readBackup, restoreBackup } from '../src/state/backup.ts'
import { saveState, loadState } from '../src/state/persist.ts'
import { run } from '../src/cli.ts'
import { startServer } from '../src/server/http.ts'
import { findRoute } from '../src/api/catalog.ts'

const at = '2026-11-28T00:00:00.000Z'
const clock = () => new Date(at)
const snap = (tag = '') => ({ version: 1 as const, savedAt: at, memory: [tag], routines: [], cards: [] })
function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'omi-backup-'))
  mkdirSync(join(dir, 'data'), { recursive: true })
  saveState(dir, 'data/state.json', snap())
  return dir
}
function cleanup(dir: string) { rmSync(dir, { recursive: true, force: true }) }
function cli(dir: string, argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd: dir, version: 'v26.4.0' })
  return { code, lines }
}

test('backup writes a generation with hash and byte count', () => {
  const dir = temp()
  try {
    const m = backupState(dir, 'data/state.json', 'data/backups', snap(), { clock })
    assert.equal(m.entries.length, 1)
    assert.equal(m.entries[0].generation, 1)
    assert.equal(m.entries[0].at, at)
    assert.match(m.entries[0].sha256, /^[0-9a-f]{64}$/)
    assert.ok(m.entries[0].bytes > 0)
  } finally { cleanup(dir) }
})

test('rotation keeps only the newest three generations', () => {
  const dir = temp()
  try {
    let m = listBackups(dir, 'data/backups')
    for (let i = 1; i <= 5; i++) m = backupState(dir, 'data/state.json', 'data/backups', snap(String(i)), { clock })
    assert.deepEqual(m.entries.map(e => e.generation), [3, 4, 5])
    const files = readFileSync(join(dir, 'data', 'backups', 'manifest.json'), 'utf8')
    assert.match(files, /state\.g5\.json/)
    assert.doesNotMatch(files, /state\.g2\.json/)
  } finally { cleanup(dir) }
})

test('readBackup validates the stored snapshot', () => {
  const dir = temp()
  try {
    backupState(dir, 'data/state.json', 'data/backups', snap('ok'), { clock })
    assert.deepEqual(readBackup(dir, 'data/backups', 1), snap('ok'))
  } finally { cleanup(dir) }
})

test('tampered backup is refused', () => {
  const dir = temp()
  try {
    backupState(dir, 'data/state.json', 'data/backups', snap(), { clock })
    const file = join(dir, 'data', 'backups', 'state.g1.json')
    writeFileSync(file, readFileSync(file, 'utf8') + '\n', 'utf8')
    assert.throws(() => readBackup(dir, 'data/backups', 1), /backup hash mismatch/)
  } finally { cleanup(dir) }
})

test('missing generation is refused', () => {
  const dir = temp()
  try {
    backupState(dir, 'data/state.json', 'data/backups', snap(), { clock })
    assert.throws(() => readBackup(dir, 'data/backups', 9), /generation missing/)
  } finally { cleanup(dir) }
})

test('traversal in backup directory is refused', () => {
  const dir = temp()
  try {
    assert.throws(() => backupState(dir, 'data/state.json', '../outside', snap(), { clock }), /outside project/)
  } finally { cleanup(dir) }
})

test('non-json source is refused', () => {
  const dir = temp()
  try {
    assert.throws(() => backupState(dir, 'data/state.txt', 'data/backups', snap(), { clock }), /must be .json/)
  } finally { cleanup(dir) }
})

test('restore writes a validated state file', () => {
  const dir = temp()
  try {
    backupState(dir, 'data/state.json', 'data/backups', snap('restored'), { clock })
    writeFileSync(join(dir, 'data', 'state.json'), '{}', 'utf8')
    const s = restoreBackup(dir, 'data/backups', 1, 'data/state.json')
    assert.deepEqual(s, snap('restored'))
    assert.deepEqual(loadState(dir, 'data/state.json'), snap('restored'))
  } finally { cleanup(dir) }
})

test('CLI backup, list and restore work', () => {
  const dir = temp()
  try {
    const b = cli(dir, ['state', 'backup', '--file', 'data/state.json', '--dir', 'data/backups'])
    assert.equal(b.code, 0)
    assert.match(b.lines.join('\n'), /generation=1/)
    const l = cli(dir, ['state', 'list', '--dir', 'data/backups'])
    assert.equal(l.code, 0)
    assert.match(l.lines.join('\n'), /generations=1/)
    const r = cli(dir, ['state', 'restore', '--generation', '1', '--file', 'data/state.json', '--dir', 'data/backups'])
    assert.equal(r.code, 0)
    assert.match(r.lines.join('\n'), /restored=1/)
  } finally { cleanup(dir) }
})

test('CLI refuses an invalid generation', () => {
  const dir = temp()
  try {
    const r = cli(dir, ['state', 'restore', '--generation', '0', '--dir', 'data/backups'])
    assert.equal(r.code, 1)
    assert.match(r.lines[0], /invalid --generation/)
  } finally { cleanup(dir) }
})

test('backup routes are in the catalog', () => {
  assert.ok(findRoute('GET', '/state/backups'))
  assert.ok(findRoute('POST', '/state/backup'))
  assert.ok(findRoute('POST', '/state/restore'))
})

test('server creates, lists and restores a backup', async () => {
  const dir = temp()
  const { server, port } = await startServer({ cwd: dir, port: 0, clock })
  try {
    const url = `http://127.0.0.1:${port}`
    const created = await fetch(`${url}/state/backup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    assert.equal(created.status, 200)
    assert.equal((await created.json()).latest, 1)
    const listed = await fetch(`${url}/state/backups`).then(r => r.json())
    assert.equal(listed.entries.length, 1)
    const restored = await fetch(`${url}/state/restore`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ generation: 1 }) })
    assert.equal(restored.status, 200)
    assert.equal((await restored.json()).restored, 1)
  } finally {
    await new Promise<void>(ok => server.close(() => ok()))
    cleanup(dir)
  }
})

test('server refuses an invalid generation', async () => {
  const dir = temp()
  const { server, port } = await startServer({ cwd: dir, port: 0, clock })
  try {
    const r = await fetch(`http://127.0.0.1:${port}/state/restore`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ generation: 0 }) })
    assert.equal(r.status, 400)
    assert.equal((await r.json()).error, 'invalid generation')
  } finally {
    await new Promise<void>(ok => server.close(() => ok()))
    cleanup(dir)
  }
})

test('server backup file exists after creation', async () => {
  const dir = temp()
  const { server, port } = await startServer({ cwd: dir, port: 0, clock })
  try {
    await fetch(`http://127.0.0.1:${port}/state/backup`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    assert.equal(existsSync(join(dir, 'data', 'backups', 'state.g1.json')), true)
  } finally {
    await new Promise<void>(ok => server.close(() => ok()))
    cleanup(dir)
  }
})
