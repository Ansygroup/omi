import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HTTP_LIMITS, applyHttpLimits } from '../src/server/limits.ts'
import { startServer } from '../src/server/http.ts'
import { run } from '../src/cli.ts'

const cwd = process.cwd()

test('limits are finite and bounded', () => {
  assert.equal(HTTP_LIMITS.requestTimeoutMs, 15000)
  assert.equal(HTTP_LIMITS.headersTimeoutMs, 10000)
  assert.equal(HTTP_LIMITS.keepAliveTimeoutMs, 5000)
  assert.equal(HTTP_LIMITS.maxRequestsPerSocket, 100)
  assert.equal(HTTP_LIMITS.maxHeaderSize, 16384)
  assert.ok(HTTP_LIMITS.headersTimeoutMs < HTTP_LIMITS.requestTimeoutMs)
})

test('applyHttpLimits sets every runtime property', () => {
  const seen: Record<string, number> = {}
  applyHttpLimits({
    set requestTimeout(v: number) { seen.requestTimeout = v },
    set headersTimeout(v: number) { seen.headersTimeout = v },
    set keepAliveTimeout(v: number) { seen.keepAliveTimeout = v },
    set maxRequestsPerSocket(v: number) { seen.maxRequestsPerSocket = v },
  })
  assert.deepEqual(seen, {
    requestTimeout: HTTP_LIMITS.requestTimeoutMs,
    headersTimeout: HTTP_LIMITS.headersTimeoutMs,
    keepAliveTimeout: HTTP_LIMITS.keepAliveTimeoutMs,
    maxRequestsPerSocket: HTTP_LIMITS.maxRequestsPerSocket,
  })
})

test('live server reports the configured limits', async () => {
  const { server } = await startServer({ cwd, port: 0 })
  try {
    assert.equal(server.requestTimeout, HTTP_LIMITS.requestTimeoutMs)
    assert.equal(server.headersTimeout, HTTP_LIMITS.headersTimeoutMs)
    assert.equal(server.keepAliveTimeout, HTTP_LIMITS.keepAliveTimeoutMs)
    assert.equal(server.maxRequestsPerSocket, HTTP_LIMITS.maxRequestsPerSocket)
    assert.equal(server.maxHeaderSize, HTTP_LIMITS.maxHeaderSize)
  } finally { await new Promise<void>(ok => server.close(() => ok())) }
})

test('doctor prints the http limits', () => {
  const lines: string[] = []
  const code = run(['doctor'], { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  assert.equal(code, 0)
  assert.match(lines.join('\n'), /http_limits=15000\/10000\/5000\/100\/16384/)
})
