export type Scope = 'user' | 'environment' | 'task'
export interface Entry { id: string; scope: Scope; text: string; approvedAt?: string }

export function injectContext(entries: Entry[], headroom = 600): string {
  const pick = (s: Scope) => entries.filter(e => e.scope === s).map(e => e.text).join('\n')
  const out = [pick('user'), pick('environment')].filter(Boolean).join('\n\n')
  if (out.length <= headroom) return out
  const cut = out.slice(-headroom)
  const nl = cut.indexOf('\n')
  return nl >= 0 ? cut.slice(nl + 1) : cut // never cut mid-line
}

export function oneBoundedLine(text: string, max = 180): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, max)
}

export function consolidate(entries: Entry[]): Entry[] {
  const seen = new Set<string>()
  return entries.filter(e => {
    if (e.scope === 'task') return false // procedures belong in skills
    const key = `${e.scope}:${oneBoundedLine(e.text)}`
    if (seen.has(key)) return false
    seen.add(key); return true
  }).map(e => ({ ...e, text: oneBoundedLine(e.text) }))
}
