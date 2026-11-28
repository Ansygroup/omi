import { createHash } from 'node:crypto'

export interface RoutineInput { name: string; prompt: string; intervalMs: number }
export interface Routine extends RoutineInput {
  id: string
  createdAt: string
  nextAt: string
  enabled: boolean
  lastRunAt?: string
  runs: number
}
export interface SchedulerDeps { clock?: () => Date }

export class Scheduler {
  private readonly clock: () => Date
  private routines = new Map<string, Routine>()
  constructor(deps: SchedulerDeps = {}) { this.clock = deps.clock ?? (() => new Date()) }
  create(input: RoutineInput): Routine {
    if (!input.name.trim() || !input.prompt.trim()) throw new Error('name and prompt required')
    if (!Number.isFinite(input.intervalMs) || input.intervalMs <= 0) throw new Error('intervalMs must be positive')
    const now = this.clock().toISOString()
    const id = createHash('sha256').update(`${now}|${input.name}|${input.prompt}`).digest('hex').slice(0, 12)
    const r: Routine = { ...input, id, createdAt: now, nextAt: now, enabled: false, runs: 0 }
    this.routines.set(id, r)
    return r
  }
  list(): Routine[] { return [...this.routines.values()] }
  snapshot(): Routine[] { return this.list() }
  import(routines: unknown[]): void {
    const next = new Map<string, Routine>()
    for (const r of routines) {
      const v = r as Routine
      if (!v || typeof v.id !== 'string' || typeof v.name !== 'string' || typeof v.prompt !== 'string' || !Number.isFinite(v.intervalMs) || typeof v.nextAt !== 'string') throw new Error('invalid routine')
      next.set(v.id, v)
    }
    this.routines = next
  }
  get(id: string): Routine | undefined { return this.routines.get(id) }
  enable(id: string): Routine { return this.set(id, true) }
  disable(id: string): Routine { return this.set(id, false) }
  private set(id: string, enabled: boolean): Routine {
    const r = this.routines.get(id)
    if (!r) throw new Error('routine not found')
    const at = this.clock()
    const nextAt = enabled ? new Date(at.getTime() + r.intervalMs).toISOString() : at.toISOString()
    const next = { ...r, enabled, nextAt }
    this.routines.set(id, next)
    return next
  }
  due(): Routine[] {
    const now = this.clock().getTime()
    return this.list().filter(r => r.enabled && new Date(r.nextAt).getTime() <= now)
  }
  markRun(id: string): Routine {
    const r = this.routines.get(id)
    if (!r) throw new Error('routine not found')
    const now = this.clock()
    const next = { ...r, lastRunAt: now.toISOString(), nextAt: new Date(now.getTime() + r.intervalMs).toISOString(), runs: r.runs + 1 }
    this.routines.set(id, next)
    return next
  }
}
