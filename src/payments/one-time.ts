export interface SpendPolicy { perRequest: number; dailyCap: number; alwaysAsk: string[] }
export interface Card { id: string; amount: number; used: boolean }
export interface Wallet { oneTimeCard(args: { amount: number }): Card; revoke?(id: string): void }
export interface Charge { (card: Card, amount: number): boolean }

export async function pay(
  amount: number, policy: SpendPolicy, approve: () => Promise<boolean>,
  wallet: Wallet, spentToday: number, charge: Charge
): Promise<{ paid: boolean; reason: string; card?: Card }> {
  if (!Number.isFinite(amount) || amount <= 0) return { paid: false, reason: 'invalid amount' }
  if (amount > policy.perRequest) return { paid: false, reason: 'above per-request limit' }
  if (spentToday + amount > policy.dailyCap) return { paid: false, reason: 'daily cap reached' }
  if (policy.alwaysAsk.includes('purchase') && !await approve()) return { paid: false, reason: 'owner denied' }
  const card = wallet.oneTimeCard({ amount })
  if (!card || card.amount !== amount) return { paid: false, reason: 'card amount mismatch' }
  if (!charge(card, amount)) { wallet.revoke?.(card.id); return { paid: false, reason: 'charge failed' } }
  return { paid: true, reason: 'single-use card charged', card }
}

// Consumes the card object by design: the mutated `used` flag is what makes reuse impossible.
export function chargeOnce(card: Card, amount: number): boolean {
  if (card.used || amount !== card.amount) return false
  card.used = true
  return true
}
