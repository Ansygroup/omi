import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runUntilGoal } from '../src/goals/loop.ts'

test('a goal closes at the first successful judge', async () => {
  let n = 0
  const r = await runUntilGoal('g', 5, async () => ++n, async out => out === 2)
  assert.deepEqual(r, { goal: 'g', status: 'closed', turns: 2 })
})

test('an unfinished goal blocks for review at budget end', async () => {
  const r = await runUntilGoal('g', 3, async () => 1, async () => false)
  assert.deepEqual(r, { goal: 'g', status: 'blocked_for_review', turns: 3 })
})
