import { createServer, type Server } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { indexAll, select } from '../assets/registry.ts'
import { FakeEngine, runCycle, type AgentEngine } from '../engine/fake.ts'
import { TIERS, type Tier } from '../policy/tiers.ts'
import { ApprovalBroker } from '../approval/broker.ts'
import { Scheduler } from '../scheduler/routine.ts'
import { MemoryStore } from '../memory/store.ts'
import { exportTeam, importTeam } from '../teams/package.ts'
import { LIMITS, bounded, inside, readLimitedBody } from '../security/limits.ts'
import { Telemetry, requestIdFrom, statusClass } from '../observability/telemetry.ts'
import { loadState, saveState } from '../state/persist.ts'
import { backupState, listBackups, restoreBackup } from '../state/backup.ts'
import { exportPrivacy, eraseNotes, loadReceipts, saveReceipts } from '../privacy/records.ts'
import { sweepPrivacy } from '../privacy/retention.ts'
import { BotNetwork } from '../network/simulation.ts'
import { OnboardingWizard } from '../onboarding/wizard.ts'
import { ChannelInbox } from '../channels/inbox.ts'
import { RateLimiter } from '../security/rate-limit.ts'
import { ROUTES, openapi } from '../api/catalog.ts'
import { RustBuilder, checkToolchain, type BuildSpec } from '../build/rust.ts'
import { buildReport } from '../audit/report.ts'
import { AuditTrail, saveAudit } from '../audit/trail.ts'
import { applySecurityHeaders } from './headers.ts'
import { checkLoopbackRequest } from './origin.ts'
import { applyHttpLimits, HTTP_LIMITS } from './limits.ts'

export interface ServerDeps {
  cwd?: string
  engine?: AgentEngine
  port?: number
  broker?: ApprovalBroker
  clock?: () => Date
  scheduler?: Scheduler
  memory?: MemoryStore
  telemetry?: Telemetry
  bots?: BotNetwork
  onboarding?: OnboardingWizard
  channels?: ChannelInbox
  limiter?: RateLimiter
  rust?: RustBuilder
  audit?: AuditTrail
}

function json(res: any, code: number, body: unknown) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

async function parseBody(req: any): Promise<{ value?: any; error?: { code: number; message: string } }> {
  try { return { value: JSON.parse(await readLimitedBody(req)) } }
  catch (e: any) { return { error: { code: e.code === 413 ? 413 : 400, message: e.code === 413 ? 'body too large' : 'bad json' } } }
}

function routeLabel(url: string): string {
  if (url === '/') return '/'
  if (url.startsWith('/team/')) return '/team/*'
  if (url.startsWith('/memory')) return '/memory*'
  if (url.startsWith('/routine')) return '/routine*'
  if (url.startsWith('/cards') || url === '/approve') return '/approval*'
  return /^\/[a-z-]+$/.test(url) ? url : '/other'
}

function validTier(x: unknown): x is Tier {
  return typeof x === 'string' && (TIERS as readonly string[]).includes(x)
}

export function createServerHandle(deps: ServerDeps = {}) {
  const cwd = deps.cwd ?? process.cwd()
  const roots = [{ path: join(cwd, 'skills'), source: 'instinct' },
                 { path: join(cwd, '.claude', 'skills'), source: 'omb' }]
  const idx = indexAll(roots)
  const broker = deps.broker ?? new ApprovalBroker({ clock: deps.clock })
  const scheduler = deps.scheduler ?? new Scheduler({ clock: deps.clock })
  const memory = deps.memory ?? new MemoryStore({ clock: deps.clock })
  const telemetry = deps.telemetry ?? new Telemetry({ clock: deps.clock })
  const bots = deps.bots ?? new BotNetwork(deps.clock)
  const onboarding = deps.onboarding ?? new OnboardingWizard(deps.clock)
  const channels = deps.channels ?? new ChannelInbox(deps.clock)
  const limiter = deps.limiter ?? new RateLimiter({ clock: deps.clock })
  const rust = deps.rust ?? new RustBuilder({ cwd, broker, clock: deps.clock })
  const buildSpecs = new Map<string, BuildSpec>()
  const audit = deps.audit ?? new AuditTrail({ clock: deps.clock })
  return createServer({ maxHeaderSize: HTTP_LIMITS.maxHeaderSize }, async (req, res) => {
    const url = (req.url ?? '/').split('?')[0]
    const started = Date.now()
    const requestId = requestIdFrom(req.headers?.['x-request-id'])
    applySecurityHeaders(res)
    res.setHeader('x-request-id', requestId)
    const origin = checkLoopbackRequest(req as any)
    if (!origin.ok) {
      telemetry.record({ event: 'origin_rejected', level: 'warn', requestId, fields: { reason: origin.reason } })
      audit.append({ event: 'origin_rejected', requestId, summary: origin.reason })
      json(res, 403, { error: 'forbidden origin', reason: origin.reason })
      return
    }
    try {
      const client = typeof req.headers?.['x-client-id'] === 'string'
        ? bounded(req.headers['x-client-id'], 'actor', 'local') : 'local'
      const limit = limiter.take(client, routeLabel(url))
      res.setHeader('x-ratelimit-remaining', String(limit.remaining))
      if (!limit.allowed) {
        res.setHeader('retry-after', String(Math.ceil(limit.retryAfterMs / 1000)))
        telemetry.record({ event: 'rate_limited', level: 'warn', requestId, fields: { route: routeLabel(url) } })
        audit.append({ event: 'rate_limited', requestId, route: routeLabel(url), summary: '429 rate limited' })
        json(res, 429, { error: 'rate limited', retryAfterMs: limit.retryAfterMs })
        return
      }
      if (req.method === 'GET' && url === '/audit') {
        json(res, 200, { verified: audit.verify(), entries: audit.list() })
        return
      }
      if (req.method === 'POST' && url === '/audit/save') {
        const parsed = await parseBody(req)
        if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
        const file = bounded(parsed.value?.file, 'routineName', 'data/audit.json')
        try {
          const p = saveAudit(cwd, file, audit.list())
          json(res, 200, { saved: p.startsWith(cwd) ? p.slice(cwd.length + 1) : file, entries: audit.size, verified: audit.verify() })
        } catch (e) { json(res, 400, { error: String(e) }) }
        return
      }
      if (req.method === 'GET' && url === '/report') {
        json(res, 200, buildReport({ cwd }))
        return
      }
      if (req.method === 'GET' && url === '/toolchain') {
        json(res, 200, checkToolchain())
        return
      }
      if (req.method === 'POST' && url === '/toolchain/build') {
        const parsed = await parseBody(req)
        if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
        if (parsed.value?.tier !== 'owner') { json(res, 403, { error: 'owner only' }); return }
        try {
          const spec: BuildSpec = {
            projectDir: bounded(parsed.value?.projectDir, 'routineName'),
            command: (parsed.value?.command === 'test' ? 'test' : parsed.value?.command === 'build' ? 'build' : '') as BuildCommand,
            release: Boolean(parsed.value?.release), quiet: Boolean(parsed.value?.quiet),
          }
          if (spec.command !== 'build' && spec.command !== 'test') throw new Error('invalid build command')
          const card = rust.openCard('owner-agent', 'owner', spec)
          buildSpecs.set(card.id, spec)
          telemetry.record({ event: 'rust_build_requested', level: 'info', requestId, fields: { command: spec.command } })
          json(res, 201, card)
        } catch (e) { json(res, 400, { error: String(e) }) }
        return
      }
      if (req.method === 'POST' && url === '/toolchain/approve') {
        const parsed = await parseBody(req)
        if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
        const id = typeof parsed.value?.id === 'string' ? parsed.value.id : ''
        const decision = parsed.value?.decision === 'approved' ? 'approved' : parsed.value?.decision === 'denied' ? 'denied' : null
        if (!id || !decision) { json(res, 400, { error: 'id and decision required' }); return }
        const card = broker.get(id)
        if (!card || card.goal !== 'rust-build') { json(res, 404, { error: 'build card not found' }); return }
        if (broker.expired(card)) { json(res, 410, { error: 'card expired' }); return }
        let decided
        try { decided = broker.decide(id, decision) } catch (e) { json(res, 409, { error: String(e) }); return }
        telemetry.record({ event: 'rust_build_decided', level: 'info', requestId, fields: { decision } })
        if (decision === 'denied') { json(res, 200, { card: decided, ok: false, reason: 'denied' }); return }
        const spec = buildSpecs.get(id)
        if (!spec) { json(res, 400, { error: 'build spec missing' }); return }
        const result = await rust.build({ ...spec, cardId: id })
        json(res, 200, { card: decided, ...result })
        return
      }
      if (req.method === 'GET' && url === '/routes') {
        json(res, 200, ROUTES)
        return
      }
      if (req.method === 'GET' && url === '/openapi.json') {
        json(res, 200, openapi())
        return
      }
      if (req.method === 'GET' && url === '/metrics') {
        json(res, 200, telemetry.metrics())
        return
      }
      if (req.method === 'GET' && url === '/channels') {
        json(res, 200, channels.list())
        return
      }
      if (req.method === 'POST' && url === '/channels') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      if (parsed.value?.tier !== 'owner') { json(res, 403, { error: 'owner only' }); return }
      try {
        const c = channels.add(bounded(parsed.value?.name, 'actor'), (parsed.value?.kind ?? 'local') as any)
        json(res, 201, c)
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'GET' && url === '/channel/inbox') {
      json(res, 200, channels.inbox())
      return
    }
    if (req.method === 'POST' && url === '/channel/message') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      if (parsed.value?.tier !== 'owner') { json(res, 403, { error: 'owner only' }); return }
      try {
        const e = channels.send(bounded(parsed.value?.channel, 'actor'),
          bounded(parsed.value?.from, 'actor', 'owner-agent'), bounded(parsed.value?.to, 'actor', 'owner-agent'),
          bounded(parsed.value?.text, 'message'))
        telemetry.record({ event: 'channel_message', level: 'info', requestId, fields: { channel: e.channel, trusted: false } })
        json(res, 201, e)
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'GET' && url === '/onboard') {
      json(res, 200, onboarding.get())
      return
    }
    if (req.method === 'POST' && url === '/onboard') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      if (parsed.value?.tier !== 'owner') { json(res, 403, { error: 'owner only' }); return }
      try {
        const state = onboarding.complete({
          name: bounded(parsed.value?.name, 'actor'),
          preference: bounded(parsed.value?.preference, 'memoryText', ''),
          botId: bounded(parsed.value?.botId, 'actor', 'owner-agent'),
        }, { bots, memory })
        telemetry.record({ event: 'onboarding_completed', level: 'info', requestId, fields: { done: true } })
        json(res, 200, state)
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'GET' && url === '/bots') {
      json(res, 200, bots.list())
      return
    }
    if (req.method === 'POST' && url === '/bots') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      try {
        const b = bots.add(String(parsed.value?.id ?? ''), parsed.value?.tier as Tier)
        telemetry.record({ event: 'bot_added', level: 'info', requestId, fields: { tier: b.tier } })
        json(res, 201, b)
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'POST' && url === '/bot/message') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      try {
        const from = bounded(parsed.value?.from, 'actor')
        const to = bounded(parsed.value?.to, 'actor')
        const intent = bounded(parsed.value?.intent, 'message')
        const r = bots.send(from, to, intent)
        telemetry.record({ event: 'bot_message', level: r.delivered ? 'info' : 'warn', requestId,
          fields: { status: r.delivered ? 'delivered' : 'denied' } })
        json(res, 200, { delivered: r.delivered, reason: r.reason, notice: r.notice ?? null,
          data: r.data ? { source: r.data.source, trusted: r.data.trusted } : null })
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'GET' && url === '/state') {
      json(res, 200, { version: 1, memory: memory.snapshot().length,
        routines: scheduler.snapshot().length, cards: broker.snapshot().length })
      return
    }
    if (req.method === 'POST' && url === '/state/save') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const file = bounded(parsed.value?.file, 'routineName', 'data/state.json')
      try {
        const p = saveState(cwd, file, { version: 1, savedAt: new Date().toISOString(),
          memory: memory.snapshot(), routines: scheduler.snapshot(), cards: broker.snapshot() })
        telemetry.record({ event: 'state_saved', level: 'info', requestId, fields: { file } })
        json(res, 200, { saved: p.startsWith(cwd) ? p.slice(cwd.length + 1) : file,
          memory: memory.snapshot().length, routines: scheduler.snapshot().length, cards: broker.snapshot().length })
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'POST' && url === '/state/load') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const file = bounded(parsed.value?.file, 'routineName', 'data/state.json')
      try {
        const snap = loadState(cwd, file)
        memory.import(snap.memory); scheduler.import(snap.routines); broker.import(snap.cards)
        telemetry.record({ event: 'state_loaded', level: 'info', requestId, fields: { file } })
        json(res, 200, { loaded: true, memory: memory.snapshot().length,
          routines: scheduler.snapshot().length, cards: broker.snapshot().length })
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'GET' && url === '/state/backups') {
      json(res, 200, listBackups(cwd, 'data/backups'))
      return
    }
    if (req.method === 'POST' && url === '/state/backup') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const file = bounded(parsed.value?.file, 'routineName', 'data/state.json')
      const dir = bounded(parsed.value?.dir, 'routineName', 'data/backups')
      try {
        const m = backupState(cwd, file, dir, { version: 1, savedAt: new Date().toISOString(),
          memory: memory.snapshot(), routines: scheduler.snapshot(), cards: broker.snapshot() })
        telemetry.record({ event: 'state_backup_created', level: 'info', requestId, fields: { dir } })
        audit.append({ event: 'state_backup_created', requestId, summary: `generation ${m.entries.at(-1)?.generation ?? 0}` })
        json(res, 200, { generations: m.entries.length, latest: m.entries.at(-1)?.generation ?? 0 })
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'POST' && url === '/state/restore') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const generation = Number(parsed.value?.generation)
      if (!Number.isInteger(generation) || generation < 1) { json(res, 400, { error: 'invalid generation' }); return }
      const file = bounded(parsed.value?.file, 'routineName', 'data/state.json')
      const dir = bounded(parsed.value?.dir, 'routineName', 'data/backups')
      try {
        const snap = restoreBackup(cwd, dir, generation, file)
        memory.import(snap.memory); scheduler.import(snap.routines); broker.import(snap.cards)
        telemetry.record({ event: 'state_restored', level: 'info', requestId, fields: { generation } })
        audit.append({ event: 'state_restored', requestId, summary: `generation ${generation}` })
        json(res, 200, { restored: generation, savedAt: snap.savedAt, memory: memory.snapshot().length,
          routines: scheduler.snapshot().length, cards: broker.snapshot().length })
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'POST' && (url === '/privacy/export' || url === '/privacy/erase' || url === '/privacy/sweep')) {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      if (parsed.value?.tier !== 'owner') { json(res, 403, { error: 'owner tier required' }); return }
      const receiptsFile = bounded(parsed.value?.file, 'routineName', 'data/privacy-receipts.json')
      try {
        const rows = loadReceipts(cwd, receiptsFile)
        if (url === '/privacy/export') {
          const out = exportPrivacy(memory, rows)
          telemetry.record({ event: 'privacy_exported', level: 'info', requestId, fields: { counts: out.counts } })
          audit.append({ event: 'privacy_exported', requestId, summary: `memory=${out.counts.memory}` })
          json(res, 200, out)
          return
        }
        if (url === '/privacy/sweep') {
          const s = sweepPrivacy(memory, rows, deps.clock?.() ?? new Date())
          saveReceipts(cwd, receiptsFile, s.keptReceipts)
          telemetry.record({ event: 'privacy_swept', level: 'info', requestId, fields: { notes: s.removedNotes.length } })
          audit.append({ event: 'privacy_swept', requestId, summary: `notes=${s.removedNotes.length} receipts=${s.expiredReceipts.length}` })
          json(res, 200, { at: s.at, removedNotes: s.removedNotes, expiredReceipts: s.expiredReceipts,
            receipts: s.keptReceipts.length })
          return
        }
        const result = eraseNotes(memory, { ids: parsed.value?.ids, source: parsed.value?.source }, rows)
        saveReceipts(cwd, receiptsFile, result.receipts)
        telemetry.record({ event: 'privacy_erased', level: 'info', requestId, fields: { removed: result.removed.length } })
        audit.append({ event: 'privacy_erased', requestId, summary: `removed=${result.removed.length}` })
        json(res, 200, { removed: result.removed, receipts: result.receipts.length })
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'GET' && url === '/events') {
      json(res, 200, telemetry.list())
      return
    }
    if (req.method === 'GET' && url === '/health') {
      json(res, 200, { ok: true, skills: idx.length, node: process.version })
      return
    }
    if (req.method === 'GET' && url === '/skills') {
      json(res, 200, idx.map(e => ({ name: e.name, source: e.source })))
      return
    }
    if (req.method === 'GET' && (url === '/app.js' || url === '/app.css')) {
      let p: string
      try { p = inside(cwd, join('public', url.slice(1))) } catch { json(res, 400, { error: 'unsafe path' }); return }
      if (!existsSync(p)) { json(res, 404, { error: 'asset missing' }); return }
      res.writeHead(200, { 'content-type': url === '/app.js'
        ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' })
      res.end(readFileSync(p, 'utf8'))
      return
    }
    if (req.method === 'GET' && (url === '/ui' || url === '/')) {
      let p: string
      try { p = inside(cwd, join('public', 'index.html')) } catch { json(res, 400, { error: 'unsafe path' }); return }
      if (!existsSync(p)) {
        json(res, 404, { error: 'ui missing' }); return
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      res.end(readFileSync(p, 'utf8'))
      return
    }
    if (req.method === 'POST' && url === '/team/export') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const body = parsed.value
      try { const md = exportTeam(body); json(res, 200, { markdown: md, bytes: md.length }) }
      catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'POST' && url === '/team/import') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const body = parsed.value
      try {
        const pkg = importTeam(String(body.markdown ?? ''))
        const ids = pkg.routines.map(r => scheduler.create({ name: r.name, prompt: r.prompt, intervalMs: r.intervalMs }).id)
        json(res, 201, { name: pkg.name, bots: pkg.bots.length, channels: pkg.channels.length,
          skills: pkg.skills.length, routinesPaused: ids, enabled: false })
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'GET' && url === '/memory') {
      json(res, 200, memory.list())
      return
    }
    if (req.method === 'POST' && url === '/memory') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const body = parsed.value
      if (body.tier && body.tier !== 'owner') { json(res, 403, { error: 'owner only' }); return }
      try {
        const n = memory.add({ text: String(body.text ?? ''), source: String(body.source ?? 'owner'), scope: body.scope === 'environment' ? 'environment' : 'user' })
        json(res, 201, n)
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'POST' && url === '/memory/item') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const body = parsed.value
      if (body.tier && body.tier !== 'owner') { json(res, 403, { error: 'owner only' }); return }
      const id = typeof body.id === 'string' ? body.id : ''
      const action = body.action
      if (!memory.get(id)) { json(res, 404, { error: 'note not found' }); return }
      if (action === 'forget') { memory.forget(id); json(res, 200, { forgotten: id }); return }
      if (action === 'correct') {
        try { json(res, 200, memory.correct(id, bounded(body.text, 'memoryText'))) }
        catch (e) { json(res, 400, { error: String(e) }) }
        return
      }
      json(res, 400, { error: 'unknown action' }); return
    }
    if (req.method === 'GET' && url === '/routines') {
      json(res, 200, scheduler.list().map(r => ({ id: r.id, name: r.name, enabled: r.enabled,
        nextAt: r.nextAt, runs: r.runs, lastRunAt: r.lastRunAt ?? null })))
      return
    }
    if (req.method === 'POST' && url === '/routines') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const body = parsed.value
      try {
        const r = scheduler.create({ name: bounded(body.name, 'routineName'), prompt: bounded(body.prompt, 'routinePrompt'), intervalMs: Number(body.intervalMs) })
        json(res, 201, { id: r.id, name: r.name, enabled: r.enabled, nextAt: r.nextAt })
      } catch (e) { json(res, 400, { error: String(e) }) }
      return
    }
    if (req.method === 'POST' && url === '/routine') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const body = parsed.value
      const id = typeof body.id === 'string' ? body.id : ''
      const action = body.action
      const r = scheduler.get(id)
      if (!r) { json(res, 404, { error: 'routine not found' }); return }
      if (action === 'enable' || action === 'disable') {
        const changed = action === 'enable' ? scheduler.enable(id) : scheduler.disable(id)
        json(res, 200, { id: changed.id, enabled: changed.enabled, nextAt: changed.nextAt })
        return
      }
      if (action === 'run') {
        if (!r.enabled) { json(res, 409, { error: 'routine is paused' }); return }
        if (!scheduler.due().some(x => x.id === id)) { json(res, 409, { error: 'routine not due' }); return }
        const result = await runCycle(
          { prompt: r.prompt, actor: 'routine-runner', tier: 'owner', goal: `routine:${r.id}` },
          { engine: deps.engine ?? new FakeEngine(), grants: [] },
        )
        const changed = scheduler.markRun(id)
        telemetry.record({ event: 'routine_run', level: result.status === 'closed' ? 'info' : 'warn',
          requestId, fields: { status: result.status, runs: changed.runs } })
        json(res, 200, { status: result.status, reply: result.reply ?? null, lastRunAt: changed.lastRunAt,
          nextAt: changed.nextAt, runs: changed.runs,
          rows: result.rows.filter(x => x.phase !== 'goal').map(x => ({ phase: x.phase, handle: x.handle })) })
        return
      }
      json(res, 400, { error: 'unknown action' }); return
    }
    if (req.method === 'GET' && url === '/cards') {
      json(res, 200, broker.list().map(c => ({ id: c.id, actor: c.actor, tier: c.tier, status: c.status, at: c.at })))
      return
    }
    if (req.method === 'POST' && url === '/approve') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const body = parsed.value
      const id = typeof body.id === 'string' ? body.id : ''
      const decision = body.decision === 'approved' ? 'approved' : body.decision === 'denied' ? 'denied' : null
      if (!id || !decision) { json(res, 400, { error: 'id and decision required' }); return }
      const card = broker.get(id)
      if (!card) { json(res, 404, { error: 'card not found' }); return }
      if (card.goal === 'rust-build') { json(res, 409, { error: 'use /toolchain/approve for build cards' }); return }
      if (broker.expired(card)) { json(res, 410, { error: 'card expired' }); return }
      let decided
      try { decided = broker.decide(id, decision) } catch (e) { json(res, 409, { error: String(e) }); return }
      telemetry.record({ event: 'approval_decided', level: 'info', requestId, fields: { decision } })
      if (decision === 'denied') { json(res, 200, { card: decided, status: 'denied' }); return }
      const result = await runCycle(
        { prompt: card.prompt, actor: card.actor, tier: card.tier, skill: card.skill, goal: card.goal },
        { engine: deps.engine ?? new FakeEngine(), grants: [broker.grant(decided)] },
      )
      json(res, 200, { card: decided, status: result.status, reply: result.reply ?? null,
        rows: result.rows.filter(r => r.phase !== 'goal').map(r => ({ phase: r.phase, handle: r.handle })) })
      return
    }
    if (req.method === 'POST' && url === '/chat') {
      const parsed = await parseBody(req)
      if (parsed.error) { json(res, parsed.error.code, { error: parsed.error.message }); return }
      const body = parsed.value
      let message = '', actor = 'owner-agent'
      try {
        message = bounded(body.message, 'message')
        actor = bounded(body.actor, 'actor', 'owner-agent')
      } catch (e) { json(res, 400, { error: String(e) }); return }
      if (!message) { json(res, 400, { error: 'message required' }); return }
      const tier: Tier = validTier(body.tier) ? body.tier : 'owner'
      const skill = select(idx, message) ?? undefined
      const resCycle = await runCycle(
        { prompt: message, actor, tier, skill, goal: 'chat' },
        { engine: deps.engine ?? new FakeEngine(), grants: [] },
      )
      telemetry.record({ event: 'chat_cycle', level: resCycle.status === 'closed' ? 'info' : 'warn',
        requestId, fields: { status: resCycle.status, tier, skill: skill ?? 'none' } })
      const card = resCycle.status === 'denied'
        ? broker.open({ actor, tier, prompt: message, skill, goal: 'chat' })
        : null
      json(res, 200, {
        status: resCycle.status,
        reply: resCycle.reply ?? null,
        skill: skill ?? null,
        data: resCycle.data ? { source: resCycle.data.source, trusted: resCycle.data.trusted } : null,
        rows: resCycle.rows.filter(r => r.phase !== 'goal').map(r => ({ phase: r.phase, handle: r.handle })),
        approval: card
          ? { needed: true, cardId: card.id, reason: resCycle.reason }
          : { needed: false },
      })
      return
    }
    json(res, 404, { error: 'not found' })
    } catch (e) {
      telemetry.record({ event: 'request_error', level: 'error', requestId, route: routeLabel(url),
        fields: { reason: String(e).slice(0, 120) } })
      if (!res.headersSent) json(res, 500, { error: 'internal' })
    } finally {
      telemetry.record({ event: 'request_completed', level: 'info', requestId, route: routeLabel(url),
        statusClass: statusClass(res.statusCode), durationMs: Date.now() - started,
        fields: { method: String(req.method ?? 'GET') } })
      audit.append({ event: 'request_completed', requestId, route: routeLabel(url),
        statusClass: statusClass(res.statusCode), summary: `${String(req.method ?? 'GET')} ${statusClass(res.statusCode)}` })
    }
  })
}

export async function startServer(deps: ServerDeps = {}): Promise<{ server: Server; port: number }> {
  const server = createServerHandle(deps)
  applyHttpLimits(server)
  const port = deps.port ?? 0
  await new Promise<void>((ok, fail) => server.listen(port, '127.0.0.1', ok).on('error', fail))
  const addr = server.address()
  const actual = typeof addr === 'object' && addr ? addr.port : port
  return { server, port: actual }
}
