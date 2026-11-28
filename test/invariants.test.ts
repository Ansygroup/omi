import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexAll } from '../src/assets/registry.ts'
import { PHASES } from '../src/delegation/ledger.ts'
import { TIERS, RANK } from '../src/policy/tiers.ts'

const idx = indexAll([{ path: 'skills', source: 'instinct' }, { path: '.claude/skills', source: 'omb' }])

for (const e of idx) {
  test(`skill ${e.name} has a bounded description`, () => {
    assert.ok(e.description.length > 0 && e.description.length <= 60)
  })
  test(`skill ${e.name} names a real source root`, () => {
    assert.ok(['instinct', 'omb'].includes(e.source))
  })
}

for (const p of PHASES) {
  test(`phase ${p} is a non-empty token`, () => {
    assert.ok(p.length > 0 && p === p.trim())
  })
}

for (const t of TIERS) {
  test(`tier ${t} has a distinct rank`, () => {
    assert.equal(typeof RANK[t], 'number')
    assert.equal(RANK[t], TIERS.indexOf(t))
  })
}

test('index covers both source roots', () => {
  assert.ok(idx.some(e => e.source === 'instinct'))
  assert.ok(idx.some(e => e.source === 'omb'))
})
