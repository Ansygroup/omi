import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SECURITY_HEADERS, applySecurityHeaders } from '../src/server/headers.ts'
import { startServer } from '../src/server/http.ts'
import { findRoute } from '../src/api/catalog.ts'

const cwd = process.cwd()
async function withServer(fn: (url: string) => Promise<void>) {
  const { server, port } = await startServer({ cwd, port: 0 })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('header set contains the required controls', () => {
  for (const k of ['content-security-policy', 'x-content-type-options', 'x-frame-options',
    'referrer-policy', 'cache-control', 'permissions-policy', 'cross-origin-resource-policy'])
    assert.ok(k in SECURITY_HEADERS, `missing ${k}`)
})

test('CSP forbids inline scripts and plugins', () => {
  const csp = SECURITY_HEADERS['content-security-policy']
  assert.match(csp, /script-src 'self'/)
  assert.doesNotMatch(csp, /script-src[^;]*unsafe-inline/)
  assert.match(csp, /object-src 'none'/)
  assert.match(csp, /frame-ancestors 'none'/)
})

test('applySecurityHeaders sets each header on a response', () => {
  const seen: Record<string, string> = {}
  applySecurityHeaders({ setHeader: (k: string, v: string) => { seen[k] = v } })
  assert.equal(seen['x-frame-options'], 'DENY')
  assert.equal(seen['x-content-type-options'], 'nosniff')
})

test('JSON responses carry the security headers', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/health`)
    assert.equal(r.headers.get('x-frame-options'), 'DENY')
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(r.headers.get('referrer-policy'), 'no-referrer')
    assert.equal(r.headers.get('cache-control'), 'no-store')
  })
})

test('UI response carries a strict CSP', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/ui`)
    const csp = r.headers.get('content-security-policy') ?? ''
    assert.match(csp, /script-src 'self'/)
    assert.doesNotMatch(csp, /unsafe-inline/)
  })
})

test('external script is served with JavaScript content type', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/app.js`)
    assert.equal(r.status, 200)
    assert.match(r.headers.get('content-type') ?? '', /text\/javascript/)
    assert.match(await r.text(), /getElementById\('log'\)/)
  })
})

test('external stylesheet is served with CSS content type', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/app.css`)
    assert.equal(r.status, 200)
    assert.match(r.headers.get('content-type') ?? '', /text\/css/)
    assert.match(await r.text(), /body\{font-family/)
  })
})

test('asset responses also carry the CSP', async () => {
  await withServer(async url => {
    const r = await fetch(`${url}/app.js`)
    assert.match(r.headers.get('content-security-policy') ?? '', /default-src 'self'/)
  })
})

test('HTML has no inline script or style', () => {
  const html = readFileSync('public/index.html', 'utf8')
  assert.doesNotMatch(html, /<script>/)
  assert.doesNotMatch(html, /<style>/)
  assert.match(html, /src="\/app\.js"/)
  assert.match(html, /href="\/app\.css"/)
})

test('asset routes are in the catalog', () => {
  assert.ok(findRoute('GET', '/app.js'))
  assert.ok(findRoute('GET', '/app.css'))
})

test('external script still implements chat controls', () => {
  const js = readFileSync('public/app.js', 'utf8')
  assert.match(js, /getElementById\('send'\)/)
  assert.match(js, /\/approve/)
  assert.match(js, /\/toolchain/)
})
