export function assertNoSecretTyped(input: string): void {
  if (/\b(password|passwd|pwd|card|cvc|otp|secret|token|bearer|auth|api[_ -]?key)\b/i.test(input)) throw new Error('use the vault, never type a secret')
}

export function getSecret(store: Record<string, string>, name: string): string {
  const v = store[name]
  if (!v) throw new Error(`no vault entry ${name}`)
  return v
}

export function redact(text: string, secrets: string[]): string {
  return secrets.reduce((t, s) => s ? t.split(s).join('[REDACTED]') : t, text)
}
