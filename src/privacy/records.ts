import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { inside } from '../security/limits.ts'
import { MemoryStore, type Note } from '../memory/store.ts'

export interface DeletionReceipt {
  id: string
  at: string
  scope: 'memory'
  targetId: string
  reason: string
}
export interface PrivacyExport {
  generatedAt: string
  memory: Note[]
  receipts: DeletionReceipt[]
  counts: { memory: number; receipts: number }
}
export interface EraseSelector { ids?: string[]; source?: string }
export interface EraseResult { removed: string[]; receipts: DeletionReceipt[] }
export interface PrivacyDeps { clock?: () => Date; file?: string }

function receiptPath(cwd: string, file: string): string {
  const p = inside(cwd, file)
  if (!p.endsWith('.json')) throw new Error('receipt file must be .json')
  return p
}

export function loadReceipts(cwd: string, file: string): DeletionReceipt[] {
  const p = receiptPath(cwd, file)
  if (!existsSync(p)) return []
  const rows: unknown = JSON.parse(readFileSync(p, 'utf8'))
  if (!Array.isArray(rows)) throw new Error('invalid receipts')
  for (const r of rows as DeletionReceipt[]) {
    if (!r || typeof r.id !== 'string' || typeof r.at !== 'string' || r.scope !== 'memory' ||
        typeof r.targetId !== 'string' || typeof r.reason !== 'string') throw new Error('invalid receipt')
  }
  return rows as DeletionReceipt[]
}

export function saveReceipts(cwd: string, file: string, rows: DeletionReceipt[]): string {
  const p = receiptPath(cwd, file)
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, JSON.stringify(rows.slice(-1000), null, 2) + '\n', 'utf8')
  return p
}

export function exportPrivacy(memory: MemoryStore, rows: DeletionReceipt[], deps: PrivacyDeps = {}): PrivacyExport {
  const clock = deps.clock ?? (() => new Date())
  const notes = memory.list()
  return {
    generatedAt: clock().toISOString(),
    memory: notes,
    receipts: rows,
    counts: { memory: notes.length, receipts: rows.length },
  }
}

export function eraseNotes(memory: MemoryStore, selector: EraseSelector, existing: DeletionReceipt[], deps: PrivacyDeps = {}): EraseResult {
  const clock = deps.clock ?? (() => new Date())
  const ids = (selector.ids ?? []).filter(x => typeof x === 'string' && x.length > 0 && x.length <= 40).slice(0, 100)
  if (!ids.length && !selector.source) throw new Error('ids or source required')
  const targets = memory.list().filter(n =>
    (ids.length > 0 && ids.includes(n.id)) || (Boolean(selector.source) && n.source === selector.source))
  const removed: string[] = []
  const receipts: DeletionReceipt[] = []
  for (const n of targets) {
    if (memory.forget(n.id)) {
      removed.push(n.id)
      receipts.push({
        id: `del_${clock().getTime().toString(16)}_${n.id.slice(0, 8)}`,
        at: clock().toISOString(), scope: 'memory', targetId: n.id,
        reason: selector.source && !ids.includes(n.id) ? `source:${selector.source}` : 'owner-request',
      })
    }
  }
  return { removed, receipts: [...existing, ...receipts] }
}
