import { existsSync } from 'node:fs'
import { join } from 'node:path'

export type EngineName = 'claude' | 'codex'
export interface Connector { name: EngineName; command: string; baseArgs: string[]; configDir: string; live: boolean }

const HOME = process.env.USERPROFILE ?? process.env.HOME ?? ''

export const CONNECTORS: Record<EngineName, Connector> = {
  claude: {
    name: 'claude',
    command: join(HOME, 'AppData', 'Roaming', 'npm', 'claude.cmd'),
    baseArgs: ['-p'],
    configDir: join(HOME, '.claude'),
    live: false,
  },
  codex: {
    name: 'codex',
    command: join(HOME, 'AppData', 'Local', 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'),
    baseArgs: ['exec'],
    configDir: join(HOME, '.codex'),
    live: false,
  },
}

export function available(name: EngineName): boolean {
  const c = CONNECTORS[name]
  return existsSync(c.command) && existsSync(c.configDir)
}

export function describe(name: EngineName) {
  const c = CONNECTORS[name]
  return { name: c.name, command: c.command, baseArgs: c.baseArgs, configDir: c.configDir,
    binaryFound: existsSync(c.command), configFound: existsSync(c.configDir), live: c.live }
}

export function safeEnv(): Record<string, string> {
  const keep = ['PATH', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'SYSTEMROOT', 'TEMP', 'TMP', 'COMSPEC']
  const out: Record<string, string> = {}
  for (const k of keep) { const v = process.env[k]; if (v) out[k] = v }
  return out
}

export function requireOptIn(name: EngineName, allow: boolean): void {
  if (!allow) throw new Error(`live ${name} call requires explicit opt-in`)
}
