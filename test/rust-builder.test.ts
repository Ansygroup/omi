import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ApprovalBroker } from '../src/approval/broker.ts'
import { RustBuilder, checkToolchain, installRust } from '../src/build/rust.ts'
import { startServer } from '../src/server/http.ts'
import { run } from '../src/cli.ts'

const cwd = process.cwd()
const at = '2026-11-28T00:00:00.000Z'
const fakeFinder = (name: string) => name === 'cargo' ? 'C:/fake/cargo.exe' : name === 'rustc' ? 'C:/fake/rustc.exe' : undefined
const noFinder = () => undefined
const spec = { projectDir: 'test/fixtures/rust-demo', command: 'test' as const }

function builder(opts: { finder?: (n: string) => string | undefined; broker?: ApprovalBroker; clock?: () => Date } = {}) {
  const broker = opts.broker ?? new ApprovalBroker({ clock: opts.clock ?? (() => new Date(at)) })
  const b = new RustBuilder({
    cwd, broker, clock: opts.clock ?? (() => new Date(at)), finder: opts.finder ?? fakeFinder,
    runner: async (_cmd, args) => ({ ok: true, stdout: `ran:${args.join(' ')}`, stderr: '', code: 0, reason: 'ok' }),
  })
  return { b, broker }
}

function cli(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  return { code, lines }
}

test('toolchain probe accepts injected binaries', () => {
  const s = checkToolchain(fakeFinder)
  assert.equal(s.installed, true)
  assert.equal(s.cargo, 'C:/fake/cargo.exe')
  assert.equal(s.live, false)
})

test('toolchain probe reports missing binaries', () => {
  assert.equal(checkToolchain(noFinder).installed, false)
})

test('installRust refuses without authorization', () => {
  assert.throws(() => installRust(), /explicit user authorization/)
})

test('openCard creates a pending rust-build card', () => {
  const { b } = builder()
  const c = b.openCard('owner-agent', 'owner', spec)
  assert.equal(c.goal, 'rust-build')
  assert.equal(c.status, 'pending')
  assert.match(c.prompt, /rust test/)
})

test('pending card never runs cargo', async () => {
  const { b } = builder()
  const c = b.openCard('owner-agent', 'owner', spec)
  const r = await b.build({ ...spec, cardId: c.id })
  assert.equal(r.ok, false)
  assert.match(r.reason, /pending/)
  assert.equal(r.approved, false)
})

test('denied card never runs cargo', async () => {
  const { b, broker } = builder()
  const c = b.openCard('owner-agent', 'owner', spec)
  broker.decide(c.id, 'denied')
  const r = await b.build({ ...spec, cardId: c.id })
  assert.equal(r.reason, 'card is denied')
})

test('unknown card is refused', async () => {
  const { b } = builder()
  const r = await b.build({ ...spec, cardId: 'nope' })
  assert.match(r.reason, /approval card required/)
})

test('approved owner card runs offline cargo test', async () => {
  const { b, broker } = builder()
  const c = b.openCard('owner-agent', 'owner', spec)
  broker.decide(c.id, 'approved')
  const r = await b.build({ ...spec, cardId: c.id })
  assert.equal(r.ok, true)
  assert.equal(r.approved, true)
  assert.deepEqual(r.args, ['test', '--offline'])
  assert.match(r.stdout, /ran:test --offline/)
})

test('release adds flag only for build', async () => {
  const { b, broker } = builder()
  const s = { ...spec, command: 'build' as const, release: true }
  const c = b.openCard('owner-agent', 'owner', s)
  broker.decide(c.id, 'approved')
  const r = await b.build({ ...s, cardId: c.id })
  assert.deepEqual(r.args, ['build', '--offline', '--release'])
})

test('quiet adds flag', async () => {
  const { b, broker } = builder()
  const c = b.openCard('owner-agent', 'owner', { ...spec, quiet: true })
  broker.decide(c.id, 'approved')
  const r = await b.build({ ...spec, quiet: true, cardId: c.id })
  assert.deepEqual(r.args, ['test', '--offline', '--quiet'])
})

test('non-owner approval is refused', async () => {
  const { b, broker } = builder()
  const c = b.openCard('sam', 'friend', spec)
  broker.decide(c.id, 'approved')
  const r = await b.build({ ...spec, cardId: c.id })
  assert.match(r.reason, /owner approval/)
})

test('expired card is refused', async () => {
  let now = at
  const clock = () => new Date(now)
  const broker = new ApprovalBroker({ clock, ttlMs: 1000 })
  const b = new RustBuilder({ cwd, broker, clock, finder: fakeFinder,
    runner: async () => ({ ok: true, stdout: '', stderr: '', code: 0, reason: 'ok' }) })
  const c = b.openCard('owner-agent', 'owner', spec)
  now = new Date(new Date(at).getTime() + 2000).toISOString()
  broker.decide(c.id, 'approved')
  const r = await b.build({ ...spec, cardId: c.id })
  assert.match(r.reason, /expired/)
})

test('path traversal is refused', async () => {
  const { b, broker } = builder()
  const bad = { ...spec, projectDir: '../secret' }
  const c = b.openCard('owner-agent', 'owner', bad)
  broker.decide(c.id, 'approved')
  const r = await b.build({ ...bad, cardId: c.id })
  assert.match(r.reason, /outside project/)
})

test('missing Cargo.toml is refused', async () => {
  const { b, broker } = builder()
  const bad = { ...spec, projectDir: 'test/fixtures/missing-rust' }
  const c = b.openCard('owner-agent', 'owner', bad)
  broker.decide(c.id, 'approved')
  const r = await b.build({ ...bad, cardId: c.id })
  assert.match(r.reason, /Cargo.toml missing/)
})

test('cargo absence is reported without installing', async () => {
  const { b, broker } = builder({ finder: noFinder })
  const c = b.openCard('owner-agent', 'owner', spec)
  broker.decide(c.id, 'approved')
  const r = await b.build({ ...spec, cardId: c.id })
  assert.match(r.reason, /cargo not installed/)
})

test('CLI toolchain check prints status without live call', () => {
  const r = cli(['toolchain', 'check'])
  assert.equal(r.code, 0)
  assert.match(r.lines.join('\n'), /^installed=(true|false)$/m)
  assert.equal(r.lines.at(-1), 'live=false')
})

test('CLI toolchain install refuses', () => {
  const r = cli(['toolchain', 'install'])
  assert.equal(r.code, 2)
  assert.match(r.lines[0], /explicit user authorization/)
})

test('help lists toolchain', () => {
  const r = cli(['help'])
  assert.match(r.lines[0], /toolchain \[check\|install\]/)
})

async function withServer(fn: (url: string, broker: ApprovalBroker) => Promise<void>) {
  const broker = new ApprovalBroker({ clock: () => new Date(at) })
  const rust = new RustBuilder({ cwd, broker, clock: () => new Date(at), finder: fakeFinder,
    runner: async (_cmd, args) => ({ ok: true, stdout: `ran:${args.join(' ')}`, stderr: '', code: 0, reason: 'ok' }) })
  const { server, port } = await startServer({ cwd, port: 0, broker, rust })
  try { await fn(`http://127.0.0.1:${port}`, broker) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('GET /toolchain returns status', async () => {
  await withServer(async url => {
    const j = await fetch(`${url}/toolchain`).then(r => r.json())
    assert.equal(j.live, false)
  })
})

test('POST /toolchain/build opens a card for owner', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/toolchain/build`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...spec, tier: 'owner' }) })
    const j = await r.json()
    assert.equal(r.status, 201)
    assert.equal(j.goal, 'rust-build')
  })
})

test('POST /toolchain/build refuses non-owner', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/toolchain/build`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...spec, tier: 'stranger' }) })
    assert.equal(r.status, 403)
  })
})

test('build card can be approved through /toolchain/approve', async () => {
  await withServer(async url => {
    const card = await fetch(`${url}/toolchain/build`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...spec, tier: 'owner' }) }).then(r => r.json())
    const r = await fetch(`${url}/toolchain/approve`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: card.id, decision: 'approved' }) })
    const j = await r.json()
    assert.equal(j.ok, true)
    assert.deepEqual(j.args, ['test', '--offline'])
  })
})

test('generic /approve refuses build cards', async () => {
  await withServer(async url => {
    const card = await fetch(`${url}/toolchain/build`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...spec, tier: 'owner' }) }).then(r => r.json())
    const r = await fetch(`${url}/approve`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: card.id, decision: 'approved' }) })
    assert.equal(r.status, 409)
    assert.match((await r.json()).error, /toolchain\/approve/)
  })
})

test('UI exposes toolchain controls', () => {
  const html = readFileSync('public/index.html', 'utf8')
  const js = readFileSync('public/app.js', 'utf8')
  assert.match(html, /id="tc-check"/)
  assert.match(js, /live=false/)
})
