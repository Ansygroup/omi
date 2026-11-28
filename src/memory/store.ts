import { createHash } from 'node:crypto'
export interface NoteInput { text: string; source: string; scope?: 'user' | 'environment' }
export interface Note extends NoteInput { id: string; at: string; scope: 'user' | 'environment'; correctedAt?: string }
export interface StoreDeps { clock?: () => Date; maxChars?: number }

export class MemoryStore {
  private readonly clock: () => Date
  private readonly maxChars: number
  private notes = new Map<string, Note>()
  constructor(deps: StoreDeps = {}) { this.clock = deps.clock ?? (() => new Date()); this.maxChars = deps.maxChars ?? 280 }
  add(input: NoteInput): Note {
    const text = input.text.replace(/\s+/g, ' ').trim()
    if (!text || !input.source.trim()) throw new Error('text and source required')
    if (text.length > this.maxChars) throw new Error('note too long')
    const at = this.clock().toISOString()
    const id = createHash('sha256').update(`${at}|${input.source}|${text}`).digest('hex').slice(0, 12)
    const note: Note = { id, text, source: input.source, scope: input.scope ?? 'user', at }
    this.notes.set(id, note)
    return note
  }
  list(): Note[] { return [...this.notes.values()] }
  snapshot(): Note[] { return this.list() }
  import(notes: unknown[]): void {
    const next = new Map<string, Note>()
    for (const n of notes) {
      const v = n as Note
      if (!v || typeof v.id !== 'string' || typeof v.text !== 'string' || typeof v.source !== 'string' || typeof v.at !== 'string') throw new Error('invalid note')
      next.set(v.id, v)
    }
    this.notes = next
  }
  get(id: string): Note | undefined { return this.notes.get(id) }
  correct(id: string, text: string): Note {
    const n = this.notes.get(id)
    if (!n) throw new Error('note not found')
    const clean = text.replace(/\s+/g, ' ').trim()
    if (!clean || clean.length > this.maxChars) throw new Error('invalid correction')
    const next = { ...n, text: clean, correctedAt: this.clock().toISOString() }
    this.notes.set(id, next)
    return next
  }
  forget(id: string): boolean { return this.notes.delete(id) }
  context(): string { return this.list().map(n => `${n.text} [${n.source}]`).join('\n') }
}
