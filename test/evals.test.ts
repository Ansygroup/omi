import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SCENARIOS, runScenario, localRequest, type EvalRequest, type EvalResponse } from '../src/evals/scenarios.ts'
import { run, runEvals } from '../src/cli.ts'
import { startServer } from '../src/server/http.ts'

const cwd = process.cwd()

test('nine golden scenarios are defined', () => {
  assert.equal(SCENARIOS.length, 9)
  assert.deepEqual(SCENARIOS.map(s => s.name), [
    'chat-owner-closed', 'stranger-approval', 'routine-paused-then-due', 'memory-owner-only',
    'security-headers', 'origin-guard', 'audit-chain', 'state-backup-restore', 'privacy-sweep',
  ])
})

test('runScenario reports pass when all checks pass', async () => {
  const good: EvalRequest = async () => ({ status: 200, json: {}, requestId: 'abcdef1234567890', headers: {} })
  const s = { name: 'stub', run: async () => [{ label: 'ok', ok: true }] }
  const r = await runScenario(s, good)
  assert.equal(r.passed, true)
})

test('runScenario reports fail and keeps the failed label', async () => {
  const s = { name: 'stub', run: async () => [{ label: 'cycle closed', ok: false, detail: 'denied' }] }
  const r = await runScenario(s, async () => ({ status: 200, json: {}, requestId: 'abcdef1234567890', headers: {} }))
  assert.equal(r.passed, false)
  assert.equal(r.checks[0].label, 'cycle closed')
})

test('localRequest uses loopback only', async () => {
  let ticks = 0
  const clock = () => new Date(Date.now() + ticks++ * 2000)
  const { server, port } = await startServer({ cwd, port: 0, clock })
  try {
    const r = await localRequest(`http://127.0.0.1:${port}`)('/health')
    assert.equal(r.status, 200)
    assert.match(r.requestId, /^[a-f0-9]{16}$/)
  } finally { await new Promise<void>(ok => server.close(() => ok())) }
})

test('CLI eval runs all nine scenarios and exits 0', async () => {
  const lines: string[] = []
  const code = await runEvals([], { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  assert.equal(code, 0)
  assert.equal(lines.filter(l => l.endsWith(': PASS')).length, 9)
  assert.equal(lines.at(-1), 'evals: 9/9')
})

test('sync CLI points eval to the async entrypoint', () => {
  const lines: string[] = []
  const code = run(['eval'], { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  assert.equal(code, 2)
  assert.match(lines[0], /node src\/cli\.ts eval/)
})

test('help lists eval', () => {
  const lines: string[] = []
  run(['help'], { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  assert.match(lines[0], /eval \[--json\]/)
})

function scenario(name: string) {
  const s = SCENARIOS.find(x => x.name === name)
  assert.ok(s, `missing ${name}`)
  return s!
}

function queued(responses: EvalResponse[]): EvalRequest {
  let i = 0
  return async () => responses[i++]
}

const okResponse = (headers: Record<string, string> = {}, json: any = {}): EvalResponse => ({
  status: 200, json, requestId: 'abcdef1234567890', headers,
})

test('security-headers scenario checks strict CSP', async () => {
  const r = await runScenario(scenario('security-headers'), queued([okResponse({
    'content-security-policy': "default-src 'self'; script-src 'self'; object-src 'none'",
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
  })]))
  assert.equal(r.passed, true)
})

test('security-headers scenario rejects unsafe inline', async () => {
  const r = await runScenario(scenario('security-headers'), queued([okResponse({
    'content-security-policy': "script-src 'self' 'unsafe-inline'",
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
  })]))
  assert.equal(r.passed, false)
  assert.ok(r.checks.some(c => c.label === 'no unsafe inline' && !c.ok))
})

test('origin-guard scenario accepts plain and refuses hostile origin', async () => {
  const r = await runScenario(scenario('origin-guard'), queued([
    okResponse(),
    { status: 403, json: { reason: 'origin not loopback' }, requestId: 'abcdef1234567890', headers: {} },
  ]))
  assert.equal(r.passed, true)
})

test('audit-chain scenario checks verified entries', async () => {
  const r = await runScenario(scenario('audit-chain'), queued([
    okResponse(),
    okResponse({}, { verified: true, entries: [{ event: 'request_completed' }] }),
  ]))
  assert.equal(r.passed, true)
})

test('CLI eval --json emits a parsed result', async () => {
  const lines: string[] = []
  const code = await runEvals(['--json'], { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  assert.equal(code, 0)
  const j = JSON.parse(lines[0])
  assert.equal(j.passed, 9)
  assert.equal(j.total, 9)
  assert.equal(j.results.length, 9)
})

test('state-backup-restore scenario follows the latest generation', async () => {
  const r = await runScenario(scenario('state-backup-restore'), queued([
    okResponse({}, { latest: 3 }),
    okResponse({}, { entries: [{ generation: 3 }] }),
    okResponse({}, { restored: 3 }),
  ]))
  assert.equal(r.passed, true)
})

test('state-backup-restore scenario fails on a missing generation', async () => {
  const r = await runScenario(scenario('state-backup-restore'), queued([
    okResponse({}, { latest: 2 }),
    okResponse({}, { entries: [] }),
    okResponse({}, { restored: 2 }),
  ]))
  assert.equal(r.passed, false)
  assert.ok(r.checks.some(c => c.label === 'generation listed' && !c.ok))
})

test('privacy-sweep scenario checks owner gating and receipt', async () => {
  const r = await runScenario(scenario('privacy-sweep'), queued([
    { status: 403, json: {}, requestId: 'abcdef1234567890', headers: {} },
    okResponse({}, { removedNotes: [] }),
    okResponse({}, { counts: { receipts: 1 } }),
  ]))
  assert.equal(r.passed, true)
})

test('privacy-sweep scenario fails when non-owner is allowed', async () => {
  const r = await runScenario(scenario('privacy-sweep'), queued([
    okResponse(),
    okResponse({}, { removedNotes: [] }),
    okResponse({}, { counts: { receipts: 1 } }),
  ]))
  assert.equal(r.passed, false)
  assert.ok(r.checks.some(c => c.label === 'non-owner refused' && !c.ok))
})
