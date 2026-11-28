import { sign, route, type Envelope, type Transport, type Notifier } from './envelope.ts'
import { TIERS, type Tier, type Grant } from '../policy/tiers.ts'
import { markUntrusted, type UntrustedData } from '../trust/untrusted.ts'

export const LOCAL_DEMO_KEY = 'omi-local-demo-key' // not a secret; in-process only
export interface Bot { id: string; tier: Tier }
export interface SendOptions { grants?: Grant[]; expectedTo?: string; minTier?: Tier }
export interface BotMessageResult { delivered: boolean; reason: string; notice?: string; data?: UntrustedData }

export class BotNetwork {
  private bots = new Map<string, Bot>()
  private delivered: Envelope[] = []
  private notices: string[] = []
  private readonly now: () => Date
  constructor(now: () => Date = () => new Date()) { this.now = now }
  add(id: string, tier: Tier): Bot {
    if (!id.trim() || id.length > 80) throw new Error('invalid bot id')
    if (!(TIERS as readonly string[]).includes(tier)) throw new Error('invalid tier')
    const b = { id: id.trim(), tier }
    this.bots.set(b.id, b)
    return b
  }
  list(): Bot[] { return [...this.bots.values()] }
  get(id: string): Bot | undefined { return this.bots.get(id) }
  deliveries(): Envelope[] { return [...this.delivered] }
  noticesSeen(): string[] { return [...this.notices] }
  send(from: string, to: string, intent: string, options: SendOptions = {}): BotMessageResult {
    const a = this.bots.get(from), b = this.bots.get(to)
    if (!a || !b) throw new Error('unknown bot')
    const e = sign({ from, to, tier: a.tier, intent: intent.slice(0, 500), at: this.now().toISOString() }, LOCAL_DEMO_KEY)
    const self = this
    const transport: Transport = { send(env) { self.delivered.push(env); return { delivered: true } } }
    const notifier: Notifier = { notice(t) { self.notices.push(t) } }
    const r = route(e, LOCAL_DEMO_KEY, options.grants ?? [], transport, notifier, options.expectedTo, options.minTier)
    if (!r.delivered) return { delivered: false, reason: r.reason ?? 'denied', notice: this.notices.at(-1) }
    return { delivered: true, reason: 'ok', data: markUntrusted(`${e.from}: ${e.intent}`, `bot:${e.from}`) }
  }
}
