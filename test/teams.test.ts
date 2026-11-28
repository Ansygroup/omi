import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { exportTeam, importTeam, normalize } from '../src/teams/package.ts'
import { startServer } from '../src/server/http.ts'

const base = { name: 'Sales Team', bots: ['scout'], channels: ['work'], skills: ['web-apps'],
  routines: [{ name: 'price', prompt: 'check the price', intervalMs: 60000 }] }

async function withServer(fn: (url: string) => Promise<void>) {
  const { server, port } = await startServer({ cwd: process.cwd(), port: 0 })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('normalize keeps only the allowed fields', () => {
  const n = normalize({ ...base, secrets: 'x', memory: 'y', permissions: 'z' } as any)
  assert.deepEqual(Object.keys(n).sort(), ['bots', 'channels', 'format', 'name', 'routines', 'skills'])
})

test('normalize sets format', () => {
  assert.equal(normalize(base).format, 'omi-team/v1')
})

test('normalize rejects a missing name', () => {
  assert.throws(() => normalize({ ...base, name: '' }), /invalid name/)
})

test('normalize rejects a wrong format', () => {
  assert.throws(() => normalize({ ...base, format: 'other' }), /unsupported format/)
})

test('normalize rejects secret-like names', () => {
  assert.throws(() => normalize({ ...base, name: 'my token vault' }), /invalid name/)
})

test('normalize rejects secret-like bot names', () => {
  assert.throws(() => normalize({ ...base, bots: ['api_key_bot'] }), /bots contains/)
})

test('normalize rejects non-array channels', () => {
  assert.throws(() => normalize({ ...base, channels: 'work' }), /channels must/)
})

test('normalize caps list lengths', () => {
  assert.throws(() => normalize({ ...base, skills: Array.from({ length: 51 }, (_, i) => `s${i}`) }), /skills too many/)
})

test('normalize rejects bad routines', () => {
  assert.throws(() => normalize({ ...base, routines: [{ name: 'x', prompt: 'y', intervalMs: 0 }] }), /invalid routine/)
})

test('normalize caps routines', () => {
  const r = { name: 'x', prompt: 'y', intervalMs: 1 }
  assert.throws(() => normalize({ ...base, routines: Array(11).fill(r) }), /routines too many/)
})

test('export contains frontmatter and no secret fields', () => {
  const md = exportTeam(base)
  assert.match(md, /^---\nformat: omi-team\/v1/)
  assert.match(md, /name: "Sales Team"/)
  assert.doesNotMatch(md.split('---')[1], /secrets|permissions|memory/)
})

test('export is deterministic', () => {
  assert.equal(exportTeam(base), exportTeam(base))
})

test('export escapes quotes in names', () => {
  const md = exportTeam({ ...base, name: 'A "B" team' })
  const line = md.split('\n').find(l => l.startsWith('name: '))!
  assert.equal(JSON.parse(line.slice('name: '.length)), 'A "B" team')
})

test('import round-trips a package', () => {
  const p = importTeam(exportTeam(base))
  assert.equal(p.name, 'Sales Team')
  assert.deepEqual(p.bots, ['scout'])
  assert.equal(p.routines[0].intervalMs, 60000)
})

test('import rejects empty input', () => {
  assert.throws(() => importTeam(''), /empty package/)
})

test('import rejects missing frontmatter', () => {
  assert.throws(() => importTeam('# no frontmatter'), /missing frontmatter/)
})

test('import rejects secret-like content', () => {
  assert.throws(() => importTeam(exportTeam(base).replace('Sales Team', 'token vault')), /secret-like/)
})

test('import rejects a wrong format', () => {
  const md = exportTeam(base).replace('omi-team/v1', 'other/v1')
  assert.throws(() => importTeam(md), /unsupported format/)
})

test('POST /team/export returns markdown', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/team/export`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(base) })
    const j = await r.json()
    assert.equal(r.status, 200)
    assert.match(j.markdown, /format: omi-team\/v1/)
    assert.ok(j.bytes > 0)
  })
})

test('POST /team/import creates paused routines', async () => {
  await withServer(async url => {
    const md = exportTeam(base)
    const r = await fetch(`${url}/team/import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ markdown: md }) })
    const j = await r.json()
    assert.equal(r.status, 201)
    assert.equal(j.routinesPaused.length, 1)
    assert.equal(j.enabled, false)
  })
})

test('POST /team/import rejects a bad package', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/team/import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ markdown: 'bad' }) })
    assert.equal(r.status, 400)
  })
})

test('imported routines are paused in the scheduler', async () => {
  await withServer(async url => {
    await fetch(`${url}/team/import`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ markdown: exportTeam(base) }) })
    const j = await fetch(`${url}/routines`).then(r => r.json())
    assert.equal(j.length, 1)
    assert.equal(j[0].enabled, false)
  })
})

test('UI exposes team import controls', () => {
  const html = readFileSync('public/index.html', 'utf8')
  assert.match(html, /id="team-md"/)
  assert.match(html, /id="team-import"/)
})
