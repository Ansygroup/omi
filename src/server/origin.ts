export interface OriginCheck { ok: boolean; reason: string }

function localName(value: string): boolean {
  const host = value.replace(/^\[/, '').replace(/\]$/, '').toLowerCase()
  return host === '127.0.0.1' || host === 'localhost' || host === '::1'
}

function authority(value: string): { host: string; port: string } | undefined {
  const m = /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(value.trim())
  if (!m) return undefined
  const port = m[2] ?? ''
  if (port && (Number(port) < 1 || Number(port) > 65535)) return undefined
  return { host: m[1], port }
}

export function checkLoopbackRequest(req: { headers?: Record<string, any> }): OriginCheck {
  const rawHost = req.headers?.host
  const host = typeof rawHost === 'string' ? authority(rawHost) : undefined
  if (!host || !localName(host.host)) return { ok: false, reason: 'host not loopback' }

  const rawOrigin = req.headers?.origin
  if (rawOrigin === undefined || rawOrigin === '') return { ok: true, reason: 'no origin' }
  if (typeof rawOrigin !== 'string' || rawOrigin === 'null') return { ok: false, reason: 'invalid origin' }

  let url: URL
  try { url = new URL(rawOrigin) } catch { return { ok: false, reason: 'invalid origin' } }
  if (url.protocol !== 'http:' || !localName(url.hostname)) return { ok: false, reason: 'origin not loopback' }
  if (url.port !== host.port) return { ok: false, reason: 'origin port mismatch' }
  return { ok: true, reason: 'loopback origin' }
}
