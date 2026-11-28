import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildReport, reportMarkdown } from '../src/audit/report.ts'
import { routeCount } from '../src/api/catalog.ts'
import { run } from '../src/cli.ts'
import { startServer } from '../src/server/http.ts'

const cwd = process.cwd()
const clock = () => new Date('2026-11-28T00:00:00.000Z')
const report = () => buildReport({ cwd, clock, version: '0.2.10' })

function cli(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  return { code, lines }
}

test('report is deterministic with an injected clock', () => {
  assert.deepEqual(report(), report())
})

test('product is offline-local', () => {
  const r = report()
  assert.equal(r.product.name, 'OMI')
  assert.equal(r.product.version, '0.2.10')
  assert.equal(r.product.mode, 'offline-local')
  assert.equal(r.product.generatedAt, '2026-11-28T00:00:00.000Z')
})

test('inventory counts local artifacts', () => {
  const r = report()
  assert.equal(r.inventory.skills, 22)
  assert.equal(r.inventory.routes, routeCount())
  assert.ok(r.inventory.modules > 0)
  assert.ok(r.inventory.testFiles > 0)
})

test('toolchain reports no live engine', () => {
  const r = report()
  assert.equal(r.toolchain.rust.live, false)
  assert.equal(r.toolchain.claude.live, false)
  assert.equal(r.toolchain.codex.live, false)
})

test('goals are discovered with statuses', () => {
  const r = report()
  assert.ok(r.goals.count > 0)
  assert.ok(r.goals.closed > 0)
  assert.ok(r.goals.files.some(g => g.status === 'closed'))
})

test('docs inventory detects present files', () => {
  const r = report()
  assert.ok(r.docs.present.includes('README.md'))
  assert.ok(r.docs.present.includes('DELIVERY_MANIFEST.md'))
})

test('boundaries are all false', () => {
  const r = report()
  assert.deepEqual(r.boundaries, { liveProvider: false, secrets: false, network: false, publish: false })
})

test('verification names the one command and eval count', () => {
  const r = report()
  assert.equal(r.verification.command, 'npm run verify')
  assert.equal(r.verification.evalScenarios, 9)
})

test('markdown includes all major sections', () => {
  const md = reportMarkdown(report())
  for (const h of ['# OMI acceptance report', '## Inventory', '## Toolchain', '## Goals and docs', '## Boundaries'])
    assert.ok(md.includes(h), `missing ${h}`)
})

test('markdown states the four boundaries', () => {
  const md = reportMarkdown(report())
  assert.match(md, /live provider: false/)
  assert.match(md, /secrets: false/)
  assert.match(md, /network: false/)
  assert.match(md, /publish: false/)
})

test('report contains no secret-like marker', () => {
  const text = JSON.stringify(report())
  assert.doesNotMatch(text, /ANTHROPIC_API_KEY|OPENAI_API_KEY/)
})

test('CLI report --json emits a parsed object', () => {
  const r = cli(['report', '--json'])
  assert.equal(r.code, 0)
  assert.equal(JSON.parse(r.lines[0]).product.mode, 'offline-local')
})

test('CLI report --md emits markdown', () => {
  const r = cli(['report', '--md'])
  assert.equal(r.code, 0)
  assert.match(r.lines[0], /^# OMI acceptance report/)
})

test('help lists report', () => {
  const r = cli(['help'])
  assert.match(r.lines[0], /report \[--json\|--md\]/)
})

async function withServer(fn: (url: string) => Promise<void>) {
  const { server, port } = await startServer({ cwd, port: 0 })
  try { await fn(`http://127.0.0.1:${port}`) }
  finally { await new Promise<void>(ok => server.close(() => ok())) }
}

test('GET /report returns the same shape', async () => {
  await withServer(async url => {
    const j = await fetch(`${url}/report`).then(r => r.json())
    assert.equal(j.product.name, 'OMI')
    assert.equal(typeof j.goals.closed, 'number')
  })
})

test('report endpoint does not claim a live provider', async () => {
  await withServer(async url => {
    const text = await fetch(`${url}/report`).then(r => r.text())
    assert.doesNotMatch(text, /"liveProvider":true/)
  })
})

test('UI exposes report controls', () => {
  const html = readFileSync('public/index.html', 'utf8')
  assert.match(html, /id="report-show"/)
  assert.match(html, /id="report-status"/)
})
