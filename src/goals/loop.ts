export type Step<T> = () => Promise<T>
export type Judge<T> = (out: T) => Promise<boolean>

export async function runUntilGoal<T>(goal: string, budget: number, step: Step<T>, judge: Judge<T>) {
  let turns = 0
  try {
    for (let turn = 1; turn <= budget; turn++) {
      turns = turn
      const out = await step()
      if (await judge(out)) return { goal, status: 'closed' as const, turns }
    }
    return { goal, status: 'blocked_for_review' as const, turns }
  } catch (e) {
    return { goal, status: 'error' as const, turns, error: String(e) }
  }
}
