import { MemoryStore } from '../memory/store.ts'
import type { DeletionReceipt } from './records.ts'

export const RETENTION = {
  memoryUserDays: 30,
  memoryEnvironmentDays: 7,
  receiptDays: 365,
  sweepDays: 365,
} as const

export interface RetentionSweep {
  at: string
  removedNotes: string[]
  expiredReceipts: string[]
  keptReceipts: DeletionReceipt[]
  sweepReceipt: DeletionReceipt
}

export function isExpired(at: string, now: Date, days: number): boolean {
  const then = Date.parse(at)
  if (!Number.isFinite(then)) return true
  return now.getTime() - then >= days * 24 * 60 * 60 * 1000
}

function noteTtl(scope: string): number {
  return scope === 'environment' ? RETENTION.memoryEnvironmentDays : RETENTION.memoryUserDays
}

export function sweepPrivacy(memory: MemoryStore, receipts: DeletionReceipt[], now: Date): RetentionSweep {
  const removedNotes: string[] = []
  for (const note of memory.list()) {
    if (isExpired(note.correctedAt ?? note.at, now, noteTtl(note.scope)) && memory.forget(note.id)) {
      removedNotes.push(note.id)
    }
  }
  const keptReceipts = receipts.filter(r => !isExpired(r.at, now, RETENTION.receiptDays))
  const expiredReceipts = receipts.filter(r => !keptReceipts.includes(r)).map(r => r.id)
  const at = now.toISOString()
  const sweepReceipt: DeletionReceipt = {
    id: `del_sweep_${now.getTime().toString(16)}`,
    at, scope: 'memory', targetId: `sweep:${at}`,
    reason: `retention-sweep notes=${removedNotes.length} receipts=${expiredReceipts.length}`,
  }
  return { at, removedNotes, expiredReceipts, keptReceipts: [...keptReceipts, sweepReceipt], sweepReceipt }
}
