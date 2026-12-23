export interface LinkStatus {
  state: 'not_linked' | 'waiting_for_scan' | 'connected' | 'disconnected' | 'refused' | 'stopped'
  qr?: string
  qrExpiresAt?: string
  reason?: string
  since: string
}
export interface Link {
  status(): LinkStatus
  socket(): unknown
  boot(): void
  start(): void
  stop(): void
  close(): void
}
export const LIMITS: {
  drops: number
  attempts: number
  stableMs: number
  retryMs: number[]
  restartMs: number
  firstQrMs: number
  qrMs: number
  qrGraceMs: number
}
export function createLink(options: {
  makeSocket: (sessionDir: string) => Promise<() => unknown>
  clock: {
    now(): number
    setTimeout(run: () => void, ms: number): unknown
    clearTimeout(timer: unknown): void
  }
  sessionDir: string
  onUpsert?: (sock: unknown, upsert: unknown) => void
  log?: (line: string) => void
}): Link
