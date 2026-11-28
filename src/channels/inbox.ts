import { createHash } from 'node:crypto'
export interface Channel { id: string; name: string; kind: 'local' | 'sim-telegram' | 'sim-whatsapp' }
export interface InboxEntry { id: string; channel: string; from: string; to: string; text: string; at: string; trusted: false }

export class ChannelInbox {
  private channels = new Map<string, Channel>()
  private entries: InboxEntry[] = []
  private readonly clock: () => Date
  constructor(clock: () => Date = () => new Date()) { this.clock = clock }
  add(name: string, kind: Channel['kind'] = 'local'): Channel {
    const clean = name.replace(/\s+/g, ' ').trim()
    if (!clean || clean.length > 80) throw new Error('invalid channel name')
    if (!['local', 'sim-telegram', 'sim-whatsapp'].includes(kind)) throw new Error('invalid channel kind')
    const id = createHash('sha256').update(`${clean}|${kind}`).digest('hex').slice(0, 12)
    const c = { id, name: clean, kind }
    this.channels.set(id, c)
    return c
  }
  list(): Channel[] { return [...this.channels.values()] }
  get(id: string): Channel | undefined { return this.channels.get(id) }
  send(channelId: string, from: string, to: string, text: string): InboxEntry {
    if (!this.channels.has(channelId)) throw new Error('unknown channel')
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!clean || clean.length > 2000) throw new Error('invalid message')
    const at = this.clock().toISOString()
    const id = createHash('sha256').update(`${channelId}|${from}|${to}|${at}|${clean}`).digest('hex').slice(0, 12)
    const e: InboxEntry = { id, channel: channelId, from, to, text: clean, at, trusted: false }
    this.entries.push(e)
    return e
  }
  inbox(channelId?: string, limit = 100): InboxEntry[] {
    const filtered = channelId ? this.entries.filter(e => e.channel === channelId) : this.entries
    return filtered.slice(-Math.min(limit, 100))
  }
}
