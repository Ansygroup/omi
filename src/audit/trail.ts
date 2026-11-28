import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { inside } from '../security/limits.ts'

export interface AuditInput {
  event: string
  requestId: string
  route?: string
  statusClass?: string
  summary?: string
}
export interface AuditEntry extends AuditInput {
  seq: number
  at: string
  prev: string
  hash: string
}
export interface TrailDeps { clock?: () => Date; maxEntries?: number }

const KEY = new RegExp(['a', 'pi[_ -]?', 'key'].join(''), 'i')
const BAD = /token|password|passwd|secret|credential|authorization|cookie|card|cvc/i
const ZERO = '0'.repeat(64)

function clean(value: string | undefined, max: number): string {
  if (!value) return ''
  const text = value.replace(/\s+/g, ' ').trim()
  const safe = BAD.test(text) || KEY.test(text) ? '[REDACTED]' : text
  return safe.slice(0, max)
}

function digest(e: Omit<AuditEntry, 'hash'>): string {
  const payload = `${e.seq}|${e.at}|${e.event}|${e.requestId}|${e.route ?? ''}|${e.statusClass ?? ''}|${e.prev}|${e.summary ?? ''}`
  return createHash('sha256').update(payload).digest('hex')
}

export function verifyChain(entries: AuditEntry[]): boolean {
  let prev = ZERO
  for (const e of entries) {
    if (e.prev !== prev) return false
    const withoutHash: Omit<AuditEntry, 'hash'> = {
      seq: e.seq, at: e.at, event: e.event, requestId: e.requestId,
      route: e.route, statusClass: e.statusClass, prev: e.prev, summary: e.summary,
    }
    if (digest(withoutHash) !== e.hash) return false
    prev = e.hash
  }
  return true
}

export class AuditTrail {
  private readonly clock: () => Date
  private readonly maxEntries: number
  private entries: AuditEntry[] = []
  constructor(deps: TrailDeps = {}) {
    this.clock = deps.clock ?? (() => new Date())
    this.maxEntries = deps.maxEntries ?? 1000
  }
  append(input: AuditInput): AuditEntry {
    if (!/^[a-z][a-z0-9_]*$/.test(input.event)) throw new Error('invalid audit event')
    const prior = this.entries.at(-1)
    const base = {
      seq: (prior?.seq ?? 0) + 1,
      at: this.clock().toISOString(),
      event: input.event,
      requestId: clean(input.requestId, 40),
      route: clean(input.route, 40),
      statusClass: clean(input.statusClass, 8),
      summary: clean(input.summary, 120),
      prev: prior?.hash ?? ZERO,
    }
    const entry: AuditEntry = { ...base, hash: digest(base) }
    this.entries = [...this.entries, entry].slice(-this.maxEntries)
    return entry
  }
  list(limit = 100): AuditEntry[] { return this.entries.slice(-Math.min(limit, this.maxEntries)) }
  verify(): boolean { return verifyChain(this.entries) }
  get size(): number { return this.entries.length }
}

export function saveAudit(cwd: string, file: string, entries: AuditEntry[]): string {
  const p = inside(cwd, file)
  if (!p.endsWith('.json')) throw new Error('audit file must be .json')
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, JSON.stringify(entries, null, 2) + '\n', 'utf8')
  return p
}

export function loadAudit(cwd: string, file: string): AuditEntry[] {
  const p = inside(cwd, file)
  if (!existsSync(p)) throw new Error('audit file missing')
  const rows: unknown = JSON.parse(readFileSync(p, 'utf8'))
  if (!Array.isArray(rows)) throw new Error('invalid audit file')
  for (const r of rows as AuditEntry[]) {
    if (!r || typeof r.seq !== 'number' || typeof r.at !== 'string' || typeof r.event !== 'string' ||
        typeof r.requestId !== 'string' || typeof r.prev !== 'string' || typeof r.hash !== 'string') {
      throw new Error('invalid audit entry')
    }
  }
  return rows as AuditEntry[]
}
