import { createHash } from 'node:crypto'
import type { Grant, Tier } from '../policy/tiers.ts'

export interface CardInput { actor: string; tier: Tier; prompt: string; skill?: string; goal: string }
export interface Card extends CardInput { id: string; at: string; status: 'pending' | 'approved' | 'denied'; decidedAt?: string }
export interface BrokerDeps { clock?: () => Date; ttlMs?: number }

export class ApprovalBroker {
  private readonly clock: () => Date
  private readonly ttlMs: number
  private cards = new Map<string, Card>()
  constructor(deps: BrokerDeps = {}) { this.clock = deps.clock ?? (() => new Date()); this.ttlMs = deps.ttlMs ?? 3600000 }
  open(input: CardInput): Card {
    const at = this.clock().toISOString()
    const id = createHash('sha256').update(`${at}|${input.actor}|${input.prompt}|${input.goal}`).digest('hex').slice(0, 12)
    const card: Card = { ...input, id, at, status: 'pending' }
    this.cards.set(id, card)
    return card
  }
  get(id: string): Card | undefined { return this.cards.get(id) }
  list(): Card[] { return [...this.cards.values()] }
  snapshot(): Card[] { return this.list() }
  import(cards: unknown[]): void {
    const next = new Map<string, Card>()
    for (const c of cards) {
      const v = c as Card
      if (!v || typeof v.id !== 'string' || typeof v.actor !== 'string' || typeof v.prompt !== 'string' || typeof v.goal !== 'string' || typeof v.at !== 'string' || !['pending','approved','denied'].includes(v.status)) throw new Error('invalid card')
      next.set(v.id, v)
    }
    this.cards = next
  }
  pending(): Card[] { return this.list().filter(c => c.status === 'pending') }
  decide(id: string, decision: 'approved' | 'denied'): Card {
    const c = this.cards.get(id)
    if (!c) throw new Error('card not found')
    if (c.status !== 'pending') throw new Error('card already decided')
    const next = { ...c, status: decision, decidedAt: this.clock().toISOString() }
    this.cards.set(id, next)
    return next
  }
  grant(card: Card): Grant {
    const until = new Date(Date.now() + this.ttlMs).toISOString()
    return { subject: card.actor, verb: 'message', scope: card.skill ?? 'general', until, issuedAt: card.at }
  }
  expired(card: Card): boolean {
    return this.clock().getTime() > new Date(card.at).getTime() + this.ttlMs
  }
}
