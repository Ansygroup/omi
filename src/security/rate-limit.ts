export interface LimitResult { allowed: boolean; remaining: number; retryAfterMs: number }
export interface LimiterDeps { clock?: () => Date; max?: number; windowMs?: number; maxKeys?: number }

interface Bucket { start: number; count: number }

export class RateLimiter {
  private readonly clock: () => Date
  private readonly max: number
  private readonly windowMs: number
  private readonly maxKeys: number
  private buckets = new Map<string, Bucket>()
  constructor(deps: LimiterDeps = {}) {
    this.clock = deps.clock ?? (() => new Date())
    this.max = deps.max ?? 60
    this.windowMs = deps.windowMs ?? 60000
    this.maxKeys = deps.maxKeys ?? 500
  }
  private key(client: string, route: string): string {
    const c = client.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'local'
    const r = route.replace(/[^a-zA-Z0-9*/_-]/g, '').slice(0, 40) || '/other'
    return `${c}|${r}`
  }
  take(client: string, route: string): LimitResult {
    const k = this.key(client, route)
    const now = this.clock().getTime()
    const b = this.buckets.get(k)
    if (!b || now - b.start >= this.windowMs) {
      if (this.buckets.size >= this.maxKeys) {
        const oldest = [...this.buckets.entries()].sort((a, c) => a[1].start - c[1].start)[0]
        if (oldest) this.buckets.delete(oldest[0])
      }
      this.buckets.set(k, { start: now, count: 1 })
      return { allowed: true, remaining: this.max - 1, retryAfterMs: 0 }
    }
    if (b.count >= this.max) return { allowed: false, remaining: 0, retryAfterMs: Math.max(0, b.start + this.windowMs - now) }
    b.count += 1
    return { allowed: true, remaining: this.max - b.count, retryAfterMs: 0 }
  }
  reset(): void { this.buckets.clear() }
}
