import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BotNetwork, LOCAL_DEMO_KEY } from '../src/network/simulation.ts'
import { verify } from '../src/network/envelope.ts'
import { startServer } from '../src/server/http.ts'

const at = '2026-11-27T00:00:00.000Z'
const net = () => new BotNetwork(() => new Date(at))

async function withServer(fn: (url: string, bots: BotNetwork) => Promise<void>) {
  const bots = new BotNetwork(() => new Date(at))
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0, bots })
  try { await fn(`http://127.0.0.1:${port}`, bots) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('bot registers with a valid tier', () => {
  const n = net()
  assert.deepEqual(n.add('sam', 'friend'), { id: 'sam', tier: 'friend' })
})

test('invalid tier is refused', () => {
  assert.throws(() => net().add('sam', 'admin' as any), /invalid tier/)
})

test('empty or overlong bot id is refused', () => {
  assert.throws(() => net().add('', 'friend'), /invalid bot id/)
  assert.throws(() => net().add('x'.repeat(81), 'friend'), /invalid bot id/)
})

test('list returns registered bots', () => {
  const n = net(); n.add('sam', 'friend'); n.add('lee', 'contact')
  assert.deepEqual(n.list().map(b => b.id), ['sam', 'lee'])
})

test('friend-to-friend message is delivered', () => {
  const n = net(); n.add('sam', 'friend'); n.add('lee', 'friend')
  const r = n.send('sam', 'lee', 'book dinner')
  assert.equal(r.delivered, true)
  assert.equal(n.deliveries().length, 1)
})

test('delivered envelope is signed with the local demo key', () => {
  const n = net(); n.add('sam', 'friend'); n.add('lee', 'friend')
  n.send('sam', 'lee', 'hello')
  assert.equal(verify(n.deliveries()[0], LOCAL_DEMO_KEY), true)
})

test('stranger-to-friend is denied with a notice', () => {
  const n = net(); n.add('lee', 'stranger'); n.add('sam', 'friend')
  const r = n.send('lee', 'sam', 'hello')
  assert.equal(r.delivered, false)
  assert.match(r.notice!, /asked to hello/)
  assert.equal(n.deliveries().length, 0)
})

test('replay to another recipient is refused', () => {
  const n = net(); n.add('sam', 'friend'); n.add('lee', 'friend'); n.add('max', 'friend')
  const r = n.send('sam', 'lee', 'hello', { expectedTo: 'max' })
  assert.equal(r.delivered, false)
  assert.match(r.reason, /wrong recipient/)
})

test('an explicit grant lets a low tier send', () => {
  const n = net(); n.add('lee', 'contact'); n.add('sam', 'friend')
  const grant = { subject: 'lee', verb: 'message', scope: 'hello', until: '2030-01-01', issuedAt: at }
  assert.equal(n.send('lee', 'sam', 'hello', { grants: [grant] }).delivered, true)
})

test('unknown bot is refused', () => {
  assert.throws(() => net().send('nope', 'sam', 'x'), /unknown bot/)
})

test('inbound payload is marked untrusted', () => {
  const n = net(); n.add('sam', 'friend'); n.add('lee', 'friend')
  const r = n.send('sam', 'lee', 'price changed')
  assert.equal(r.data?.trusted, false)
  assert.equal(r.data?.source, 'bot:sam')
})

test('intent is bounded before signing', () => {
  const n = net(); n.add('sam', 'friend'); n.add('lee', 'friend')
  n.send('sam', 'lee', 'x'.repeat(1000))
  assert.equal(n.deliveries()[0].intent.length, 500)
})

test('GET /bots lists bots', async () => {
  await withServer(async (url, bots) => {
    bots.add('sam', 'owner')
    const j = await fetch(`${url}/bots`).then(r => r.json())
    assert.deepEqual(j, [{ id: 'sam', tier: 'owner' }])
  })
})

test('POST /bots adds a bot', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/bots`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'sam', tier: 'staff' }) })
    assert.equal(r.status, 201)
    assert.equal((await r.json()).tier, 'staff')
  })
})

test('POST /bot/message delivers a signed message', async () => {
  await withServer(async url => {
    await fetch(`${url}/bots`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'a', tier: 'friend' }) })
    await fetch(`${url}/bots`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'b', tier: 'friend' }) })
    const r = await fetch(`${url}/bot/message`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ from: 'a', to: 'b', intent: 'hello' }) })
    const j = await r.json()
    assert.equal(j.delivered, true)
    assert.equal(j.data.trusted, false)
  })
})

test('POST /bot/message denies a stranger', async () => {
  await withServer(async url => {
    await fetch(`${url}/bots`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'x', tier: 'stranger' }) })
    await fetch(`${url}/bots`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'y', tier: 'friend' }) })
    const j = await fetch(`${url}/bot/message`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ from: 'x', to: 'y', intent: 'hello' }) }).then(r => r.json())
    assert.equal(j.delivered, false)
    assert.match(j.reason, /tier denied/)
    assert.match(j.notice, /asked to hello/)
  })
})

test('UI exposes a bots region', () => {
  const html = readFileSync('public/index.html', 'utf8')
  assert.match(html, /id="bots"/)
})
