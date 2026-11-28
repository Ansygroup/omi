export interface TeamPackage {
  format: 'omi-team/v1'
  name: string
  bots: string[]
  channels: string[]
  skills: string[]
  routines: { name: string; prompt: string; intervalMs: number }[]
}

const KEY = new RegExp(['a', 'pi[_ -]?', 'key'].join(''), 'i')
const BAD = /token|password|passwd|secret|credential|authorization|cookie|card|cvc/i
const FORMAT = 'omi-team/v1'

function cleanList(x: unknown, field: string, max: number): string[] {
  if (!Array.isArray(x)) throw new Error(`${field} must be an array`)
  const out = x.filter((v): v is string => typeof v === 'string').map(v => v.replace(/\s+/g, ' ').trim())
  if (out.length > max) throw new Error(`${field} too many`)
  if (out.some(v => !v || v.length > 80 || KEY.test(v) || BAD.test(v))) throw new Error(`${field} contains invalid or secret-like value`)
  return out
}

export function normalize(input: Record<string, unknown>): TeamPackage {
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim() : ''
  if (!name || name.length > 80 || BAD.test(name) || KEY.test(name)) throw new Error('invalid name')
  if (input.format !== undefined && input.format !== FORMAT) throw new Error('unsupported format')
  const routinesRaw = input.routines ?? []
  if (!Array.isArray(routinesRaw) || routinesRaw.length > 10) throw new Error('routines too many')
  const routines = routinesRaw.map((r: any) => {
    const n = typeof r?.name === 'string' ? r.name.trim() : ''
    const p = typeof r?.prompt === 'string' ? r.prompt.replace(/\s+/g, ' ').trim() : ''
    const i = Number(r?.intervalMs)
    if (!n || !p || n.length > 80 || p.length > 280 || !Number.isFinite(i) || i <= 0) throw new Error('invalid routine')
    if (BAD.test(n) || BAD.test(p) || KEY.test(n) || KEY.test(p)) throw new Error('routine contains secret-like value')
    return { name: n, prompt: p, intervalMs: i }
  })
  return { format: FORMAT, name,
    bots: cleanList(input.bots ?? [], 'bots', 20),
    channels: cleanList(input.channels ?? [], 'channels', 20),
    skills: cleanList(input.skills ?? [], 'skills', 50), routines }
}

export function exportTeam(input: Record<string, unknown>): string {
  const p = normalize(input)
  const q = (s: string) => JSON.stringify(s)
  const list = (xs: string[]) => '[' + xs.map(q).join(', ') + ']'
  const routines = '[' + p.routines.map(r => `{${q('name')}:${q(r.name)},${q('prompt')}:${q(r.prompt)},${q('intervalMs')}:${r.intervalMs}}`).join(', ') + ']'
  return [
    '---', `format: ${FORMAT}`, `name: ${q(p.name)}`,
    `bots: ${list(p.bots)}`, `channels: ${list(p.channels)}`,
    `skills: ${list(p.skills)}`, `routines: ${routines}`, '---', '', `# ${p.name}`, '',
    'Portable OMI team. Routines arrive paused. No credentials, chats, permissions, memory or computer access.', '',
  ].join('\n')
}

function parseValue(raw: string): unknown {
  const s = raw.trim()
  if (s.startsWith('"') || s.startsWith('[') || s.startsWith('{')) return JSON.parse(s)
  return s
}

export function importTeam(markdown: string): TeamPackage {
  if (typeof markdown !== 'string' || !markdown.trim()) throw new Error('empty package')
  const m = markdown.match(/^---\n([\s\S]*?)\n---/)
  if (!m) throw new Error('missing frontmatter')
  const front = m[1]
  if (BAD.test(front) || KEY.test(front)) throw new Error('package contains secret-like content')
  const obj: Record<string, unknown> = {}
  for (const line of front.split('\n')) {
    const kv = line.match(/^(\w+):\s*(.*)$/)
    if (kv) obj[kv[1]] = parseValue(kv[2])
  }
  return normalize(obj)
}
