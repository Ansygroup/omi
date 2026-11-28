import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pay, chargeOnce } from '../src/payments/one-time.ts'

const policy = { perRequest: 50, dailyCap: 100, alwaysAsk: ['purchase'] }
const wallet = { oneTimeCard({ amount }: { amount: number }) { return { id: 'c1', amount, used: false } } }

test('denial, cap and limit all block before a card is issued', async () => {
  assert.equal((await pay(30, policy, async () => false, wallet, 0, chargeOnce)).reason, 'owner denied')
  assert.equal((await pay(60, policy, async () => true, wallet, 0, chargeOnce)).reason, 'above per-request limit')
  assert.equal((await pay(30, policy, async () => true, wallet, 90, chargeOnce)).reason, 'daily cap reached')
})

test('approved purchase uses a card exactly once', async () => {
  const r = await pay(30, policy, async () => true, wallet, 0, chargeOnce)
  assert.equal(r.paid, true)
  assert.equal(r.card?.used, true)
  assert.equal(chargeOnce(r.card!, 30), false)
})
