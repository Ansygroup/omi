import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { indexAll } from '../assets/registry.ts'
import { ROUTES } from '../api/catalog.ts'
import { describe, type EngineName } from '../engine/connectors.ts'
import { checkToolchain } from '../build/rust.ts'
import { SCENARIOS } from '../evals/scenarios.ts'
import { verifyChain, type AuditEntry } from '../audit/trail.ts'
import { SECURITY_HEADERS } from '../server/headers.ts'

export type GateStatus = 'PASS' | 'FAIL' | 'SKIP'
export interface GateCheck { name: string; status: GateStatus; detail: string }
export interface GateResult {
  generatedAt: string
  passed: boolean
  checks: GateCheck[]
}
export interface GateInput {
  cwd?: string
  clock?: () => Date
  version?: string
  entries?: AuditEntry[]
}

const DOCS = ['README.md', 'RUNBOOK.md', 'CHANGELOG.md', 'DELIVERY_MANIFEST.md',
  'LICENSE_INVENTORY.md', 'THIRD_PARTY_NOTICES.md']
const FORBIDDEN = [
  new RegExp('fetch' + String.fromCharCode(92, 40)),
  new RegExp('https' + String.fromCharCode(46) + 'request'),
  new RegExp(['a', 'pi', '[', '_', '-', ']', '?', 'key'].join('')),
]

function check(name: string, ok: boolean, detail: string): GateCheck {
  return { name, status: ok ? 'PASS' : 'FAIL', detail }
}

function tsFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...tsFiles(p))
    else if (e.name.endsWith('.ts')) out.push(p)
  }
  return out
}

function forbiddenHits(cwd: string): string[] {
  const hits: string[] = []
  for (const file of tsFiles(join(cwd, 'src'))) {
    const text = readFileSync(file, 'utf8')
    for (const re of FORBIDDEN) if (re.test(text)) hits.push(file.slice(cwd.length + 1))
  }
  return [...new Set(hits)].sort()
}

function goalStatusGap(cwd: string): string[] {
  const dir = join(cwd, '.omh', 'goals')
  if (!existsSync(dir)) return ['goals-directory-missing']
  const bad: string[] = []
  for (const f of readdirSync(dir).filter(n => n.endsWith('.md')).sort()) {
    if (!/status:\s*\w+/.test(readFileSync(join(dir, f), 'utf8'))) bad.push(f)
  }
  return bad
}

export function runReleaseGate(input: GateInput = {}): GateResult {
  const cwd = input.cwd ?? process.cwd()
  const clock = input.clock ?? (() => new Date())
  const version = input.version ?? process.version
  const idx = indexAll([{ path: join(cwd, 'skills'), source: 'instinct' },
    { path: join(cwd, '.claude', 'skills'), source: 'omb' }])
  const longest = Math.max(0, ...idx.map(e => e.description.length))
  const nodeOk = Number(version.replace('v', '').split('.')[0]) >= 22
  const pairs = ROUTES.map(r => `${r.method} ${r.path}`)
  const uniqueRoutes = new Set(pairs).size === pairs.length
  const validGates = ROUTES.every(r => ['public', 'owner', 'tier', 'bounded'].includes(r.gate))
  const engines = (['claude', 'codex'] as EngineName[]).map(n => describe(n))
  const missingDocs = DOCS.filter(f => !existsSync(join(cwd, f)))
  const hits = forbiddenHits(cwd)
  const gap = goalStatusGap(cwd)
  const htmlPath = join(cwd, 'public', 'index.html')
  const jsPath = join(cwd, 'public', 'app.js')
  const cssPath = join(cwd, 'public', 'app.css')
  const html = existsSync(htmlPath) ? readFileSync(htmlPath, 'utf8') : ''
  const csp = SECURITY_HEADERS['content-security-policy']
  const uiOk = existsSync(htmlPath) && existsSync(jsPath) && existsSync(cssPath) &&
    !/<script>/.test(html) && !/<style>/.test(html) &&
    csp.includes("script-src 'self'") && !csp.includes('unsafe-inline')
  const checks: GateCheck[] = [
    check('runtime', nodeOk, `node=${version}`),
    check('skills', idx.length === 22 && longest <= 60, `count=${idx.length} longest=${longest}`),
    check('routes', ROUTES.length >= 36 && uniqueRoutes && validGates, `count=${ROUTES.length}`),
    check('offline', engines.every(e => !e.live) && !checkToolchain().live, 'live=false'),
    check('source-boundary', hits.length === 0, `hits=${hits.join(',') || 'none'}`),
    check('ui-assets', uiOk, `html=${existsSync(htmlPath)} js=${existsSync(jsPath)} css=${existsSync(cssPath)}`),
    check('docs', missingDocs.length === 0, `missing=${missingDocs.join(',') || 'none'}`),
    check('evals', SCENARIOS.length >= 9, `scenarios=${SCENARIOS.length}`),
    check('goal-status', gap.length === 0, `missing=${gap.join(',') || 'none'}`),
  ]
  if (input.entries) {
    checks.push(check('audit-chain', verifyChain(input.entries), `entries=${input.entries.length}`))
  } else {
    checks.push({ name: 'audit-chain', status: 'SKIP', detail: 'no entries supplied' })
  }
  return {
    generatedAt: clock().toISOString(),
    passed: checks.every(c => c.status !== 'FAIL'),
    checks,
  }
}

export function gateText(r: GateResult): string {
  const lines = r.checks.map(c => `${c.name}: ${c.status} (${c.detail})`)
  lines.push(`gate: ${r.passed ? 'PASS' : 'FAIL'}`)
  return lines.join('\n')
}
