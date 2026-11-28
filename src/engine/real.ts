import { FakeEngine, type AgentEngine, type EngineRequest, type EngineResult } from './fake.ts'

export type Runner = (command: string, args: string[]) => Promise<string>

export class RealEngine implements AgentEngine {
  private readonly runner: Runner
  private readonly command: string
  private readonly baseArgs: string[]
  private count = 0
  constructor(runner: Runner, command: string, baseArgs: string[] = []) {
    this.runner = runner; this.command = command; this.baseArgs = baseArgs
  }
  get calls(): number { return this.count }
  async run(req: EngineRequest): Promise<EngineResult> {
    if (!req.prompt.trim()) throw new Error('empty prompt')
    const raw = await this.runner(this.command, [...this.baseArgs, req.prompt])
    this.count += 1
    return { reply: raw.trim(), skill: req.skill ?? 'none', at: req.at ?? new Date().toISOString(), calls: this.count }
  }
}

export function pickEngine(runner?: Runner, command?: string): AgentEngine {
  return runner && command ? new RealEngine(runner, command) : new FakeEngine()
}
