import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expired } from '../src/policy/tiers.ts'
import { guardTool } from '../src/policy/guard.ts'
import { childDone } from '../src/delegation/ledger.ts'
import { sign, verify } from '../src/network/envelope.ts'
import { pay, chargeOnce } from '../src/payments/one-time.ts'
import { gate } from '../src/verification/evidence.ts'
import { assertNoSecretTyped } from '../src/tools/vault.ts'
import { indexAll, select } from '../src/assets/registry.ts'
import { route } from '../src/network/envelope.ts'

const at = '2026-11-27T00:00:00.000Z'

test('today expires at UTC midnight, not never', () => {
  assert.equal(expired('today', new Date('2026-11-27T23:59:59Z'), new Date('2026-11-27T09:00:00Z')), false)
  assert.equal(expired('today', new Date('2026-11-28T00:00:00Z'), new Date('2026-11-27T09:00:00Z')), true)
})

test('this week ends at Sunday midnight', () => {
  const issued = new Date('2026-11-25T00:00:00Z')
  assert.equal(expired('this week', new Date('2026-11-25T12:00:00Z'), issued), false)
  assert.equal(expired('this week', new Date('2026-11-30T00:00:00Z'), issued), true)
})

test('childDone needs a result row from that child, not a dispatch row', () => {
  const rows = [
    { goal: 'g', phase: 'dispatch' as const, actor: 'child', at, handle: 'd' },
    { goal: 'g', phase: 'result' as const, actor: 'other', at, handle: 'r' },
  ]
  assert.equal(childDone(rows, 'g', 'child'), false)
  assert.equal(childDone([...rows, { goal: 'g', phase: 'result' as const, actor: 'child', at, handle: 'r2' }], 'g', 'child'), true)
})

test('an expired grant is not reported as the reason', () => {
  const action = { verb: 'book', scope: 'dinner', actor: 'sam', actorTier: 'family' as const, minTier: 'friend' as const }
  const grants = [{ subject: 'sam', verb: 'book', scope: 'dinner', until: 'now' }]
  assert.equal(guardTool(action, grants).via, 'tier')
})

test('replyTo is covered by the signature', () => {
  const e = sign({ from: 'a', to: 'b', tier: 'friend', intent: 'x', at, replyTo: 'r1' }, 'k')
  assert.equal(verify(e, 'k'), true)
  assert.equal(verify({ ...e, replyTo: 'r2' }, 'k'), false)
})

test('non-positive amounts never issue a card', async () => {
  const wallet = { oneTimeCard: ({ amount }: { amount: number }) => { throw new Error(`issued ${amount}`) } }
  const r = await pay(0, { perRequest: 50, dailyCap: 100, alwaysAsk: [] }, async () => true, wallet, 0, chargeOnce)
  assert.equal(r.reason, 'invalid amount')
})

test('a wallet cannot issue a card for the wrong amount', async () => {
  const badWallet = { oneTimeCard: () => ({ id: 'bad', amount: 999, used: false }) }
  const r = await pay(10, { perRequest: 50, dailyCap: 100, alwaysAsk: [] }, async () => true, badWallet, 0, chargeOnce)
  assert.equal(r.reason, 'card amount mismatch')
})

test('unknown claims fail closed at the evidence gate', () => {
  const rows = [{ goal: 'x', phase: 'result' as const, actor: 'a', at, handle: 'h' }]
  assert.equal(gate('made-up-claim', rows), false)
})

test('vault guard catches secrets and bearer strings', () => {
  assert.throws(() => assertNoSecretTyped('use my secret here'), /use the vault/)
  assert.throws(() => assertNoSecretTyped('Authorization: Bearer TOKEN'), /use the vault/)
})

test('stop words alone do not select a skill', () => {
  const idx = indexAll([{ path: 'skills', source: 'instinct' }, { path: '.claude/skills', source: 'omb' }])
  assert.equal(select(idx, 'use when the'), null)
})

test('a signed envelope cannot be replayed to another recipient', () => {
  const e = sign({ from: 'a', to: 'bob', tier: 'friend', intent: 'x', at }, 'k')
  let delivered = 0
  const r = route(e, 'k', [], { send() { delivered++; return { delivered: true } } },
    { notice() {} }, 'alice')
  assert.equal(r.delivered, false)
  assert.equal(delivered, 0)
})
