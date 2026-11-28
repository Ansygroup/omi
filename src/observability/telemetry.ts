import { randomUUID } from 'node:crypto'

export type Level = 'debug' | 'info' | 'warn' | 'error'
export interface TelemetryEvent {
  event: string
  level: Level
  at: string
  requestId: string
  route?: string
  statusClass?: string
  durationMs?: number
  fields?: Record<string, string | number | boolean | null>
}
export interface TelemetryDeps { clock?: () => Date; maxEvents?: number; maxSamples?: number }

const KEY = new RegExp(['a', 'pi[_ -]?', 'key'].join(''), 'i')
const SECRET = /token|password|passwd|secret|credential|authorization|cookie|card|cvc/i

export function requestIdFrom(raw: unknown): string {
  return typeof raw === 'string' && /^[a-f0-9-]{12,64}$/i.test(raw) ? raw : randomUUID().replace(/-/g, '').slice(0, 16)
}

export function statusClass(code: number): string { return `${Math.floor(code / 100)}xx` }

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))
  return sorted[i]
}

function redactFields(fields: Record<string, string | number | boolean | null>): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {}
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === 'string') out[k] = (SECRET.test(k) || KEY.test(k) || SECRET.test(v) || KEY.test(v)) ? '[REDACTED]' : v.slice(0, 120)
    else out[k] = v
  }
  return out
}

export class Telemetry {
  private readonly clock: () => Date
  private readonly maxEvents: number
  private readonly maxSamples: number
  private events: TelemetryEvent[] = []
  private durations = new Map<string, number[]>()
  constructor(deps: TelemetryDeps = {}) {
    this.clock = deps.clock ?? (() => new Date())
    this.maxEvents = deps.maxEvents ?? 500
    this.maxSamples = deps.maxSamples ?? 1000
  }
  record(input: Omit<TelemetryEvent, 'at'>): TelemetryEvent {
    if (!/^[a-z][a-z0-9_]*$/.test(input.event)) throw new Error('invalid event name')
    if (input.route && !/^\/[a-z0-9*_/-]*$/i.test(input.route)) throw new Error('invalid route label')
    const e: TelemetryEvent = { ...input, at: this.clock().toISOString(), fields: input.fields ? redactFields(input.fields) : undefined }
    this.events = [...this.events, e].slice(-this.maxEvents)
    if (e.statusClass && typeof e.durationMs === 'number' && e.route) {
      const list = [...(this.durations.get(e.route) ?? []), e.durationMs].slice(-this.maxSamples)
      this.durations.set(e.route, list)
    }
    return e
  }
  list(limit = 100): TelemetryEvent[] { return this.events.slice(-Math.min(limit, this.maxEvents)) }
  metrics() {
    const byRoute: Record<string, { requests: number; errors: number; p50: number; p95: number; p99: number }> = {}
    for (const [route, samples] of this.durations) {
      const requests = samples.length
      const errors = this.events.filter(e => e.route === route && e.statusClass === '5xx').length
      byRoute[route] = { requests, errors, p50: percentile(samples, 50), p95: percentile(samples, 95), p99: percentile(samples, 99) }
    }
    const all = [...this.durations.values()].flat()
    return {
      requests: all.length,
      errors: this.events.filter(e => e.statusClass === '5xx').length,
      latency: { p50: percentile(all, 50), p95: percentile(all, 95), p99: percentile(all, 99) },
      byRoute,
      events: this.events.length,
    }
  }
}
