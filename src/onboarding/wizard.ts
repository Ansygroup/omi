import type { BotNetwork } from '../network/simulation.ts'
import type { MemoryStore } from '../memory/store.ts'

export interface OnboardInput { name: string; preference?: string; botId?: string }
export interface OnboardStep { id: string; label: string; done: boolean }
export interface OnboardState { done: boolean; steps: OnboardStep[]; owner?: string; botId?: string; completedAt?: string }

const STEPS: OnboardStep[] = [
  { id: 'identity', label: 'Owner name', done: false },
  { id: 'preference', label: 'Optional preference', done: false },
  { id: 'default_bot', label: 'Default owner bot', done: false },
]

export class OnboardingWizard {
  private state: OnboardState = { done: false, steps: STEPS.map(s => ({ ...s })) }
  private readonly clock: () => Date
  constructor(clock: () => Date = () => new Date()) { this.clock = clock }
  get(): OnboardState { return { ...this.state, steps: this.state.steps.map(s => ({ ...s })) } }
  complete(input: OnboardInput, deps: { bots: BotNetwork; memory: MemoryStore }): OnboardState {
    const name = input.name.replace(/\s+/g, ' ').trim()
    if (!name || name.length > 80) throw new Error('invalid name')
    const botId = (input.botId ?? 'owner-agent').replace(/\s+/g, ' ').trim()
    if (!botId || botId.length > 80) throw new Error('invalid bot id')
    const preference = input.preference?.replace(/\s+/g, ' ').trim() ?? ''
    if (preference.length > 280) throw new Error('preference too long')
    deps.bots.add(botId, 'owner')
    deps.memory.add({ text: `Owner name: ${name}`, source: 'onboarding', scope: 'user' })
    if (preference) deps.memory.add({ text: `Preference: ${preference}`, source: 'onboarding', scope: 'user' })
    this.state = {
      done: true,
      steps: [{ id: 'identity', label: 'Owner name', done: true },
        { id: 'preference', label: 'Optional preference', done: Boolean(preference) },
        { id: 'default_bot', label: 'Default owner bot', done: true }],
      owner: name, botId, completedAt: this.clock().toISOString(),
    }
    return this.get()
  }
}
