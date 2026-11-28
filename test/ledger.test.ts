import { test } from 'node:test'
import assert from 'node:assert/strict'
import { childDone, goalComplete, closeGoal } from '../src/delegation/ledger.ts'

const at = '2026-11-27T00:00:00.000Z'
const rows = [
  { goal: 'g1', phase: 'dispatch' as const, actor: 'parent', at, handle: 'd1' },
  { goal: 'g1', phase: 'result' as const, actor: 'child-1', at, handle: 'path' },
]

test('child finishing is not the parent goal completing', () => {
  assert.equal(childDone(rows, 'g1', 'child-1'), true)
  assert.equal(goalComplete(rows, 'g1'), false)
  assert.equal(goalComplete(closeGoal(rows, 'g1', 'handle-9'), 'g1'), true)
})
