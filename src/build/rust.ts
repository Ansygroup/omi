import { existsSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { ApprovalBroker, type Card } from '../approval/broker.ts'
import { runLocal, type RunResult } from '../engine/runner.ts'
import { safeEnv } from '../engine/connectors.ts'
import { bounded, inside } from '../security/limits.ts'

export type Finder = (name: string) => string | undefined
export interface ToolchainStatus { installed: boolean; rustc?: string; cargo?: string; rustup?: string; live: false }
export type BuildCommand = 'build' | 'test'
export interface BuildSpec { projectDir: string; command: BuildCommand; release?: boolean; quiet?: boolean }
export interface BuildRequest extends BuildSpec { cardId: string }
export interface BuildResult {
  ok: boolean
  reason: string
  stdout: string
  stderr: string
  command?: string
  args?: string[]
  approved: boolean
  at: string
}
export interface RustDeps {
  cwd: string
  broker: ApprovalBroker
  clock?: () => Date
  finder?: Finder
  runner?: (command: string, args: string[], cwd: string) => Promise<RunResult>
}

function findBinary(name: string): string | undefined {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue
    for (const file of [`${name}.exe`, `${name}.cmd`, name]) {
      const p = join(dir, file)
      if (existsSync(p)) return p
    }
  }
  return undefined
}

export function checkToolchain(find: Finder = findBinary): ToolchainStatus {
  const rustc = find('rustc')
  const cargo = find('cargo')
  const rustup = find('rustup')
  return { installed: Boolean(rustc && cargo), rustc, cargo, rustup, live: false }
}

export function installRust(): never {
  throw new Error('Rust installation requires explicit user authorization; not performed')
}

const deny = (reason: string, clock: () => Date): BuildResult =>
  ({ ok: false, reason, stdout: '', stderr: '', approved: false, at: clock().toISOString() })

export class RustBuilder {
  private readonly cwd: string
  private readonly broker: ApprovalBroker
  private readonly clock: () => Date
  private readonly finder: Finder
  private readonly runner: (command: string, args: string[], cwd: string) => Promise<RunResult>
  constructor(deps: RustDeps) {
    this.cwd = deps.cwd
    this.broker = deps.broker
    this.clock = deps.clock ?? (() => new Date())
    this.finder = deps.finder ?? findBinary
    this.runner = deps.runner ?? (async (command, args, cwd) => runLocal({
      command, args, cwd, allow: [command], timeoutMs: 60000, maxBytes: 65536, env: safeEnv(),
    }))
  }
  openCard(actor: string, tier: Card['tier'], spec: BuildSpec): Card {
    const prompt = bounded(`rust ${spec.command} ${spec.projectDir}`, 'message')
    return this.broker.open({ actor, tier, prompt, goal: 'rust-build' })
  }
  async build(req: BuildRequest): Promise<BuildResult> {
    const card = this.broker.get(bounded(req.cardId, 'actor'))
    if (!card || card.goal !== 'rust-build') return deny('approval card required', this.clock)
    if (card.status !== 'approved') return deny(`card is ${card.status}`, this.clock)
    if (card.tier !== 'owner') return deny('owner approval required', this.clock)
    if (this.broker.expired(card)) return deny('card expired', this.clock)
    let dir: string
    try { dir = inside(this.cwd, bounded(req.projectDir, 'routineName')) }
    catch (e) { return deny(String(e), this.clock) }
    if (!existsSync(join(dir, 'Cargo.toml'))) return deny('Cargo.toml missing', this.clock)
    if (req.command !== 'build' && req.command !== 'test') return deny('invalid build command', this.clock)
    const tc = checkToolchain(this.finder)
    if (!tc.cargo) return deny('cargo not installed', this.clock)
    const args = [req.command, '--offline']
    if (req.release && req.command === 'build') args.push('--release')
    if (req.quiet) args.push('--quiet')
    const r = await this.runner(tc.cargo, args, dir)
    return {
      ok: r.ok,
      reason: r.reason,
      stdout: r.stdout.slice(0, 2000),
      stderr: r.stderr.slice(0, 2000),
      command: tc.cargo,
      args,
      approved: true,
      at: this.clock().toISOString(),
    }
  }
}
