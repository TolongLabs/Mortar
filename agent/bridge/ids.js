import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { expandWhatsAppIdentifiers, normalizeWhatsAppIdentifier } from './allowlist.js'

const FULL_ID = /^\d{5,20}@(?:s\.whatsapp\.net|lid)$/
const RAW_FULL = /^\+?(\d{5,20})(?:[:@]\d+)?@(s\.whatsapp\.net|lid)$/
const DIGITS = /^\+?(\d{5,20})$/

function readMapped(sessionDir, id, suffix) {
  if (!sessionDir) return null
  const file = path.join(sessionDir, `lid-mapping-${id}${suffix}.json`)
  if (!existsSync(file)) return null
  try {
    const value = normalizeWhatsAppIdentifier(JSON.parse(readFileSync(file, 'utf8')))
    return /^\d{5,20}$/.test(value) ? value : null
  } catch {
    return null
  }
}

/** Expands participant or sender ids into full ids the gateway config accepts. */
export function expandFullIds(entries, sessionDir) {
  const serverOf = new Map()
  const seeds = []
  for (const entry of entries) {
    const raw = typeof entry === 'string' ? entry : entry?.value
    const hint = typeof entry === 'string' ? undefined : entry?.server
    if (!raw) continue
    const text = String(raw).trim()
    const full = RAW_FULL.exec(text)
    if (full) {
      serverOf.set(full[1], full[2])
      seeds.push(full[1])
      continue
    }
    const digits = DIGITS.exec(text)
    if (digits && hint) {
      serverOf.set(digits[1], hint)
      seeds.push(digits[1])
    }
  }

  const found = new Set()
  for (const seed of seeds) {
    for (const digits of expandWhatsAppIdentifiers(seed, sessionDir)) {
      found.add(digits)
    }
  }

  // Forward mapping files map phone -> lid; reverse files map lid -> phone.
  for (const digits of found) {
    if (!sessionDir) continue
    const forward = readMapped(sessionDir, digits, '')
    if (forward) {
      if (!serverOf.has(digits)) serverOf.set(digits, 's.whatsapp.net')
      if (!serverOf.has(forward)) serverOf.set(forward, 'lid')
    }
    const reverse = readMapped(sessionDir, digits, '_reverse')
    if (reverse) {
      if (!serverOf.has(digits)) serverOf.set(digits, 'lid')
      if (!serverOf.has(reverse)) serverOf.set(reverse, 's.whatsapp.net')
    }
  }

  const out = []
  for (const digits of found) {
    const server = serverOf.get(digits)
    const id = server ? `${digits}@${server}` : ''
    if (FULL_ID.test(id) && !out.includes(id)) out.push(id)
  }
  return out
}
