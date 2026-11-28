import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve, sep } from 'node:path'

export interface RunResult { ok: boolean; stdout: string; stderr: string; code: number | null; reason: string }
export interface RunOptions {
  command: string
  args: string[]
  cwd: string
  allow: string[]
  timeoutMs?: number
  maxBytes?: number
  env?: Record<string, string>
}

export function runLocal(options: RunOptions): Promise<RunResult> {
  const { command, args, cwd, allow } = options
  if (!allow.includes(command)) return Promise.resolve({ ok: false, stdout: '', stderr: '', code: null, reason: 'command not allowed' })
  const root = resolve(cwd)
  const timeoutMs = options.timeoutMs ?? 30000
  const maxBytes = options.maxBytes ?? 65536
  return new Promise(resolveResult => {
    let stdout = '', stderr = '', done = false
    const child = spawn(command, args, { cwd: root, shell: false, env: options.env ?? { PATH: process.env.PATH ?? '' } })
    const finish = (r: RunResult) => { if (!done) { done = true; clearTimeout(timer); resolveResult(r) } }
    const timer = setTimeout(() => { child.kill(); finish({ ok: false, stdout, stderr, code: null, reason: 'timeout' }) }, timeoutMs)
    child.stdout?.on('data', (c: Buffer) => { stdout += c.toString(); if (stdout.length > maxBytes) { child.kill(); finish({ ok: false, stdout: stdout.slice(0, maxBytes), stderr, code: null, reason: 'output too large' }) } })
    child.stderr?.on('data', (c: Buffer) => { stderr += c.toString() })
    child.on('error', e => finish({ ok: false, stdout, stderr, code: null, reason: e.message }))
    child.on('close', code => finish({ ok: code === 0, stdout, stderr, code, reason: code === 0 ? 'ok' : 'non-zero exit' }))
  })
}

export function nodeRunner(cwd: string, allowScripts: string[]): (command: string, args: string[]) => Promise<string> {
  const root = resolve(cwd)
  return async (command, args) => {
    const script = args[0]
    if (!script || !allowScripts.some(s => resolve(root, s) === resolve(root, script))) throw new Error('script not allowed')
    if (!existsSync(resolve(root, script))) throw new Error('script missing')
    const r = await runLocal({ command, args, cwd, allow: [process.execPath] })
    if (!r.ok) throw new Error(`${r.reason}: ${r.stderr}`)
    return r.stdout.trim()
  }
}
