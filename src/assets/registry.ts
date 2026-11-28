import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

export interface SkillIndexEntry { name: string; description: string; source: string }

function parse(raw: string): { name?: string; description?: string } {
  const m = raw.match(/^---\n([\s\S]*?)\n---/)
  if (!m) return {}
  const out: Record<string, string> = {}
  for (const line of m[1].split('\n')) {
    const kv = line.match(/^(\w+):\s*"?([^"]*)"?$/)
    if (kv) out[kv[1]] = kv[2]
  }
  return { name: out.name, description: out.description }
}

export function scanRoot(root: string, source: string): SkillIndexEntry[] {
  if (!existsSync(root)) return []
  return readdirSync(root, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .flatMap(d => {
      const p = join(root, d.name, 'SKILL.md')
      if (!existsSync(p)) return []
      const meta = parse(readFileSync(p, 'utf8'))
      return [{ name: meta.name || d.name, description: meta.description || '', source }]
    })
}

export function indexAll(roots: { path: string; source: string }[]): SkillIndexEntry[] {
  const seen = new Set<string>()
  return roots.flatMap(r => scanRoot(r.path, r.source)).filter(e => {
    if (seen.has(e.name)) return false
    seen.add(e.name); return true
  })
}

export function view(root: string, name: string, file = 'SKILL.md'): string {
  const base = resolve(root)
  const target = resolve(base, name, file)
  if (!target.startsWith(base + sep) || name.includes('..') || file.includes('..') || /^[A-Za-z]:/.test(name)) throw new Error('unsafe path')
  return readFileSync(target, 'utf8')
}

export function select(index: SkillIndexEntry[], intent: string): string | null {
  const stop = new Set(['use', 'when', 'the', 'and', 'for', 'with', 'from', 'ask', 'that', 'this'])
  const words = intent.toLowerCase().split(/\W+/).filter(w => w.length > 2 && !stop.has(w))
  let best: { name: string; score: number } | null = null
  for (const e of index) {
    const score = words.filter(w => e.description.toLowerCase().includes(w)).length
    if (score > 0 && (!best || score > best.score)) best = { name: e.name, score }
  }
  return best?.name ?? null
}
