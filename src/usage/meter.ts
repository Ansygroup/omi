export interface UsageEvent { goal: string; actor: string; at: string; units: number }
export interface UsageCap { maxUnits: number }
export interface MeterResult { allowed: boolean; reason: string; used: number }

export class UsageMeter {
  private events: UsageEvent[] = []
  private readonly cap: UsageCap
  constructor(cap: UsageCap) { this.cap = cap }
  get used(): number { return this.events.reduce((n, e) => n + e.units, 0) }
  get count(): number { return this.events.length }
  peek(units: number): MeterResult {
    if (!Number.isFinite(units) || units < 0) return { allowed: false, reason: 'invalid units', used: this.used }
    if (this.used + units > this.cap.maxUnits) return { allowed: false, reason: 'usage cap reached', used: this.used }
    return { allowed: true, reason: 'ok', used: this.used + units }
  }
  record(e: UsageEvent): MeterResult {
    const check = this.peek(e.units)
    if (!check.allowed) return check
    this.events = [...this.events, e]
    return { allowed: true, reason: 'recorded', used: this.used }
  }
  list(): UsageEvent[] { return [...this.events] }
}
