/* A sign-in link carries a one-use code (`#code=`, agent mode) or the owner token (`#token=`) in the URL fragment,
 * which no request sends (docs/trd/site.md#owner-sign-in, docs/trd/agent.md#gateway). */

const SIGN_IN = /^#token=(.*)$/s
const CODE_LINK = /^#code=(.*)$/s
const TOKEN = /^[A-Za-z0-9_-]{8,128}$/
const CODE = /^[0-9a-f]{64}$/

/**
 * Reads a sign-in fragment. `undefined`: not a sign-in link. `null`: a sign-in fragment without a usable token,
 * to remove all the same. Otherwise the token to store.
 */
export function signInToken(hash: string): string | null | undefined {
  const match = SIGN_IN.exec(hash)
  if (!match) return undefined
  let value: string
  try {
    value = decodeURIComponent(match[1] ?? '').trim()
  } catch {
    return null
  }
  return TOKEN.test(value) ? value : null
}

/**
 * Reads a one-use `#code=` fragment. `undefined`: not a code link. `null`: malformed code, still remove the fragment.
 * Otherwise the hex code to exchange with `POST /api/login`.
 */
export function signInCode(hash: string): string | null | undefined {
  const match = CODE_LINK.exec(hash)
  if (!match) return undefined
  let value: string
  try {
    value = decodeURIComponent(match[1] ?? '').trim()
  } catch {
    return null
  }
  return CODE.test(value) ? value : null
}
