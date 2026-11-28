export const TIERS = ['owner','staff','partner','family','friend','contact','stranger'] as const
export type Tier = typeof TIERS[number]
export const RANK: Record<Tier, number> = Object.fromEntries(TIERS.map((t, i) => [t, i])) as Record<Tier, number>

export interface Grant { subject: string; verb: string; scope: string; until?: string; issuedAt?: string }
export interface Action {
  verb: string
  scope: string
  actor: string
  actorTier: Tier
  minTier: Tier
}

function issuedOf(g: Grant | undefined, now: Date): Date | null {
  if (!g?.issuedAt) return now
  const t = Date.parse(g.issuedAt)
  return Number.isNaN(t) ? null : new Date(t) // an invalid issuedAt invalidates the grant
}

export function expired(until: string | undefined, now = new Date(), issuedAt = now): boolean {
  if (!until) return false
  if (until === 'now') return true
  const iso = Date.parse(until)
  if (!Number.isNaN(iso)) return iso < now.getTime()
  if (until === 'today') {
    const end = new Date(issuedAt)
    end.setUTCDate(end.getUTCDate() + 1)
    end.setUTCHours(0, 0, 0, 0)
    return now.getTime() >= end.getTime()
  }
  if (until === 'this week') {
    const end = new Date(issuedAt)
    const daysToSunday = (7 - end.getUTCDay()) % 7 || 7 // Sunday means next Sunday
    end.setUTCDate(end.getUTCDate() + daysToSunday + 1)
    end.setUTCHours(0, 0, 0, 0)
    return now.getTime() >= end.getTime()
  }
  return true // unknown windows never stay open
}

export function grantAllows(action: Action, grants: Grant[], now = new Date()): boolean {
  return grants.some(g => {
    const issued = issuedOf(g, now)
    return issued !== null && g.subject === action.actor && g.verb === action.verb &&
      g.scope === action.scope && !expired(g.until, now, issued)
  })
}

export function allow(action: Action, grants: Grant[], now = new Date()): boolean {
  return grantAllows(action, grants, now) || RANK[action.actorTier] <= RANK[action.minTier]
}
