import { test } from 'node:test'
import assert from 'node:assert/strict'
import { guardTool } from '../src/policy/guard.ts'

test('deny returns a reason without a handle', () => {
  const d = guardTool({ verb: 'read', scope: 'calendar', actor: 'lee', actorTier: 'stranger', minTier: 'friend' }, [])
  assert.equal(d.allowed, false)
  assert.match(d.reason, /cannot read calendar/)
})

test('tier and grant decisions are labelled separately', () => {
  const action = { verb: 'book', scope: 'dinner', actor: 'sam', actorTier: 'family' as const, minTier: 'friend' as const }
  assert.equal(guardTool(action, []).via, 'tier')
  const grant = { subject: 'sam', verb: 'book', scope: 'dinner', until: '2030-01-01' }
  assert.equal(guardTool({ ...action, minTier: 'owner' }, [grant]).via, 'grant')
})
