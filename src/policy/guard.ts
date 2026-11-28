import { allow, grantAllows, type Action, type Grant } from './tiers.ts'

export interface Decision { allowed: boolean; reason: string; via: 'tier' | 'grant' | 'deny' }

export function guardTool(action: Action, grants: Grant[], now = new Date()): Decision {
  if (allow(action, grants, now)) {
    const via = grantAllows(action, grants, now) ? 'grant' : 'tier'
    return { allowed: true, reason: `${action.actor} allowed by ${via}`, via }
  }
  return { allowed: false, reason: `tier ${action.actorTier} cannot ${action.verb} ${action.scope}`, via: 'deny' }
}
