import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { indexAll } from '../assets/registry.ts'
import { ROUTES } from '../api/catalog.ts'
import { describe, type EngineName } from '../engine/connectors.ts'
import { checkToolchain, type ToolchainStatus } from '../build/rust.ts'
import { SCENARIOS } from '../evals/scenarios.ts'
import { runReleaseGate, type GateResult } from '../release/gate.ts'

export interface ReportInput { cwd?: string; clock?: () => Date; version?: string }
export interface GoalLine { file: string; status: string }
export interface AcceptanceReport {
  product: { name: string; version: string; generatedAt: string; mode: 'offline-local' }
  inventory: { skills: number; routes: number; modules: number; testFiles: number }
  toolchain: { rust: ToolchainStatus; claude: Record<string, unknown>; codex: Record<string, unknown> }
  goals: { count: number; closed: number; files: GoalLine[] }
  docs: { present: string[]; missing: string[] }
  boundaries: { liveProvider: false; secrets: false; network: false; publish: false }
  verification: { command: string; evalScenarios: number }
  gate: GateResult
}

function countFiles(dir: string, match: (name: string) => boolean): number {
  if (!existsSync(dir)) return 0
  let n = 0
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) n += countFiles(join(dir, e.name), match)
    else if (match(e.name)) n++
  }
  return n
}

function readGoals(cwd: string): GoalLine[] {
  const dir = join(cwd, '.omh', 'goals')
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter(f => f.endsWith('.md')).sort().map(file => {
    const text = readFileSync(join(dir, file), 'utf8')
    const m = text.match(/status:\s*(\w+)/)
    return { file, status: m?.[1] ?? 'unknown' }
  })
}

const DOCS = ['README.md', 'RUNBOOK.md', 'CHANGELOG.md', 'DELIVERY_MANIFEST.md',
  'LICENSE_INVENTORY.md', 'THIRD_PARTY_NOTICES.md']

export function buildReport(input: ReportInput = {}): AcceptanceReport {
  const cwd = input.cwd ?? process.cwd()
  const clock = input.clock ?? (() => new Date())
  const roots = [{ path: join(cwd, 'skills'), source: 'instinct' },
    { path: join(cwd, '.claude', 'skills'), source: 'omb' }]
  const goals = readGoals(cwd)
  const present = DOCS.filter(f => existsSync(join(cwd, f)))
  const version = input.version ?? '0.2.23'
  const gate = runReleaseGate({ cwd, clock })
  const engine = (name: EngineName) => {
    const d = describe(name) as Record<string, unknown>
    return { binaryFound: d.binaryFound, configFound: d.configFound, live: d.live }
  }
  return {
    product: { name: 'OMI', version, generatedAt: clock().toISOString(), mode: 'offline-local' },
    inventory: {
      skills: indexAll(roots).length,
      routes: ROUTES.length,
      modules: countFiles(join(cwd, 'src'), n => n.endsWith('.ts')),
      testFiles: countFiles(join(cwd, 'test'), n => n.endsWith('.test.ts')),
    },
    toolchain: { rust: checkToolchain(), claude: engine('claude'), codex: engine('codex') },
    goals: { count: goals.length, closed: goals.filter(g => g.status === 'closed').length, files: goals },
    docs: { present, missing: DOCS.filter(f => !present.includes(f)) },
    boundaries: { liveProvider: false, secrets: false, network: false, publish: false },
    verification: { command: 'npm run verify', evalScenarios: SCENARIOS.length },
    gate,
  }
}

export function reportMarkdown(r: AcceptanceReport): string {
  const lines = [
    `# OMI acceptance report — ${r.product.version}`,
    '',
    `- generatedAt: ${r.product.generatedAt}`,
    `- mode: ${r.product.mode}`,
    '',
    '## Inventory',
    `- skills: ${r.inventory.skills}`,
    `- routes: ${r.inventory.routes}`,
    `- modules: ${r.inventory.modules}`,
    `- test files: ${r.inventory.testFiles}`,
    '',
    '## Toolchain',
    `- rust installed: ${r.toolchain.rust.installed} (live: ${r.toolchain.rust.live})`,
    `- claude binary: ${String(r.toolchain.claude.binaryFound)} (live: ${String(r.toolchain.claude.live)})`,
    `- codex binary: ${String(r.toolchain.codex.binaryFound)} (live: ${String(r.toolchain.codex.live)})`,
    '',
    '## Goals and docs',
    `- goals closed: ${r.goals.closed}/${r.goals.count}`,
    `- docs present: ${r.docs.present.length}`,
    '',
    '## Release gate',
    `- result: ${r.gate.passed ? 'PASS' : 'FAIL'}`,
    `- checks: ${r.gate.checks.map(c => `${c.name}=${c.status}`).join(', ')}`,
    '',
    '## Boundaries',
    '- live provider: false',
    '- secrets: false',
    '- network: false',
    '- publish: false',
    '',
    `Verification: \`${r.verification.command}\` (${r.verification.evalScenarios} eval scenarios).`,
    '',
  ]
  return lines.join('\n')
}
