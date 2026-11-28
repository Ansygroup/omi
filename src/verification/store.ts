import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { PHASES, type LedgerRow, type Phase } from '../delegation/ledger.ts'

export function saveLedger(path: string, rows: LedgerRow[]): void {
  writeFileSync(path, JSON.stringify(rows, null, 2) + '\n', 'utf8')
}

export function loadLedger(path: string): LedgerRow[] {
  if (!existsSync(path)) return []
  const rows: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!Array.isArray(rows) || !rows.every(r =>
    r && typeof r === 'object' &&
    typeof (r as LedgerRow).goal === 'string' &&
    PHASES.includes((r as LedgerRow).phase as Phase) &&
    typeof (r as LedgerRow).actor === 'string' &&
    typeof (r as LedgerRow).at === 'string' &&
    ((r as LedgerRow).handle === undefined || typeof (r as LedgerRow).handle === 'string'))) {
    throw new Error('invalid ledger file')
  }
  return rows as LedgerRow[]
}
