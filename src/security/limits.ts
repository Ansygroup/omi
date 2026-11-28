import { resolve, sep } from 'node:path'

export const LIMITS = {
  bodyBytes: 65536,
  message: 2000,
  actor: 80,
  routineName: 80,
  routinePrompt: 2000,
  memoryText: 280,
} as const

export function inside(root: string, file: string): string {
  const base = resolve(root)
  const target = resolve(base, file)
  if (!target.startsWith(base + sep) || file.includes('..') || /^[A-Za-z]:/.test(file)) throw new Error('path outside project')
  return target
}

export function bounded(value: unknown, name: keyof typeof LIMITS, fallback = ''): string {
  if (typeof value !== 'string') return fallback
  const s = value.replace(/\s+/g, ' ').trim()
  if (!s) return fallback
  if (s.length > LIMITS[name]) throw new Error(`${name} too long`)
  return s
}

export function readLimitedBody(req: any, max = LIMITS.bodyBytes): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let text = ''
    let tooLarge = false
    req.on('data', (chunk: Buffer) => {
      if (tooLarge) return
      text += chunk.toString()
      if (text.length > max) { tooLarge = true; reject(Object.assign(new Error('body too large'), { code: 413 })) }
    })
    req.on('end', () => { if (!tooLarge) resolveBody(text) })
    req.on('error', reject)
  })
}
