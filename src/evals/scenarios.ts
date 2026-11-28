import { request } from 'node:http'

export interface EvalResponse { status: number; json: any; requestId: string; headers: Record<string, string> }
export type EvalRequest = (path: string, method?: string, body?: unknown, headers?: Record<string, string>) => Promise<EvalResponse>
export interface Check { label: string; ok: boolean; detail?: string }
export interface ScenarioResult { name: string; passed: boolean; checks: Check[] }
export interface Scenario { name: string; run: (call: EvalRequest) => Promise<Check[]> }

export function localRequest(baseUrl: string): EvalRequest {
  return (path, method = 'GET', body, extraHeaders = {}) => new Promise((resolveReq, reject) => {
    const payload = body === undefined ? undefined : JSON.stringify(body)
    const baseHeaders: Record<string, string> = payload
      ? { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) }
      : {}
    const req = request(`${baseUrl}${path}`, {
      method,
      headers: { ...baseHeaders, ...extraHeaders },
    }, res => {
      let text = ''
      res.on('data', c => { text += c.toString() })
      res.on('end', () => {
        let json: any = null
        try { json = text ? JSON.parse(text) : null } catch { json = null }
        const headers: Record<string, string> = {}
        for (const [k, v] of Object.entries(res.headers)) if (typeof v === 'string') headers[k.toLowerCase()] = v
        resolveReq({ status: res.statusCode ?? 0, json, requestId: String(res.headers['x-request-id'] ?? ''), headers })
      })
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}

function check(label: string, ok: boolean, detail?: string): Check { return { label, ok, detail } }

export const SCENARIOS: Scenario[] = [
  { name: 'chat-owner-closed', run: async call => {
    const r = await call('/chat', 'POST', { message: 'deploy a web app', tier: 'owner' })
    return [
      check('status 200', r.status === 200, String(r.status)),
      check('cycle closed', r.json?.status === 'closed', r.json?.status),
      check('five evidence rows', Array.isArray(r.json?.rows) && r.json.rows.length === 5, String(r.json?.rows?.length)),
      check('request id present', /^[a-f0-9]{16}$/.test(r.requestId), r.requestId),
    ]
  } },
  { name: 'stranger-approval', run: async call => {
    const first = await call('/chat', 'POST', { message: 'hello', tier: 'stranger' })
    const cardId = first.json?.approval?.cardId
    const approved = await call('/approve', 'POST', { id: cardId, decision: 'approved' })
    return [
      check('card created', Boolean(cardId), String(cardId)),
      check('denied before approval', first.json?.status === 'denied', first.json?.status),
      check('approval closed cycle', approved.json?.status === 'closed', approved.json?.status),
      check('approval recorded', Array.isArray(approved.json?.rows) && approved.json.rows.length === 5, String(approved.json?.rows?.length)),
    ]
  } },
  { name: 'routine-paused-then-due', run: async call => {
    const created = await call('/routines', 'POST', { name: 'eval watch', prompt: 'check price', intervalMs: 1000 })
    const id = created.json?.id
    const before = await call('/routine', 'POST', { id, action: 'run' })
    await call('/routine', 'POST', { id, action: 'enable' })
    const after = await call('/routine', 'POST', { id, action: 'run' })
    return [
      check('created paused', created.json?.enabled === false, String(created.json?.enabled)),
      check('paused run refused', before.status === 409, String(before.status)),
      check('enabled run closed', after.status === 200 && after.json?.status === 'closed', after.json?.status),
      check('runs incremented', after.json?.runs === 1, String(after.json?.runs)),
    ]
  } },
  { name: 'memory-owner-only', run: async call => {
    const bad = await call('/memory', 'POST', { text: 'x', source: 'web', tier: 'stranger' })
    const good = await call('/memory', 'POST', { text: 'prefers window', source: 'owner', tier: 'owner' })
    const id = good.json?.id
    const corrected = await call('/memory/item', 'POST', { id, action: 'correct', text: 'prefers aisle', tier: 'owner' })
    const forgotten = await call('/memory/item', 'POST', { id, action: 'forget', tier: 'owner' })
    return [
      check('non-owner refused', bad.status === 403, String(bad.status)),
      check('owner add', good.status === 201 && Boolean(id), String(good.status)),
      check('correct keeps source', corrected.json?.source === 'owner', corrected.json?.source),
      check('forget removes', forgotten.json?.forgotten === id, String(forgotten.json?.forgotten)),
    ]
  } },
  { name: 'security-headers', run: async call => {
    const r = await call('/ui')
    const csp = r.headers['content-security-policy'] ?? ''
    return [
      check('status 200', r.status === 200, String(r.status)),
      check('strict script src', csp.includes("script-src 'self'"), csp.slice(0, 60)),
      check('no unsafe inline', !csp.includes('unsafe-inline'), csp.slice(0, 60)),
      check('nosniff', r.headers['x-content-type-options'] === 'nosniff', r.headers['x-content-type-options']),
      check('frame deny', r.headers['x-frame-options'] === 'DENY', r.headers['x-frame-options']),
    ]
  } },
  { name: 'origin-guard', run: async call => {
    const plain = await call('/health')
    const bad = await call('/health', 'GET', undefined, { origin: 'http://evil.test' })
    return [
      check('plain request allowed', plain.status === 200, String(plain.status)),
      check('hostile origin refused', bad.status === 403, String(bad.status)),
      check('reason reported', bad.json?.reason === 'origin not loopback', String(bad.json?.reason)),
      check('rejection audited', Boolean(bad.requestId), bad.requestId),
    ]
  } },
  { name: 'audit-chain', run: async call => {
    await call('/health')
    const r = await call('/audit')
    const entries = r.json?.entries ?? []
    return [
      check('status 200', r.status === 200, String(r.status)),
      check('chain verified', r.json?.verified === true, String(r.json?.verified)),
      check('request recorded', entries.some((e: any) => e.event === 'request_completed'), String(entries.length)),
    ]
  } },
  { name: 'state-backup-restore', run: async call => {
    const created = await call('/state/backup', 'POST', {})
    const generation = created.json?.latest
    const listed = await call('/state/backups')
    const restored = await call('/state/restore', 'POST', { generation })
    return [
      check('backup created', created.status === 200 && Number.isInteger(generation), String(generation)),
      check('generation listed', (listed.json?.entries ?? []).some((e: any) => e.generation === generation), String(listed.status)),
      check('restore closed', restored.status === 200 && restored.json?.restored === generation, String(restored.json?.restored)),
    ]
  } },
  { name: 'privacy-sweep', run: async call => {
    const bad = await call('/privacy/sweep', 'POST', { tier: 'stranger' })
    const swept = await call('/privacy/sweep', 'POST', { tier: 'owner' })
    const exported = await call('/privacy/export', 'POST', { tier: 'owner' })
    return [
      check('non-owner refused', bad.status === 403, String(bad.status)),
      check('sweep closed', swept.status === 200 && Array.isArray(swept.json?.removedNotes), String(swept.status)),
      check('sweep receipt kept', (exported.json?.counts?.receipts ?? 0) >= 1, String(exported.json?.counts?.receipts)),
    ]
  } },
]

export async function runScenario(s: Scenario, call: EvalRequest): Promise<ScenarioResult> {
  const checks = await s.run(call)
  return { name: s.name, passed: checks.every(c => c.ok), checks }
}
