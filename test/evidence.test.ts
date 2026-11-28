import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gate, testedOnly } from '../src/verification/evidence.ts'

const at = '2026-11-27T00:00:00.000Z'
const row = (phase: any) => ({ goal: 'r', phase, actor: 'agent', at, handle: `h-${phase}` })

test('release claim needs all five observed phases', () => {
  assert.equal(gate('release', [row('dispatch'), row('result')]), false)
  assert.equal(gate('release', ['dispatch','result','review','ci','merge'].map(row)), true)
})

test('Tested lists only commands actually observed', () => {
  assert.deepEqual(testedOnly([
    { command: 'pnpm test', observed: true },
    { command: 'pnpm publish', observed: false },
  ]), ['pnpm test'])
})
