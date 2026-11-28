import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assertNoSecretTyped, getSecret, redact } from '../src/tools/vault.ts'

test('secrets are never typed into a page', () => {
  assert.throws(() => assertNoSecretTyped('my password is hidden'), /use the vault/)
  assert.doesNotThrow(() => assertNoSecretTyped('click the blue button'))
})

test('vault fetch and redaction', () => {
  assert.equal(getSecret({ TOKEN: 'SECRET_VALUE' }, 'TOKEN'), 'SECRET_VALUE')
  assert.equal(redact('token=SECRET_VALUE', ['SECRET_VALUE']), 'token=[REDACTED]')
})
