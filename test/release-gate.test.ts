import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runReleaseGate, gateText } from '../src/release/gate.ts'
import { AuditTrail } from '../src/audit/trail.ts'
import { buildReport, reportMarkdown } from '../src/audit/report.ts'
import { run } from '../src/cli.ts'

const cwd = process.cwd()
const at = '2026-11-28T00:00:00.000Z'
const clock = () => new Date(at)
const gate = () => runReleaseGate({ cwd, clock, version: 'v26.4.0' })

function cli(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  return { code, lines }
}

test('gate passes on the current tree', () => {
  const r = gate()
  assert.equal(r.passed, true)
  assert.equal(r.checks.filter(c => c.status === 'FAIL').length, 0)
})

test('gate has all named checks', () => {
  const names = gate().checks.map(c => c.name)
  for (const n of ['runtime', 'skills', 'routes', 'offline', 'source-boundary',
    'ui-assets', 'docs', 'evals', 'goal-status', 'audit-chain']) assert.ok(names.includes(n))
})

test('gate uses an injected clock', () => {
  assert.equal(gate().generatedAt, at)
})

test('old runtime is refused', () => {
  const r = runReleaseGate({ cwd, clock, version: 'v18.0.0' })
  assert.equal(r.checks.find(c => c.name === 'runtime')?.status, 'FAIL')
  assert.equal(r.passed, false)
})

test('text output has one line per check plus verdict', () => {
  const lines = gateText(gate()).split('\n')
  assert.equal(lines.length, gate().checks.length + 1)
  assert.equal(lines.at(-1), 'gate: PASS')
})

test('audit chain is skipped when no entries are supplied', () => {
  assert.equal(gate().checks.find(c => c.name === 'audit-chain')?.status, 'SKIP')
})

test('valid audit entries pass the audit-chain check', () => {
  const t = new AuditTrail({ clock })
  t.append({ event: 'one', requestId: 'abcdef1234567890' })
  const r = runReleaseGate({ cwd, clock, version: 'v26.4.0', entries: t.list() })
  assert.equal(r.checks.find(c => c.name === 'audit-chain')?.status, 'PASS')
})

test('tampered audit entries fail the audit-chain check', () => {
  const t = new AuditTrail({ clock })
  t.append({ event: 'one', requestId: 'abcdef1234567890' })
  const bad = t.list().map(e => ({ ...e, summary: 'tampered' }))
  const r = runReleaseGate({ cwd, clock, version: 'v26.4.0', entries: bad })
  assert.equal(r.checks.find(c => c.name === 'audit-chain')?.status, 'FAIL')
})

test('source boundary detects a forbidden pattern', () => {
  const dir = mkdtempSync(join(tmpdir(), 'omi-gate-'))
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'bad.ts'), `const x = fetch('http://TARGET')\n`, 'utf8')
  try {
    const r = runReleaseGate({ cwd: dir, clock, version: 'v26.4.0' })
    assert.equal(r.checks.find(c => c.name === 'source-boundary')?.status, 'FAIL')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('ui-assets check fails when the external assets are missing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'omi-gate-ui-'))
  try {
    const r = runReleaseGate({ cwd: dir, clock, version: 'v26.4.0' })
    assert.equal(r.checks.find(c => c.name === 'ui-assets')?.status, 'FAIL')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('report carries the gate summary', () => {
  const r = buildReport({ cwd, clock, version: '0.2.11' })
  assert.equal(r.gate.passed, true)
  assert.equal(r.gate.checks.length, 10)
})

test('report markdown shows the release gate', () => {
  const md = reportMarkdown(buildReport({ cwd, clock }))
  assert.match(md, /## Release gate/)
  assert.match(md, /result: PASS/)
})

test('CLI gate prints PASS and exits 0', () => {
  const r = cli(['gate'])
  assert.equal(r.code, 0)
  assert.match(r.lines.join('\n'), /gate: PASS$/)
})

test('CLI gate --json emits a parsed result', () => {
  const r = cli(['gate', '--json'])
  assert.equal(r.code, 0)
  const j = JSON.parse(r.lines[0])
  assert.equal(j.passed, true)
  assert.equal(j.checks.length, 10)
})

test('CLI gate refuses a failed check', () => {
  const dir = mkdtempSync(join(tmpdir(), 'omi-gate-cli-'))
  mkdirSync(join(dir, 'src'))
  writeFileSync(join(dir, 'src', 'bad.ts'), `const x = fetch('http://TARGET')\n`, 'utf8')
  const lines: string[] = []
  try {
    const code = run(['gate'], { out: l => lines.push(l), cwd: dir, version: 'v26.4.0' })
    assert.equal(code, 1)
    assert.match(lines.join('\n'), /gate: FAIL$/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('CLI help lists gate', () => {
  const r = cli(['help'])
  assert.match(r.lines[0], /gate \[--json\] \[--file/)
})

test('verify script calls the gate', () => {
  const sh = readFileSync('scripts/verify.sh', 'utf8')
  assert.match(sh, /src\/cli\.ts gate/)
})

test('release gate goal exists and is closed', () => {
  const text = readFileSync('.omh/goals/omi-release-gate.md', 'utf8')
  assert.match(text, /status: closed/)
  assert.equal(existsSync('src/release/gate.ts'), true)
})
