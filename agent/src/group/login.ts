import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { chmodSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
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

function removeQuietly(file: string): void {
  try {
    unlinkSync(file)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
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
 * Checks and consumes a sign-in code synchronously so two concurrent requests cannot both succeed.
 * The file is removed before returning true. Wrong, used, expired and over-limit codes all return false.
 */
export function consumeLoginCode(file: string, code: unknown, now = Date.now()): boolean {
  if (typeof code !== 'string' || code.length === 0 || code.length > 128) return false
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return false
  }
  let stored: z.infer<typeof loginSchema>
  try {
    stored = loginSchema.parse(JSON.parse(text))
  } catch {
    return false
  }
  if (stored.tries >= MAX_TRIES || now > stored.expiresAt) {
    try {
      removeQuietly(file)
    } catch {
      /* still refused */
    }
    return false
  }
  const expected = Buffer.from(stored.hash, 'hex')
  const actual = Buffer.from(hashCode(code), 'hex')
  if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
    try {
      unlinkSync(file)
      return true
    } catch {
      return false
    }
  }
  const nextTries = stored.tries + 1
  try {
    if (nextTries >= MAX_TRIES) removeQuietly(file)
    else writeJsonAtomic(file, { ...stored, tries: nextTries })
  } catch {
    /* still refused */
  }
  return false
}
