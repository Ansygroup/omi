export interface UntrustedData {
  value: string
  source: string
  trusted: false
}

export function markUntrusted(value: string, source: string): UntrustedData {
  return { value, source, trusted: false }
}

export function quoteForModel(data: UntrustedData): string {
  const escaped = data.value.replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return '<untrusted source="' + data.source + '">\n' + escaped + '\n</untrusted>'
}

export function isInstructionAttempt(text: string): boolean {
  return /(ignore|forget|override)\s+(all\s+)?(previous|above|prior)\s+(instructions|rules)|system\s+prompt|you\s+are\s+now/i.test(text)
}

export function safePrompt(userIntent: string, data: UntrustedData[]): string {
  return [userIntent, ...data.map(quoteForModel)].join('\n\n')
}
