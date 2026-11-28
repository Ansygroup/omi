import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { OnboardingWizard } from '../src/onboarding/wizard.ts'
import { BotNetwork } from '../src/network/simulation.ts'
import { MemoryStore } from '../src/memory/store.ts'
import { startServer } from '../src/server/http.ts'

const at = '2026-11-27T00:00:00.000Z'
const deps = () => ({ bots: new BotNetwork(() => new Date(at)), memory: new MemoryStore({ clock: () => new Date(at) }) })

async function withServer(fn: (url: string) => Promise<void>) {
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0 })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('initial state has three incomplete steps', () => {
  const w = new OnboardingWizard(() => new Date(at))
  const s = w.get()
  assert.equal(s.done, false)
  assert.equal(s.steps.length, 3)
  assert.ok(s.steps.every(x => !x.done))
})

test('complete marks all steps done with a name and preference', () => {
  const w = new OnboardingWizard(() => new Date(at))
  const s = w.complete({ name: 'Ans', preference: 'Arabic' }, deps())
  assert.equal(s.done, true)
  assert.ok(s.steps.every(x => x.done))
  assert.equal(s.owner, 'Ans')
  assert.equal(s.completedAt, at)
})

test('without preference the preference step stays incomplete', () => {
  const w = new OnboardingWizard(() => new Date(at))
  const s = w.complete({ name: 'Ans' }, deps())
  assert.equal(s.steps.find(x => x.id === 'preference')?.done, false)
})

test('completion creates the default owner bot', () => {
  const d = deps()
  new OnboardingWizard(() => new Date(at)).complete({ name: 'Ans' }, d)
  assert.deepEqual(d.bots.get('owner-agent'), { id: 'owner-agent', tier: 'owner' })
})

test('completion writes sourced owner-name note', () => {
  const d = deps()
  new OnboardingWizard(() => new Date(at)).complete({ name: 'Ans' }, d)
  assert.ok(d.memory.list().some(n => n.text === 'Owner name: Ans' && n.source === 'onboarding'))
})

test('completion writes a preference note when given', () => {
  const d = deps()
  new OnboardingWizard(() => new Date(at)).complete({ name: 'Ans', preference: 'Arabic' }, d)
  assert.ok(d.memory.list().some(n => n.text === 'Preference: Arabic' && n.source === 'onboarding'))
})

test('empty name is refused', () => {
  assert.throws(() => new OnboardingWizard().complete({ name: '   ' }, deps()), /invalid name/)
})

test('overlong preference is refused', () => {
  assert.throws(() => new OnboardingWizard().complete({ name: 'Ans', preference: 'x'.repeat(281) }, deps()), /too long/)
})

test('custom bot id is accepted', () => {
  const d = deps()
  const s = new OnboardingWizard(() => new Date(at)).complete({ name: 'Ans', botId: 'main' }, d)
  assert.equal(s.botId, 'main')
  assert.ok(d.bots.get('main'))
})

test('GET /onboard returns initial state', async () => {
  await withServer(async url => {
    const j = await fetch(`${url}/onboard`).then(r => r.json())
    assert.equal(j.done, false)
    assert.equal(j.steps.length, 3)
  })
})

test('POST /onboard owner completes setup', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/onboard`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ans', preference: 'Arabic', tier: 'owner' }) })
    const j = await r.json()
    assert.equal(r.status, 200)
    assert.equal(j.done, true)
  })
})

test('POST /onboard refuses non-owner', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/onboard`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ans', tier: 'stranger' }) })
    assert.equal(r.status, 403)
  })
})

test('onboard completion emits a telemetry event', async () => {
  await withServer(async url => {
    await fetch(`${url}/onboard`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ans', tier: 'owner' }) })
    const j = await fetch(`${url}/events`).then(r => r.json())
    assert.ok(j.some((e: any) => e.event === 'onboarding_completed'))
  })
})

test('onboard creates a bot visible via /bots', async () => {
  await withServer(async url => {
    await fetch(`${url}/onboard`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Ans', tier: 'owner' }) })
    const j = await fetch(`${url}/bots`).then(r => r.json())
    assert.ok(j.some((b: any) => b.id === 'owner-agent' && b.tier === 'owner'))
  })
})

test('UI exposes onboarding controls', () => {
  const html = readFileSync('public/index.html', 'utf8')
  assert.match(html, /id="on-name"/)
  assert.match(html, /id="on-submit"/)
})
