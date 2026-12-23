/**
 * The seam that keeps the Guided Tour away from the server. While a practice
 * server is set, every call in `api.ts` is answered by it in the browser, so the
 * tour reads no real booking, opens no session and saves nothing.
 */
export type PracticeServer = (path: string, init?: RequestInit) => Promise<unknown>

let server: PracticeServer | null = null

export const practiceServer = (): PracticeServer | null => server

/** Makes one call to the real server while practice runs: a question asked before the tour is still a real one. */
export function pastPractice<T>(call: () => T): T {
  const held = server
  server = null
  try {
    return call()
  } finally {
    server = held
  }
}

/** Starts practice. Call the returned function to go back to the real server. */
export function startPractice(next: PracticeServer): () => void {
  server = next
  return () => {
    if (server === next) server = null
  }
}
