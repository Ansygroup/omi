import { createHmac, timingSafeEqual } from 'node:crypto'
import { allow, type Grant, type Tier } from '../policy/tiers.ts'

export interface Envelope {
  from: string; to: string; tier: Tier; intent: string
  replyTo?: string; at: string; sig: string
}
export interface Transport { send(e: Envelope): { delivered: boolean } }
export interface Notifier { notice(text: string): void }

export function sign(e: Omit<Envelope, 'sig'>, key: string): Envelope {
  const payload = `${e.from}|${e.to}|${e.tier}|${e.intent}|${e.at}|${e.replyTo ?? ''}`
  const sig = createHmac('sha256', key).update(payload).digest('hex')
  return { ...e, sig }
}

export function verify(e: Envelope, key: string): boolean {
  const expected = sign(e, key).sig
  const a = Buffer.from(expected); const b = Buffer.from(e.sig)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function route(e: Envelope, key: string, grants: Grant[], transport: Transport, notifier: Notifier, expectedTo?: string, minTier: Tier = 'friend') {
  if (!verify(e, key)) return { delivered: false, reason: 'bad signature' }
  if (expectedTo && e.to !== expectedTo) return { delivered: false, reason: 'wrong recipient' }
  const ok = allow({ verb: 'message', scope: e.intent, actor: e.from, actorTier: e.tier, minTier }, grants)
  if (!ok) {
    notifier.notice(`${e.from} asked to ${e.intent}`)
    return { delivered: false, reason: 'tier denied; owner notified' }
  }
  return transport.send(e)
}
