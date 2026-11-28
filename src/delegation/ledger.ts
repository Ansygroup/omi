export type Phase = 'dispatch' | 'result' | 'review' | 'ci' | 'merge' | 'approval' | 'goal'
export const PHASES: Phase[] = ['dispatch', 'result', 'review', 'ci', 'merge', 'approval', 'goal']
export interface LedgerRow { goal: string; phase: Phase; actor: string; at: string; handle?: string }

export function append(rows: LedgerRow[], row: LedgerRow): LedgerRow[] {
  return [...rows, row]
}

export function hasEvidence(rows: LedgerRow[], goal: string, phase: Phase): boolean {
  return rows.some(r => r.goal === goal && r.phase === phase && Boolean(r.handle))
}

export function childDone(rows: LedgerRow[], goal: string, child: string): boolean {
  return rows.some(r => r.goal === goal && r.actor === child && r.phase === 'result' && Boolean(r.handle))
}

export function goalComplete(rows: LedgerRow[], goal: string): boolean {
  return hasEvidence(rows, goal, 'goal')
}

export function closeGoal(rows: LedgerRow[], goal: string, handle: string, at = new Date().toISOString()) {
  return append(rows, { goal, phase: 'goal', actor: 'parent', at, handle })
}
