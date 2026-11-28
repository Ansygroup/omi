import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sign, verify, route } from '../src/network/envelope.ts'

const at = '2026-11-27T00:00:00.000Z'
const base = { from: 'sam-agent', to: 'maria-agent', tier: 'partner' as const, intent: 'book dinner', at }

test('signature round-trips and tampering fails', () => {
  const e = sign(base, 'key')
  assert.equal(verify(e, 'key'), true)
  assert.equal(verify({ ...e, intent: 'steal' }, 'key'), false)
})

test('friend-tier messages deliver; contact-tier produces one owner notice', () => {
  let delivered = 0; const notices: string[] = []
  const transport = { send() { delivered++; return { delivered: true } } }
  const notifier = { notice(t: string) { notices.push(t) } }
  assert.equal(route(sign(base, 'key'), 'key', [], transport, notifier).delivered, true)
  const low = sign({ ...base, tier: 'contact' }, 'key')
  assert.equal(route(low, 'key', [], transport, notifier).delivered, false)
  assert.deepEqual(notices, ['sam-agent asked to book dinner'])
  assert.equal(delivered, 1)
})
