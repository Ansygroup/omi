import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerTool, search, describe, call } from '../src/tools/catalog.ts'

registerTool({ name: 'ping', description: 'check reachability', schema: { type: 'object' },
  load: async () => (args: Record<string, unknown>) => `pong:${args.host ?? 'none'}` })

test('search describes before invoking', async () => {
  assert.deepEqual(search('reach'), [{ name: 'ping', description: 'check reachability' }])
  assert.deepEqual(await describe('ping'), { type: 'object' })
  assert.equal(await call('ping', { host: 'TARGET' }), 'pong:TARGET')
})

test('unknown tool throws', async () => {
  await assert.rejects(() => call('nope', {}), /unknown tool nope/)
})
