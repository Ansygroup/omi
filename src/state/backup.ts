import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { inside } from '../security/limits.ts'
import { loadState, saveState, statePath, validateSnapshot, type StateSnapshot } from './persist.ts'

export interface BackupEntry { generation: number; at: string; file: string; sha256: string; bytes: number }
export interface BackupManifest { version: 1; source: string; max: number; entries: BackupEntry[] }
export interface BackupDeps { clock?: () => Date; max?: number }

function sha256(body: string): string {
  return createHash('sha256').update(body, 'utf8').digest('hex')
}

function manifestPath(cwd: string, dir: string): string {
  const base = inside(cwd, dir)
  return join(base, 'manifest.json')
}

function emptyManifest(source: string, max: number): BackupManifest {
  return { version: 1, source, max, entries: [] }
}

export function listBackups(cwd: string, dir: string): BackupManifest {
  const p = manifestPath(cwd, dir)
  if (!existsSync(p)) return emptyManifest('', 3)
  const m: unknown = JSON.parse(readFileSync(p, 'utf8'))
  if (!m || typeof m !== 'object') throw new Error('invalid backup manifest')
  const x = m as BackupManifest
  if (x.version !== 1 || !Array.isArray(x.entries) || typeof x.max !== 'number' || typeof x.source !== 'string') {
    throw new Error('invalid backup manifest')
  }
  for (const e of x.entries) {
    if (!e || typeof e.generation !== 'number' || typeof e.at !== 'string' ||
        typeof e.file !== 'string' || typeof e.sha256 !== 'string' || typeof e.bytes !== 'number') {
      throw new Error('invalid backup entry')
    }
  }
  return x
}

function writeJsonAtomic(path: string, body: string): void {
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.tmp`
  writeFileSync(tmp, body, 'utf8')
  renameSync(tmp, path)
}

export function backupState(cwd: string, source: string, dir: string, snapshot: StateSnapshot, deps: BackupDeps = {}): BackupManifest {
  const max = Math.max(1, Math.min(10, deps.max ?? 3))
  const clock = deps.clock ?? (() => new Date())
  const base = inside(cwd, dir)
  statePath(cwd, source)
  const prior = existsSync(manifestPath(cwd, dir)) ? listBackups(cwd, dir) : emptyManifest(source, max)
  const generation = (prior.entries.at(-1)?.generation ?? 0) + 1
  const name = `state.g${generation}.json`
  const file = join(base, name)
  const body = JSON.stringify(validateSnapshot(snapshot), null, 2) + '\n'
  const entry: BackupEntry = {
    generation, at: clock().toISOString(), file: name,
    sha256: sha256(body), bytes: Buffer.byteLength(body, 'utf8'),
  }
  writeJsonAtomic(file, body)
  const entries = [...prior.entries, entry].slice(-max)
  const manifest: BackupManifest = { version: 1, source, max, entries }
  writeJsonAtomic(manifestPath(cwd, dir), JSON.stringify(manifest, null, 2) + '\n')
  for (const nameOnDisk of readdirSync(base).filter(n => /^state\.g\d+\.json$/.test(n))) {
    if (!entries.some(e => e.file === nameOnDisk)) unlinkSync(join(base, nameOnDisk))
  }
  return manifest
}

export function readBackup(cwd: string, dir: string, generation: number): StateSnapshot {
  const m = listBackups(cwd, dir)
  const e = m.entries.find(x => x.generation === generation)
  if (!e) throw new Error('backup generation missing')
  const path = inside(cwd, join(dir, e.file))
  const body = readFileSync(path, 'utf8')
  if (sha256(body) !== e.sha256 || Buffer.byteLength(body, 'utf8') !== e.bytes) throw new Error('backup hash mismatch')
  return validateSnapshot(JSON.parse(body))
}

export function restoreBackup(cwd: string, dir: string, generation: number, target: string): StateSnapshot {
  const snap = readBackup(cwd, dir, generation)
  saveState(cwd, target, snap)
  return loadState(cwd, target)
}
