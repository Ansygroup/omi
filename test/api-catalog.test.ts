import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROUTES, routeCount, findRoute, openapi } from '../src/api/catalog.ts'
import { run } from '../src/cli.ts'
import { startServer } from '../src/server/http.ts'

const cwd = process.cwd()

function cli(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  return { code, lines }
}

test('route catalog has every implemented group', () => {
  const paths = ROUTES.map(r => r.path)
  for (const p of ['/chat', '/approve', '/routines', '/memory', '/team/export', '/bots', '/channels', '/onboard', '/state', '/metrics'])
    assert.ok(paths.includes(p), `missing ${p}`)
})

test('routeCount matches ROUTES length', () => {
  assert.equal(routeCount(), ROUTES.length)
})

test('findRoute locates a known route', () => {
  assert.equal(findRoute('POST', '/chat')?.gate, 'tier')
})

test('findRoute returns undefined for unknown', () => {
  assert.equal(findRoute('DELETE', '/chat'), undefined)
})

test('openapi exposes a 3.0 spec with all paths', () => {
  const s = openapi()
  assert.equal(s.openapi, '3.0.3')
  assert.equal(Object.keys(s.paths).length, new Set(ROUTES.map(r => r.path)).size)
})

test('openapi includes gate and responses', () => {
  const s: any = openapi()
  assert.equal(s.paths['/chat'].post['x-gate'], 'tier')
  assert.ok(s.paths['/chat'].post.responses['429'])
})

test('CLI api lists routes and count', () => {
  const r = cli(['api'])
  assert.equal(r.code, 0)
  assert.equal(r.lines.at(-1), `routes=${routeCount()}`)
})

test('CLI api --json emits a spec', () => {
  const r = cli(['api', '--json'])
  assert.equal(r.code, 0)
  assert.equal(JSON.parse(r.lines[0]).openapi, '3.0.3')
})

test('help lists api', () => {
  const r = cli(['help'])
  assert.match(r.lines[0], /api \[--json\]/)
})

async function withServer(fn: (url: string) => Promise<void>) {
  const { server, port } = await startServer({ cwd, port: 0 })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('GET /routes returns catalog JSON', async () => {
  await withServer(async url => {
    const j = await fetch(`${url}/routes`).then(r => r.json())
    assert.equal(j.length, routeCount())
  })
})

test('GET /openapi.json returns spec', async () => {
  await withServer(async url => {
    const j = await fetch(`${url}/openapi.json`).then(r => r.json())
    assert.equal(j.openapi, '3.0.3')
  })
})

test('catalog endpoints do not appear as unknown', async () => {
  await withServer(async url => {
    assert.equal((await fetch(`${url}/routes`)).status, 200)
    assert.equal((await fetch(`${url}/openapi.json`)).status, 200)
  })
})

test('UI exposes API region', () => {
  const html = readFileSync('public/index.html', 'utf8')
  const js = readFileSync('public/app.js', 'utf8')
  assert.match(html, /id="api"/)
  assert.match(js, /مسارات API/)
})
