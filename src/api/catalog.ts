export type Method = 'GET' | 'POST'
export interface RouteDef {
  method: Method
  path: string
  summary: string
  gate: 'public' | 'owner' | 'tier' | 'bounded'
  body?: string
}

export const ROUTES: RouteDef[] = [
  { method: 'GET', path: '/health', summary: 'Liveness and skill count', gate: 'public' },
  { method: 'GET', path: '/skills', summary: 'Skill index only', gate: 'public' },
  { method: 'GET', path: '/ui', summary: 'Local chat UI', gate: 'public' },
  { method: 'GET', path: '/app.js', summary: 'External UI script for strict CSP', gate: 'public' },
  { method: 'GET', path: '/app.css', summary: 'External UI stylesheet for strict CSP', gate: 'public' },
  { method: 'GET', path: '/metrics', summary: 'RED counters and percentiles', gate: 'public' },
  { method: 'GET', path: '/events', summary: 'Redacted structured events', gate: 'public' },
  { method: 'GET', path: '/routes', summary: 'This route catalog', gate: 'public' },
  { method: 'GET', path: '/openapi.json', summary: 'OpenAPI-lite spec', gate: 'public' },
  { method: 'POST', path: '/chat', summary: 'Run one evidence cycle or open a card', gate: 'tier', body: '{message, actor?, tier?}' },
  { method: 'GET', path: '/cards', summary: 'List approval cards', gate: 'public' },
  { method: 'POST', path: '/approve', summary: 'Approve or deny a card', gate: 'bounded', body: '{id, decision}' },
  { method: 'GET', path: '/routines', summary: 'List routines', gate: 'public' },
  { method: 'POST', path: '/routines', summary: 'Create a paused routine', gate: 'owner', body: '{name, prompt, intervalMs, tier}' },
  { method: 'POST', path: '/routine', summary: 'Enable, disable or run a routine', gate: 'owner', body: '{id, action}' },
  { method: 'GET', path: '/memory', summary: 'List sourced notes', gate: 'public' },
  { method: 'POST', path: '/memory', summary: 'Add a note', gate: 'owner', body: '{text, source, scope?, tier}' },
  { method: 'POST', path: '/memory/item', summary: 'Correct or forget a note', gate: 'owner', body: '{id, action, text?, tier}' },
  { method: 'POST', path: '/team/export', summary: 'Export a portable team', gate: 'bounded', body: '{name, bots, channels, skills, routines}' },
  { method: 'POST', path: '/team/import', summary: 'Import a team with paused routines', gate: 'bounded', body: '{markdown}' },
  { method: 'GET', path: '/bots', summary: 'List local bots', gate: 'public' },
  { method: 'POST', path: '/bots', summary: 'Add a local bot', gate: 'bounded', body: '{id, tier}' },
  { method: 'POST', path: '/bot/message', summary: 'Send a signed local message', gate: 'tier', body: '{from, to, intent}' },
  { method: 'GET', path: '/channels', summary: 'List local channels', gate: 'public' },
  { method: 'POST', path: '/channels', summary: 'Create a channel', gate: 'owner', body: '{name, kind?, tier}' },
  { method: 'GET', path: '/channel/inbox', summary: 'List untrusted inbox entries', gate: 'public' },
  { method: 'POST', path: '/channel/message', summary: 'Post an untrusted message', gate: 'owner', body: '{channel, from, to, text, tier}' },
  { method: 'GET', path: '/onboard', summary: 'First-run state', gate: 'public' },
  { method: 'POST', path: '/onboard', summary: 'Complete first-run setup', gate: 'owner', body: '{name, preference?, botId?, tier}' },
  { method: 'GET', path: '/state', summary: 'State counts', gate: 'public' },
  { method: 'POST', path: '/state/save', summary: 'Save state atomically', gate: 'bounded', body: '{file?}' },
  { method: 'POST', path: '/state/load', summary: 'Load and validate state', gate: 'bounded', body: '{file?}' },
  { method: 'GET', path: '/state/backups', summary: 'List rotated backups', gate: 'public' },
  { method: 'POST', path: '/state/backup', summary: 'Create a hashed state backup', gate: 'bounded', body: '{file?,dir?}' },
  { method: 'POST', path: '/state/restore', summary: 'Restore a verified backup', gate: 'bounded', body: '{generation,file?,dir?}' },
  { method: 'POST', path: '/privacy/export', summary: 'Export local data with erasure receipts', gate: 'owner', body: '{tier,file?}' },
  { method: 'POST', path: '/privacy/erase', summary: 'Erase memory notes by id or source', gate: 'owner', body: '{tier,ids?,source?,file?}' },
  { method: 'POST', path: '/privacy/sweep', summary: 'Apply retention policy and log a sweep', gate: 'owner', body: '{tier,file?}' },
  { method: 'GET', path: '/audit', summary: 'Hash-chained audit entries', gate: 'public' },
  { method: 'POST', path: '/audit/save', summary: 'Save audit trail to local JSON', gate: 'bounded', body: '{file?}' },
  { method: 'GET', path: '/report', summary: 'Acceptance report from local evidence', gate: 'public' },
  { method: 'GET', path: '/toolchain', summary: 'Rust toolchain status', gate: 'public' },
  { method: 'POST', path: '/toolchain/build', summary: 'Open an approval card for a build', gate: 'owner', body: '{projectDir, command, release?, quiet?, tier}' },
  { method: 'POST', path: '/toolchain/approve', summary: 'Approve and run an offline build', gate: 'owner', body: '{id, decision}' },
]

export function routeCount(): number { return ROUTES.length }

export function findRoute(method: Method, path: string): RouteDef | undefined {
  return ROUTES.find(r => r.method === method && r.path === path)
}

export function openapi() {
  const paths: Record<string, Record<string, unknown>> = {}
  for (const r of ROUTES) {
    paths[r.path] ??= {}
    paths[r.path][r.method.toLowerCase()] = {
      summary: r.summary,
      'x-gate': r.gate,
      ...(r.body ? { requestBody: { content: { 'application/json': { schema: { type: 'object', description: r.body } } } } } : {}),
      responses: { '200': { description: 'OK' }, '400': { description: 'Invalid input' }, '429': { description: 'Rate limited' } },
    }
  }
  return { openapi: '3.0.3', info: { title: 'OMI local API', version: '0.2.23', description: 'Offline loopback API' },
    servers: [{ url: 'http://127.0.0.1:<port>' }], paths }
}
