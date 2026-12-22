import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, linkSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { z } from 'zod'

// One-use sign-in link for the agent dashboard (docs/trd/agent.md#gateway).
// Only the SHA-256 hash of the code is stored on disk.

const TTL_MS = 10 * 60_000
const MAX_TRIES = 5

const loginSchema = z.strictObject({
  hash: z.string().regex(/^[0-9a-f]{64}$/),
  expiresAt: z.number().finite(),
  tries: z.number().int().min(0)
})

const hashCode = (code: string) => createHash('sha256').update(code).digest('hex')

function writeJsonAtomic(file: string, value: unknown): void {
  const next = `${file}.next`
  writeFileSync(next, JSON.stringify(value), { mode: 0o600 })
  chmodSync(next, 0o600)
  renameSync(next, file)
}

export function loginLink(port: number, code: string): string {
  return `http://127.0.0.1:${port}/#code=${code}`
}

/** Creates a fresh sign-in code, replaces any earlier one, and returns the raw code once. */
export function createLoginCode(file: string, now = Date.now()): string {
  const code = randomBytes(32).toString('hex')
  writeJsonAtomic(file, { hash: hashCode(code), expiresAt: now + TTL_MS, tries: 0 })
  return code
}

/**
 * Checks and consumes a sign-in code. The file is taken away first, so no code works twice, and a link that `--login`
 * prints meanwhile is another file that nothing here touches. A crash in between voids the code.
 */
export function consumeLoginCode(file: string, code: unknown, now = Date.now()): boolean {
  if (typeof code !== 'string' || code.length === 0 || code.length > 128) return false
  const taken = `${file}.taken`
  try {
    renameSync(file, taken)
  } catch {
    return false
  }
  try {
    const stored = loginSchema.parse(JSON.parse(readFileSync(taken, 'utf8')))
    if (now > stored.expiresAt) return false
    if (timingSafeEqual(Buffer.from(stored.hash, 'hex'), Buffer.from(hashCode(code), 'hex'))) return true
    const tries = stored.tries + 1
    if (tries < MAX_TRIES) {
      writeFileSync(taken, JSON.stringify({ ...stored, tries }))
      // Back in its place, unless a newer one is there.
      linkSync(taken, file)
    }
    return false
  } catch {
    return false
  } finally {
    unlinkSync(taken)
  }
}
