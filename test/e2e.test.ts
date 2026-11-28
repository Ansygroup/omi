import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexAll, view } from '../src/assets/registry.ts'
import { sign, route } from '../src/network/envelope.ts'
import { pay, chargeOnce } from '../src/payments/one-time.ts'
import { append, childDone, goalComplete, closeGoal } from '../src/delegation/ledger.ts'
import { gate } from '../src/verification/evidence.ts'
import { injectContext } from '../src/memory/scopes.ts'
import { runUntilGoal } from '../src/goals/loop.ts'
import type { LedgerRow } from '../src/delegation/ledger.ts'

test('full agent cycle: skill -> trust -> message -> payment -> evidence -> goal', async () => {
  const at = '2026-11-27T00:00:00.000Z'

  // 1. index first, one body on demand
  const index = indexAll([{ path: 'skills', source: 'instinct' }, { path: '.claude/skills', source: 'omb' }])
  assert.equal(index.length, 22)
  assert.match(view('skills', 'dining'), /# dining/)

  // 2. a contact-tier agent gets an exact grant to message about dinner
  const grant = { subject: 'sam-agent', verb: 'message', scope: 'book dinner', until: '2030-01-01' }
  let delivered = 0; const notices: string[] = []
  const sent = route(
    sign({ from: 'sam-agent', to: 'owner-agent', tier: 'contact', intent: 'book dinner', at }, 'secret'),
    'secret', [grant],
    { send() { delivered++; return { delivered: true } } },
    { notice(t) { notices.push(t) } }
  )
  assert.equal(sent.delivered, true)
  assert.equal(notices.length, 0)

  // 3. single-use payment after owner approval
  const result = await pay(30, { perRequest: 50, dailyCap: 100, alwaysAsk: ['purchase'] },
    async () => true, { oneTimeCard: ({ amount }) => ({ id: 'c9', amount, used: false }) }, 0, chargeOnce)
  assert.equal(result.paid, true)
  assert.equal(result.card?.used, true)

  // 4. evidence ledger: child result alone does not close the goal
  let rows: LedgerRow[] = []
  rows = append(rows, { goal: 'dinner', phase: 'dispatch', actor: 'parent', at, handle: 'd1' })
  rows = append(rows, { goal: 'dinner', phase: 'result', actor: 'sam-agent', at, handle: 'message-1' })
  rows = append(rows, { goal: 'dinner', phase: 'approval', actor: 'owner', at, handle: 'approve-1' })
  assert.equal(childDone(rows, 'dinner', 'sam-agent'), true)
  assert.equal(goalComplete(rows, 'dinner'), false)
  assert.equal(gate('agent-action', rows), true)
  assert.equal(gate('release', rows), false)
  rows = closeGoal(rows, 'dinner', 'confirmed')
  assert.equal(goalComplete(rows, 'dinner'), true)

  // 5. scoped memory and goal budget
  const ctx = injectContext([
    { id: '1', scope: 'user', text: 'prefers window seats' },
    { id: '2', scope: 'task', text: 'internal procedure' },
  ])
  assert.match(ctx, /window seats/)
  assert.doesNotMatch(ctx, /internal procedure/)
  const loop = await runUntilGoal('dinner', 3, async () => 'done', async () => true)
  assert.deepEqual(loop, { goal: 'dinner', status: 'closed', turns: 1 })
})
