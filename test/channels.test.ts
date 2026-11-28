import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ChannelInbox } from '../src/channels/inbox.ts'
import { startServer } from '../src/server/http.ts'

const at = '2026-11-27T00:00:00.000Z'
const box = () => new ChannelInbox(() => new Date(at))

async function withServer(fn: (url: string, channels: ChannelInbox) => Promise<void>) {
  const channels = box()
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0, channels })
  try { await fn(`http://127.0.0.1:${port}`, channels) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('channel add returns id, name and kind', () => {
  const c = box().add('work')
  assert.equal(c.name, 'work')
  assert.equal(c.kind, 'local')
  assert.match(c.id, /^[0-9a-f]{12}$/)
})

test('channel ids are deterministic', () => {
  assert.equal(box().add('work').id, box().add('work').id)
})

test('invalid channel names are refused', () => {
  assert.throws(() => box().add('   '), /invalid channel/)
  assert.throws(() => box().add('x'.repeat(81)), /invalid channel/)
})

test('invalid channel kinds are refused', () => {
  assert.throws(() => box().add('work', 'signal' as any), /invalid channel kind/)
})

test('sim channel kinds are accepted', () => {
  assert.equal(box().add('chat', 'sim-telegram').kind, 'sim-telegram')
  assert.equal(box().add('wa', 'sim-whatsapp').kind, 'sim-whatsapp')
})

test('send requires a known channel', () => {
  assert.throws(() => box().send('nope', 'a', 'b', 'x'), /unknown channel/)
})

test('send stores an untrusted entry', () => {
  const b = box(); const c = b.add('work')
  const e = b.send(c.id, 'sam', 'lee', 'price changed')
  assert.equal(e.trusted, false)
  assert.equal(e.text, 'price changed')
  assert.equal(e.at, at)
})

test('send normalizes whitespace', () => {
  const b = box(); const c = b.add('work')
  assert.equal(b.send(c.id, 'a', 'b', '  hello   world ').text, 'hello world')
})

test('send rejects empty and oversized text', () => {
  const b = box(); const c = b.add('work')
  assert.throws(() => b.send(c.id, 'a', 'b', '   '), /invalid message/)
  assert.throws(() => b.send(c.id, 'a', 'b', 'x'.repeat(2001)), /invalid message/)
})

test('inbox filters by channel', () => {
  const b = box(); const a = b.add('a'); const c = b.add('c')
  b.send(a.id, 'x', 'y', 'one'); b.send(c.id, 'x', 'y', 'two')
  assert.equal(b.inbox(a.id).length, 1)
  assert.equal(b.inbox().length, 2)
})

test('inbox limit is capped', () => {
  const b = box(); const c = b.add('work')
  for (let i = 0; i < 120; i++) b.send(c.id, 'x', 'y', `m${i}`)
  assert.equal(b.inbox(undefined, 500).length, 100)
})

test('GET /channels lists channels', async () => {
  await withServer(async (url, channels) => {
    channels.add('work')
    assert.deepEqual(await fetch(`${url}/channels`).then(r => r.json()), [{ id: channels.list()[0].id, name: 'work', kind: 'local' }])
  })
})

test('POST /channels owner adds a channel', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/channels`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'work', tier: 'owner' }) })
    assert.equal(r.status, 201)
  })
})

test('POST /channels refuses non-owner', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/channels`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'work', tier: 'stranger' }) })
    assert.equal(r.status, 403)
  })
})

test('POST /channel/message stores an untrusted entry', async () => {
  await withServer(async url => {
    const c = await fetch(`${url}/channels`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'work', tier: 'owner' }) }).then(r => r.json())
    const r = await fetch(`${url}/channel/message`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel: c.id, from: 'a', to: 'b', text: 'hello', tier: 'owner' }) })
    assert.equal(r.status, 201)
    assert.equal((await r.json()).trusted, false)
  })
})

test('POST /channel/message refuses unknown channel', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/channel/message`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel: 'nope', text: 'x', tier: 'owner' }) })
    assert.equal(r.status, 400)
  })
})

test('GET /channel/inbox returns stored entries', async () => {
  await withServer(async (url, channels) => {
    const c = channels.add('work')
    channels.send(c.id, 'a', 'b', 'hello')
    const j = await fetch(`${url}/channel/inbox`).then(r => r.json())
    assert.equal(j.length, 1)
    assert.equal(j[0].trusted, false)
  })
})

test('channel event is recorded', async () => {
  await withServer(async url => {
    const c = await fetch(`${url}/channels`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'work', tier: 'owner' }) }).then(r => r.json())
    await fetch(`${url}/channel/message`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ channel: c.id, text: 'hello', tier: 'owner' }) })
    const j = await fetch(`${url}/events`).then(r => r.json())
    assert.ok(j.some((e: any) => e.event === 'channel_message'))
  })
})

test('UI exposes channel controls', () => {
  const html = readFileSync('public/index.html', 'utf8')
  assert.match(html, /id="ch-add"/)
  assert.match(html, /id="ch-send"/)
})
