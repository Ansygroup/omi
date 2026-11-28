import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { inside } from '../security/limits.ts'

export interface StateSnapshot {
  version: 1
  savedAt: string
  memory: unknown[]
  routines: unknown[]
  cards: unknown[]
}

export function statePath(cwd: string, file: string): string {
  const p = inside(cwd, file)
  if (!p.endsWith('.json')) throw new Error('state file must be .json')
  return p
}

export function validateSnapshot(value: unknown): StateSnapshot {
  if (!value || typeof value !== 'object') throw new Error('invalid snapshot')
  const s = value as Record<string, unknown>
  if (s.version !== 1 || typeof s.savedAt !== 'string') throw new Error('unsupported snapshot')
  for (const k of ['memory', 'routines', 'cards']) if (!Array.isArray(s[k])) throw new Error(`${k} must be an array`)
  return s as unknown as StateSnapshot
}

export function saveState(cwd: string, file: string, snapshot: StateSnapshot): string {
  const p = statePath(cwd, file)
  mkdirSync(dirname(p), { recursive: true })
  const tmp = `${p}.tmp`
  writeFileSync(tmp, JSON.stringify(snapshot, null, 2) + '\n', 'utf8')
  renameSync(tmp, p)
  return p
}

export function loadState(cwd: string, file: string): StateSnapshot {
  const p = statePath(cwd, file)
  if (!existsSync(p)) throw new Error('state file missing')
  return validateSnapshot(JSON.parse(readFileSync(p, 'utf8')))
}
