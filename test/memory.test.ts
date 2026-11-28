import { test } from 'node:test'
import assert from 'node:assert/strict'
import { injectContext, consolidate } from '../src/memory/scopes.ts'

test('injection uses only user and environment scopes', () => {
  const out = injectContext([
    { id: '1', scope: 'user', text: 'prefers Arabic' },
    { id: '2', scope: 'environment', text: 'Windows host, Node 26' },
    { id: '3', scope: 'task', text: 're-inject cookies before login' },
  ])
  assert.match(out, /prefers Arabic/)
  assert.doesNotMatch(out, /re-inject cookies/)
})

test('consolidation dedupes and keeps procedures in skills, not memory', () => {
  const out = consolidate([
    { id: '1', scope: 'user', text: 'prefers   Arabic' },
    { id: '2', scope: 'user', text: 'prefers Arabic' },
    { id: '3', scope: 'task', text: 'procedure' },
  ])
  assert.equal(out.length, 1)
  assert.equal(out[0].text, 'prefers Arabic')
})
