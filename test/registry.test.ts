import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexAll, select, view } from '../src/assets/registry.ts'

const roots = [{ path: 'skills', source: 'open-instinct' }, { path: '.claude/skills', source: 'openmausbot' }]
const index = indexAll(roots)

test('index merges both skill roots without loading bodies', () => {
  assert.equal(index.length, 22)
  assert.ok(index.every(e => e.description.length > 0 && e.description.length <= 60))
  assert.ok(index.some(e => e.source === 'openmausbot'))
})

test('index-first selection loads the single matching skill', () => {
  assert.equal(select(index, 'deploy a web app'), 'web-apps')
  assert.equal(select(index, 'zzzz qqqq'), null)
  assert.match(view('skills', 'daily-brief'), /# daily-brief/)
})

test('path traversal is rejected', () => {
  assert.throws(() => view('skills', '../secret'))
})
