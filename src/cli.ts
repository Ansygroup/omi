import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { indexAll, select } from './assets/registry.ts'
import { gate } from './verification/evidence.ts'
import { loadLedger, saveLedger } from './verification/store.ts'
import { append, PHASES, type LedgerRow, type Phase } from './delegation/ledger.ts'
import { flags } from './config/flags.ts'
import { FakeEngine, runCycle } from './engine/fake.ts'
import { startServer } from './server/http.ts'
import { nodeRunner } from './engine/runner.ts'
import { RealEngine } from './engine/real.ts'
import { CONNECTORS, available, describe, safeEnv, requireOptIn, type EngineName } from './engine/connectors.ts'
import { inside } from './security/limits.ts'
import { ROUTES, openapi } from './api/catalog.ts'
import { checkToolchain, installRust } from './build/rust.ts'
import { buildReport, reportMarkdown } from './audit/report.ts'
import { loadAudit, verifyChain } from './audit/trail.ts'
import { loadState, saveState } from './state/persist.ts'
import { MemoryStore } from './memory/store.ts'
import { exportPrivacy, eraseNotes, loadReceipts, saveReceipts } from './privacy/records.ts'
import { sweepPrivacy, RETENTION } from './privacy/retention.ts'
import { HTTP_LIMITS } from './server/limits.ts'
import { backupState, listBackups, restoreBackup } from './state/backup.ts'
import { runReleaseGate, gateText } from './release/gate.ts'
import { buildBundle, saveBundle, loadBundle, verifyBundle, bundleText } from './delivery/bundle.ts'
import { SCENARIOS, localRequest, runScenario } from './evals/scenarios.ts'
import { startServer as startEvalServer } from './server/http.ts'

export interface CliDeps { out?: (line: string) => void; cwd?: string; version?: string }

function roots(cwd: string) {
  return [{ path: join(cwd, 'skills'), source: 'open-instinct' },
          { path: join(cwd, '.claude', 'skills'), source: 'openmausbot' }]
}

function safePath(cwd: string, file: string): string {
  return inside(cwd, file)
}

export async function runDemo(args: string[], deps: CliDeps = {}): Promise<number> {
  const out = deps.out ?? console.log
  const cwd = deps.cwd ?? process.cwd()
  const idx = indexAll(roots(cwd))
  const prompt = args.length ? args.join(' ') : 'deploy a web app'
  const skill = select(idx, prompt) ?? undefined
  const res = await runCycle(
    { prompt, actor: 'owner-agent', tier: 'owner', skill, goal: 'demo' },
    { engine: new FakeEngine(), grants: [] },
  )
  for (const r of res.rows.filter(r => r.phase !== 'goal')) out(`${r.phase}: ok (${r.handle})`)
  out(`goal: ${res.status}`)
  return res.status === 'closed' && res.releaseOk ? 0 : 1
}

export async function runServe(args: string[], deps: CliDeps = {}): Promise<number> {
  const out = deps.out ?? console.log
  const cwd = deps.cwd ?? process.cwd()
  const p = args.indexOf('--port')
  const port = p >= 0 ? Number(args[p + 1]) : 0
  if (!Number.isFinite(port) || port < 0) { out('invalid --port'); return 1 }
  const { server, port: actual } = await startServer({ cwd, port })
  out(`listening on http://127.0.0.1:${actual}`)
  out('end with Ctrl-C')
  return server.listening ? 0 : 1
}

export async function runProbe(args: string[], deps: CliDeps = {}): Promise<number> {
  const out = deps.out ?? console.log
  const cwd = deps.cwd ?? process.cwd()
  const prompt = args.length ? args.join(' ') : 'hello'
  const engine = new RealEngine(nodeRunner(cwd, ['test/fixtures/echo-cli.mjs']), process.execPath, ['test/fixtures/echo-cli.mjs'])
  const r = await engine.run({ prompt, actor: 'owner-agent', tier: 'owner' })
  out(`probe: ${r.reply}`)
  return r.reply === `echo:${prompt}` ? 0 : 1
}

export async function runEvals(args: string[], deps: CliDeps = {}): Promise<number> {
  const out = deps.out ?? console.log
  const cwd = deps.cwd ?? process.cwd()
  let ticks = 0
  const clock = () => new Date(Date.now() + ticks++ * 2000)
  const { server, port } = await startEvalServer({ cwd, port: 0, clock })
  try {
    const call = localRequest(`http://127.0.0.1:${port}`)
    const jsonMode = args[0] === '--json'
    const results: Array<{ name: string; passed: boolean; checks: unknown[] }> = []
    let passed = 0
    for (const s of SCENARIOS) {
      const r = await runScenario(s, call)
      results.push(r)
      if (!jsonMode) {
        out(`${r.name}: ${r.passed ? 'PASS' : 'FAIL'}`)
        for (const c of r.checks) if (!c.ok) out(`  ! ${c.label} (${c.detail ?? ''})`)
      }
      if (r.passed) passed++
    }
    if (jsonMode) out(JSON.stringify({ passed, total: SCENARIOS.length, results }))
    else out(`evals: ${passed}/${SCENARIOS.length}`)
    return passed === SCENARIOS.length ? 0 : 1
  } finally { await new Promise<void>(ok => server.close(() => ok())) }
}

export function run(argv: string[], deps: CliDeps = {}): number {
  const out = deps.out ?? console.log
  const cwd = deps.cwd ?? process.cwd()
  const version = deps.version ?? process.version
  const [cmd, ...args] = argv

  if (cmd === 'demo') { out('use: node src/cli.ts demo [prompt]'); return 2 }
  if (cmd === 'serve') { out('use: node src/cli.ts serve [--port N]'); return 2 }
  if (cmd === 'probe') { out('use: node src/cli.ts probe [text]'); return 2 }
  if (cmd === 'eval') { out('use: node src/cli.ts eval'); return 2 }
  if (cmd === 'toolchain') {
    if (args[0] === 'install') {
      try { installRust() } catch (e) { out(String(e)); return 2 }
      return 2
    }
    const s = checkToolchain()
    out(`installed=${s.installed}`)
    out(`rustc=${s.rustc ?? 'not found'}`)
    out(`cargo=${s.cargo ?? 'not found'}`)
    out(`rustup=${s.rustup ?? 'not found'}`)
    out('live=false')
    return 0
  }
  if (cmd === 'audit') {
    const i = args.indexOf('--file')
    const file = i >= 0 ? args[i + 1] : 'data/audit.json'
    const l = args.indexOf('--limit')
    const limit = l >= 0 ? Number(args[l + 1]) : 20
    try {
      const entries = loadAudit(cwd, file)
      out(`verified=${verifyChain(entries)}`)
      for (const e of entries.slice(-Math.max(0, Math.min(limit, 100)))) {
        out(`${e.seq} ${e.at} ${e.event} ${e.requestId} ${e.statusClass ?? ''} ${e.summary ?? ''}`.trim())
      }
      out(`entries=${entries.length}`)
      return verifyChain(entries) ? 0 : 1
    } catch (e) { out(String(e)); return 1 }
  }
  if (cmd === 'bundle') {
    const i = args.indexOf('--file')
    const file = i >= 0 ? args[i + 1] : 'data/bundle.json'
    try {
      if (args[0] === 'build') {
        const b = buildBundle({ cwd, version: '0.2.23' })
        const p = saveBundle(cwd, file, b)
        out(bundleText(b))
        out(`saved=${p.slice(cwd.length + 1)}`)
        return b.manifest.gatePassed ? 0 : 1
      }
      if (args[0] === 'verify') {
        const b = loadBundle(cwd, file)
        const checks = verifyBundle(b)
        for (const c of checks) out(`${c.path}: ${c.ok ? 'ok' : 'tampered'}`)
        out(bundleText(b))
        return checks.every(c => c.ok) && b.manifest.gatePassed ? 0 : 1
      }
      out('use: omi bundle <build|verify> [--file f.json]')
      return 2
    } catch (e) { out(String(e)); return 1 }
  }
  if (cmd === 'gate') {
    const i = args.indexOf('--file')
    const entries = i >= 0 ? loadAudit(safePath(cwd, args[i + 1] ?? 'data/audit.json')) : undefined
    const r = runReleaseGate({ cwd, version, entries })
    out(args[0] === '--json' ? JSON.stringify(r) : gateText(r))
    return r.passed ? 0 : 1
  }
  if (cmd === 'report') {
    const r = buildReport({ cwd, version: '0.2.23' })
    out(args[0] === '--json' ? JSON.stringify(r) : reportMarkdown(r))
    return 0
  }
  if (cmd === 'api') {
    if (args[0] === '--json') { out(JSON.stringify(openapi())); return 0 }
    for (const r of ROUTES) out(`${r.method.padEnd(4)} ${r.path.padEnd(18)} ${r.gate.padEnd(7)} ${r.summary}`)
    out(`routes=${ROUTES.length}`)
    return 0
  }

  if (cmd === 'engine') {
    const sub = args[0] ?? 'list'
    if (sub === 'list') { for (const n of Object.keys(CONNECTORS)) out(n); return 0 }
    const name = args[1] as EngineName
    if (!(name in CONNECTORS)) { out('engine must be claude or codex'); return 1 }
    if (sub === 'check') {
      const d = describe(name)
      out(`binary=${d.binaryFound} config=${d.configFound} baseArgs=${d.baseArgs.join(' ')} live=${d.live}`)
      return available(name) ? 0 : 1
    }
    if (sub === 'dry-run') {
      const prompt = args.slice(2).join(' ') || 'hello'
      const d = describe(name)
      out(`${d.command} ${d.baseArgs.join(' ')} -- "${prompt}"`)
      out(`env_keys=${Object.keys(safeEnv()).join(',')}`)
      out('live=false')
      return 0
    }
    if (sub === 'live') {
      out('live provider calls require explicit user opt-in; not executed')
      return 2
    }
    out('omi engine <list|check|dry-run|live> [claude|codex] [prompt]')
    return 1
  }

  if (cmd === 'doctor') {
    const idx = indexAll(roots(cwd))
    const longest = Math.max(0, ...idx.map(e => e.description.length))
    const nodeOk = Number(version.replace('v', '').split('.')[0]) >= 22
    const ok = nodeOk && idx.length > 0 && longest <= 60
    out(`node=${version} ok=${nodeOk}`)
    out(`skills=${idx.length} longest_description=${longest}`)
    out(`flags_on=${Object.values(flags).filter(Boolean).length}`)
    out(`http_limits=${HTTP_LIMITS.requestTimeoutMs}/${HTTP_LIMITS.headersTimeoutMs}/${HTTP_LIMITS.keepAliveTimeoutMs}/${HTTP_LIMITS.maxRequestsPerSocket}/${HTTP_LIMITS.maxHeaderSize}`)
    out(ok ? 'doctor: OK' : 'doctor: FAIL')
    return ok ? 0 : 1
  }

  if (cmd === 'skills') {
    const idx = indexAll(roots(cwd))
    const query = args.join(' ')
    if (query) {
      const name = select(idx, query)
      out(name ?? 'no match')
      return name ? 0 : 1
    }
    out(idx.map(e => e.name).join('\n'))
    out(`total=${idx.length}`)
    return 0
  }

  if (cmd === 'privacy') {
    const sub = args[0]
    const flag = (n: string) => args[args.indexOf(n) + 1]
    const file = flag('--file') || 'data/state.json'
    const receiptsFile = flag('--receipts') || 'data/privacy-receipts.json'
    try {
      const store = new MemoryStore()
      store.import(loadState(cwd, file).memory)
      if (sub === 'export') {
        out(JSON.stringify(exportPrivacy(store, loadReceipts(cwd, receiptsFile))))
        return 0
      }
      if (sub === 'sweep') {
        const result = sweepPrivacy(store, loadReceipts(cwd, receiptsFile), new Date())
        saveState(cwd, file, { ...loadState(cwd, file), memory: store.snapshot() })
        saveReceipts(cwd, receiptsFile, result.keptReceipts)
        out(`removedNotes=${result.removedNotes.length}`)
        out(`expiredReceipts=${result.expiredReceipts.length}`)
        out(`receipts=${result.keptReceipts.length}`)
        out(`policy=user:${RETENTION.memoryUserDays}d environment:${RETENTION.memoryEnvironmentDays}d receipts:${RETENTION.receiptDays}d`)
        return 0
      }
      if (sub === 'erase') {
        const raw = flag('--ids')
        const ids = raw ? raw.split(',').map(x => x.trim()).filter(Boolean) : []
        const source = flag('--source')
        const result = eraseNotes(store, { ids, source }, loadReceipts(cwd, receiptsFile))
        saveState(cwd, file, { ...loadState(cwd, file), memory: store.snapshot() })
        saveReceipts(cwd, receiptsFile, result.receipts)
        out(`removed=${result.removed.length}`)
        out(`receipts=${result.receipts.length}`)
        return 0
      }
      out('use: omi privacy <export|erase> [--file f.json] [--receipts f.json] [--ids a,b] [--source s]')
      return 2
    } catch (e) { out(String(e)); return 1 }
  }
  if (cmd === 'state') {
    const sub = args[0]
    const flag = (n: string) => args[args.indexOf(n) + 1]
    const file = flag('--file') || 'data/state.json'
    const dir = flag('--dir') || 'data/backups'
    try {
      if (sub === 'backup') {
        const m = backupState(cwd, file, dir, loadState(cwd, file))
        out(`generations=${m.entries.length}`)
        out(`generation=${m.entries.at(-1)?.generation ?? 0}`)
        out(`sha256=${m.entries.at(-1)?.sha256 ?? ''}`)
        return 0
      }
      if (sub === 'list') {
        const m = listBackups(cwd, dir)
        for (const e of m.entries) out(`${e.generation} ${e.at} ${e.file} ${e.sha256}`)
        out(`generations=${m.entries.length}`)
        return 0
      }
      if (sub === 'restore') {
        const generation = Number(flag('--generation'))
        if (!Number.isInteger(generation) || generation < 1) { out('invalid --generation'); return 1 }
        const snap = restoreBackup(cwd, dir, generation, file)
        out(`restored=${generation}`)
        out(`savedAt=${snap.savedAt}`)
        return 0
      }
      out('use: omi state <backup|list|restore> [--file f.json] [--dir d] [--generation n]')
      return 2
    } catch (e) { out(String(e)); return 1 }
  }
  if (cmd === 'verify') {
    const claim = args[args.indexOf('--claim') + 1]
    const file = args[args.indexOf('--evidence') + 1]
    if (!claim || !file || args.indexOf('--claim') < 0 || args.indexOf('--evidence') < 0) {
      out('usage: omi verify --claim <name> --evidence <file.json>')
      return 1
    }
    const rows = loadLedger(safePath(cwd, file))
    const ok = gate(claim, rows)
    out(`${claim}: ${ok ? 'ALLOWED' : 'DENIED'}`)
    return ok ? 0 : 1
  }

  if (cmd === 'ledger') {
    const file = args[args.indexOf('--file') + 1]
    if (!file || args.indexOf('--file') < 0) { out('usage: omi ledger <add|show> --file <path>'); return 1 }
    const path = safePath(cwd, file)
    if (args[0] === 'show') {
      out(`rows=${loadLedger(path).length}`)
      return 0
    }
    if (args[0] !== 'add') { out(`unknown ledger action: ${args[0]}`); return 1 }
    const flag = (n: string) => args[args.indexOf(n) + 1]
    const phase = flag('--phase') as Phase
    if (!PHASES.includes(phase) || !flag('--goal') || !flag('--actor') || !flag('--handle')) {
      out('add needs --goal --phase --actor --handle')
      return 1
    }
    const row: LedgerRow = { goal: flag('--goal'), phase, actor: flag('--actor'), at: new Date().toISOString(), handle: flag('--handle') }
    saveLedger(path, append(loadLedger(path), row))
    out(`appended ${phase} for ${row.goal}`)
    return 0
  }

  out(cmd === 'help' || !cmd
    ? 'omi <serve [--port N]|probe [text]|eval|toolchain [check|install]|eval [--json]|report [--json|--md]|gate [--json] [--file f.json]|bundle <build|verify> [--file f.json]|audit tail [--file f.json]|api [--json]|demo [prompt]|doctor|skills [query]|verify --claim <n> --evidence <f.json>|ledger <add|show> --file <f.json>|state <backup|list|restore> [--file f.json] [--dir d] [--generation n]|privacy <export|erase|sweep> [--file f.json] [--receipts f.json]>'
    : `unknown command: ${cmd}`)
  return cmd === 'help' || !cmd ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2)
  if (argv[0] === 'demo') {
    runDemo(argv.slice(1)).then(code => { process.exitCode = code })
  } else if (argv[0] === 'serve') {
    runServe(argv.slice(1)).then(code => { process.exitCode = code })
  } else if (argv[0] === 'probe') {
    runProbe(argv.slice(1)).then(code => { process.exitCode = code })
  } else if (argv[0] === 'eval') {
    runEvals(argv.slice(1)).then(code => { process.exitCode = code })
  } else {
    process.exitCode = run(argv)
  }
}
