import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseGrant, grantsFromLines } from '../src/policy/grants.ts'

test('plain-English grant parses into subject verb scope window', () => {
  assert.deepEqual(parseGrant('Sam can book us dinner this week'),
    { subject: 'Sam', verb: 'book', scope: 'dinner', until: 'this week' })
})

test('comments and blanks are skipped', () => {
  const g = grantsFromLines(['# grants', '', 'Sam can book us dinner today'])
  assert.equal(g.length, 1)
  assert.equal(g[0].subject, 'Sam')
})

test('unparseable grant throws', () => {
  assert.throws(() => parseGrant('maybe Sam could do something'))
})
