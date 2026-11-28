import type { Grant } from './tiers.ts'

export function parseGrant(text: string): Grant {
  const m = text.trim().match(/^(\w+) can (\w+) (?:us |my |the )?([\w ]+?)(?: (this week|today|now))?\.?$/i)
  if (!m) throw new Error(`unparseable grant: ${text}`)
  return { subject: m[1], verb: m[2], scope: m[3].trim().toLowerCase(), until: m[4]?.toLowerCase() }
}

export function grantsFromLines(lines: string[]): Grant[] {
  return lines.filter(l => l.trim() && !l.trim().startsWith('#')).map(parseGrant)
}
