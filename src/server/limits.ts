export const HTTP_LIMITS = {
  requestTimeoutMs: 15000,
  headersTimeoutMs: 10000,
  keepAliveTimeoutMs: 5000,
  maxRequestsPerSocket: 100,
  maxHeaderSize: 16384,
} as const

export function applyHttpLimits(server: any): void {
  server.requestTimeout = HTTP_LIMITS.requestTimeoutMs
  server.headersTimeout = HTTP_LIMITS.headersTimeoutMs
  server.keepAliveTimeout = HTTP_LIMITS.keepAliveTimeoutMs
  server.maxRequestsPerSocket = HTTP_LIMITS.maxRequestsPerSocket
}
