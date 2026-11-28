import { createHash } from 'node:crypto'
import { append, closeGoal, type LedgerRow, type Phase } from '../delegation/ledger.ts'
import { gate } from '../verification/evidence.ts'
import { guardTool } from '../policy/guard.ts'
import type { Action, Grant, Tier } from '../policy/tiers.ts'
import { markUntrusted, type UntrustedData } from '../trust/untrusted.ts'
import { UsageMeter, type MeterResult } from '../usage/meter.ts'

export interface EngineRequest { prompt: string; actor: string; tier: Tier; skill?: string; at?: string }
export interface EngineResult { reply: string; skill: string; at: string; calls: number }
export interface AgentEngine { run(req: EngineRequest): Promise<EngineResult> }

export class FakeEngine implements AgentEngine {
  private count = 0
  private readonly clock: () => Date
  constructor(clock: () => Date = () => new Date()) { this.clock = clock }
  get calls(): number { return this.count }
  async run(req: EngineRequest): Promise<EngineResult> {
    if (!req.prompt.trim()) throw new Error('empty prompt')
    this.count += 1
    const at = req.at ?? this.clock().toISOString()
    const digest = createHash('sha256').update(`${req.prompt}|${req.skill ?? ''}|${at}`).digest('hex').slice(0, 12)
    return { reply: `handled:${digest}`, skill: req.skill ?? 'none', at, calls: this.count }
  }
}

export interface CycleRequest extends EngineRequest { goal: string }
export interface CycleDeps { engine: AgentEngine; grants?: Grant[]; now?: Date; minTier?: Tier; meter?: UsageMeter; units?: number }
export interface CycleResult {
  goal: string
  status: 'closed' | 'denied'
  reply?: string
  skill?: string
  rows: LedgerRow[]
  releaseOk: boolean
  data?: UntrustedData
  usage?: MeterResult
  reason?: string
}

const RELEASE_PHASES: Phase[] = ['dispatch', 'result', 'review', 'ci', 'merge']

export async function runCycle(req: CycleRequest, deps: CycleDeps): Promise<CycleResult> {
  const now = deps.now ?? new Date()
  const action: Action = {
    verb: 'message', scope: req.skill ?? 'general', actor: req.actor,
    actorTier: req.tier, minTier: deps.minTier ?? 'friend',
  }
  const decision = guardTool(action, deps.grants ?? [], now)
  if (!decision.allowed) {
    return { goal: req.goal, status: 'denied', rows: [], releaseOk: false, reason: decision.reason }
  }
  let usage: MeterResult | undefined
  if (deps.meter) {
    usage = deps.meter.peek(deps.units ?? 1)
    if (!usage.allowed) {
      return { goal: req.goal, status: 'denied', rows: [], releaseOk: false, usage, reason: usage.reason }
    }
  }
  const out = await deps.engine.run(req)
  if (deps.meter) {
    usage = deps.meter.record({ goal: req.goal, actor: req.actor, at: out.at, units: deps.units ?? 1 })
  }
  const base = `${req.goal}:${out.at}`
  let rows: LedgerRow[] = []
  for (const [i, phase] of RELEASE_PHASES.entries()) {
    rows = append(rows, {
      goal: req.goal, phase, actor: i === 0 ? 'harness' : req.actor,
      at: out.at, handle: `${base}:${phase}`,
    })
  }
  const releaseOk = gate('release', rows)
  rows = closeGoal(rows, req.goal, `${base}:goal`, out.at)
  return { goal: req.goal, status: 'closed', reply: out.reply, skill: out.skill, rows, releaseOk,
    data: markUntrusted(out.reply, 'fake-engine'), usage }
}
