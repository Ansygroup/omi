export interface ToolDef {
  name: string
  description: string
  schema: object
  load: () => Promise<(args: Record<string, unknown>) => unknown>
}
const registry = new Map<string, ToolDef>()
const loaded = new Map<string, (args: Record<string, unknown>) => unknown>()
export function registerTool(t: ToolDef): void { registry.set(t.name, t); loaded.delete(t.name) }
export function listTools(): ToolDef[] { return [...registry.values()] }

export function search(query: string): { name: string; description: string }[] {
  return listTools().filter(t => t.description.toLowerCase().includes(query.toLowerCase()))
    .map(({ name, description }) => ({ name, description }))
}

export async function describe(name: string): Promise<object> {
  const t = listTools().find(x => x.name === name)
  if (!t) throw new Error(`unknown tool ${name}`)
  return t.schema
}

export async function call(name: string, args: Record<string, unknown>): Promise<unknown> {
  const t = listTools().find(x => x.name === name)
  if (!t) throw new Error(`unknown tool ${name}`)
  let fn = loaded.get(name)
  if (!fn) { fn = await t.load(); loaded.set(name, fn) }
  return fn(args)
}
