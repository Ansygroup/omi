import type { LedgerRow, Phase } from '../delegation/ledger.ts'

const REQUIRED: Record<string, Phase[]> = {
  release: ['dispatch', 'result', 'review', 'ci', 'merge'],
  'server-change': ['dispatch', 'result', 'ci'],
  'agent-action': ['dispatch', 'result', 'approval'],
}

export function gate(claim: string, rows: LedgerRow[]): boolean {
  if (!(claim in REQUIRED)) return false // fail closed on unknown claims
  const needed = REQUIRED[claim]
  return needed.every(p => rows.some(r => r.phase === p && Boolean(r.handle)))
}

export function testedOnly(commands: { command: string; observed: boolean }[]): string[] {
  return commands.filter(c => c.observed).map(c => c.command)
}
