import { test } from 'node:test'
import assert from 'node:assert/strict'
import { allow, expired, RANK, TIERS } from '../src/policy/tiers.ts'

test('tiers are strictly ordered', () => {
  assert.equal(TIERS.length, 7)
  assert.ok(RANK.owner < RANK.stranger)
})

test('tier gate allows a partner into a friend scope and denies a stranger', () => {
  const base = { verb: 'read', scope: 'calendar', minTier: 'friend' as const }
  assert.equal(allow({ ...base, actor: 'sam', actorTier: 'partner' }, []), true)
  assert.equal(allow({ ...base, actor: 'lee', actorTier: 'stranger' }, []), false)
})

test('an unexpired grant overrides the tier', () => {
  const action = { verb: 'book', scope: 'dinner', actor: 'sam', actorTier: 'contact' as const, minTier: 'owner' as const }
  const grants = [{ subject: 'sam', verb: 'book', scope: 'dinner', until: '2030-01-01' }]
  assert.equal(allow(action, grants, new Date('2026-01-01')), true)
})

test('unknown and now windows close immediately; absent window stays open', () => {
  assert.equal(expired('now'), true)
  assert.equal(expired('garbage-window'), true)
  assert.equal(expired(undefined), false)
})
