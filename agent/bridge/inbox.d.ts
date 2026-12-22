export interface Inbox {
  receive(sock: unknown, upsert: { messages: unknown[]; type: string }): Promise<void>
  drain(): Record<string, unknown>[]
  size(): number
}
export function createInbox(options: {
  allowed: () => { senders: Set<string>; groups: Set<string> }
  sessionDir: string
  home: string
  download: (msg: unknown, sock: unknown) => Promise<Uint8Array>
  log?: (line: string) => void
}): Inbox
