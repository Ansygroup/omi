import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expired, allow, type Action } from '../src/policy/tiers.ts'
import { guardTool } from '../src/policy/guard.ts'
import { sign, route } from '../src/network/envelope.ts'
import { pay } from '../src/payments/one-time.ts'
import { view } from '../src/assets/registry.ts'
import { injectContext } from '../src/memory/scopes.ts'
import { registerTool, call } from '../src/tools/catalog.ts'
import { assertNoSecretTyped } from '../src/tools/vault.ts'
import { runUntilGoal } from '../src/goals/loop.ts'
import { run } from '../src/cli.ts'

const issuedSunday = new Date('2026-11-29T00:00:00Z') // Sunday

test('a week grant issued on Sunday lasts until the next Sunday ends', () => {
  assert.equal(expired('this week', new Date('2026-12-06T23:59:59Z'), issuedSunday), false)
  assert.equal(expired('this week', new Date('2026-12-07T00:00:00Z'), issuedSunday), true)
})

test('an invalid issuedAt falls back to now and still expires', () => {
  const action: Action = { verb: 'book', scope: 'dinner', actor: 'sam', actorTier: 'friend', minTier: 'owner' }
  const grant = { subject: 'sam', verb: 'book', scope: 'dinner', until: 'today', issuedAt: 'garbage' }
  const d1 = new Date('2027-01-01T12:00:00Z')
  assert.equal(allow(action, [grant], d1), false)
  assert.equal(allow(action, [grant], new Date('2027-01-03T12:00:00Z')), false)
})

test('guard reason and allow use the same clock', () => {
  const action: Action = { verb: 'book', scope: 'dinner', actor: 'sam', actorTier: 'friend', minTier: 'friend' }
  const grant = { subject: 'sam', verb: 'book', scope: 'dinner', until: 'today', issuedAt: '2026-11-25' }
  const after = new Date('2026-11-27T12:00:00Z')
  assert.equal(guardTool(action, [grant], after).via, 'tier')
})

test('route can require a higher minimum tier', () => {
  const e = sign({ from: 'sam', to: 'maria', tier: 'friend', intent: 'hello', at: '2026-11-27' }, 'k')
  let sent = 0
  const r = route(e, 'k', [], { send() { sent++; return { delivered: true } } }, { notice() {} }, undefined, 'owner')
  assert.equal(r.delivered, false)
  assert.equal(sent, 0)
})

test('a failed charge revokes the issued card', async () => {
  const revoked: string[] = []
  const wallet = { oneTimeCard: ({ amount }: { amount: number }) => ({ id: 'c1', amount, used: false }),
    revoke(id: string) { revoked.push(id) } }
  const r = await pay(10, { perRequest: 50, dailyCap: 100, alwaysAsk: [] }, async () => true, wallet, 0, () => false)
  assert.equal(r.reason, 'charge failed')
  assert.deepEqual(revoked, ['c1'])
})

test('Windows absolute paths are rejected by the skill loader', () => {
  assert.throws(() => view('skills', 'C:\\Windows\\win.ini'), /unsafe path/)
})

test('context trimming ends on a line boundary', () => {
  const out = injectContext([{ id: '1', scope: 'user', text: 'a'.repeat(40) + '\nb'.repeat(40) }], 20)
  assert.ok(out.length <= 20)
  assert.doesNotMatch(out, /^\n/)
})

test('tool loading is memoized', async () => {
  let loads = 0
  registerTool({ name: 'memo-test', description: 'memoized loader', schema: {},
    load: async () => { loads++; return () => 'ok' } })
  assert.equal(await call('memo-test', {}), 'ok')
  assert.equal(await call('memo-test', {}), 'ok')
  assert.equal(loads, 1)
})

test('vault guard catches auth headers', () => {
  assert.throws(() => assertNoSecretTyped('auth header here'), /use the vault/)
})

test('a throwing step yields an error status with the turn count', async () => {
  const r = await runUntilGoal('g', 3, async () => { throw new Error('boom') }, async () => false)
  assert.equal(r.status, 'error')
  assert.equal(r.turns, 1)
})

test('CLI refuses evidence paths outside the project', () => {
  const lines: string[] = []
  assert.throws(() => run(['verify', '--claim', 'agent-action', '--evidence', '../../secret.json'],
    { out: l => lines.push(l), cwd: process.cwd() }), /path outside project/)
})
