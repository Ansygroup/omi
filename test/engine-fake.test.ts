import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FakeEngine, runCycle } from '../src/engine/fake.ts'
import type { EngineRequest } from '../src/engine/fake.ts'

const at = '2026-11-27T00:00:00.000Z'
const engine = () => new FakeEngine(() => new Date(at))
const req: EngineRequest = { prompt: 'deploy a web app', actor: 'owner-agent', tier: 'owner', skill: 'web-apps', at }

test('fake engine is deterministic with an injected clock', async () => {
  const r = await engine().run(req)
  assert.equal(r.at, at)
  assert.match(r.reply, /^handled:[0-9a-f]{12}$/)
})

test('fake engine counts calls without sharing state', async () => {
  const e = engine()
  await e.run(req); await e.run(req)
  assert.equal(e.calls, 2)
  assert.equal(engine().calls, 0)
})

test('empty prompt is rejected before any call is counted', async () => {
  const e = engine()
  await assert.rejects(() => e.run({ ...req, prompt: '   ' }), /empty prompt/)
  assert.equal(e.calls, 0)
})

test('skill name passes through to the reply', async () => {
  const r = await engine().run(req)
  assert.equal(r.skill, 'web-apps')
})

test('absent skill becomes none', async () => {
  const r = await engine().run({ ...req, skill: undefined })
  assert.equal(r.skill, 'none')
})

test('two prompts with the same clock produce different handles', async () => {
  const e = engine()
  const a = await e.run(req)
  const b = await e.run({ ...req, prompt: 'another prompt' })
  assert.notEqual(a.reply, b.reply)
})

test('runCycle closes a goal with five release phases plus goal', async () => {
  const r = await runCycle({ ...req, goal: 'g1' }, { engine: engine(), grants: [], now: new Date(at) })
  assert.equal(r.status, 'closed')
  assert.deepEqual(r.rows.map(x => x.phase), ['dispatch', 'result', 'review', 'ci', 'merge', 'goal'])
  assert.equal(r.releaseOk, true)
})

test('runCycle denies a stranger without calling the engine', async () => {
  const e = engine()
  const r = await runCycle({ ...req, actor: 'lee', tier: 'stranger', goal: 'g1' }, { engine: e, grants: [], now: new Date(at) })
  assert.equal(r.status, 'denied')
  assert.match(r.reason!, /cannot message/)
  assert.equal(e.calls, 0)
  assert.equal(r.rows.length, 0)
})

test('runCycle honours an exact grant for a low tier', async () => {
  const grant = { subject: 'lee', verb: 'message', scope: 'web-apps', until: '2030-01-01' }
  const r = await runCycle({ ...req, actor: 'lee', tier: 'contact', goal: 'g1' },
    { engine: engine(), grants: [grant], now: new Date(at) })
  assert.equal(r.status, 'closed')
})

test('runCycle accepts a higher minimum tier', async () => {
  const r = await runCycle({ ...req, tier: 'friend', goal: 'g1' },
    { engine: engine(), grants: [], now: new Date(at), minTier: 'owner' })
  assert.equal(r.status, 'denied')
})

test('every ledger row has a non-empty handle', async () => {
  const r = await runCycle({ ...req, goal: 'g1' }, { engine: engine(), grants: [], now: new Date(at) })
  assert.ok(r.rows.every(x => Boolean(x.handle)))
})

test('all rows share the engine timestamp', async () => {
  const r = await runCycle({ ...req, goal: 'g1' }, { engine: engine(), grants: [], now: new Date(at) })
  assert.ok(r.rows.every(x => x.at === at))
})
