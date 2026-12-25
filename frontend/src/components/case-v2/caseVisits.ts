/**
 * When each profile last looked at each booking, kept on this device, so What Happened can light what arrived since.
 * One opening is one visit: the start stays fixed while the page is open.
 */
const KEY = 'mortar.caseVisits.'
/** With no earlier visit, only what arrived in the last day counts as new, so an old case does not open fully lit. */
const FIRST_LOOK_MS = 24 * 60 * 60 * 1000
const KEEP = 200

type Visits = Record<string, string>

function read(profileId: string): Visits {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY + profileId) ?? '{}')
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Visits) : {}
  } catch {
    return {}
  }
}

/** The moment this person's view of the booking starts from: their last look, or a day ago on the first one. */
export function lastLook(profileId: string, bookingId: string, now: string): string {
  const seen = read(profileId)[bookingId]
  return seen && !Number.isNaN(Date.parse(seen)) ? seen : new Date(Date.parse(now) - FIRST_LOOK_MS).toISOString()
}

/** Whether this person has opened this booking before, on this device. */
export const hasLooked = (profileId: string, bookingId: string) => read(profileId)[bookingId] !== undefined

/** Everything up to `at` has been on this person's screen. An earlier time never moves the mark back. */
export function markLooked(profileId: string, bookingId: string, at: string): void {
  const visits = read(profileId)
  if (visits[bookingId] && Date.parse(visits[bookingId]) >= Date.parse(at)) return
  visits[bookingId] = at
  const kept = Object.entries(visits)
    .sort(([, a], [, b]) => Date.parse(b) - Date.parse(a))
    .slice(0, KEEP)
  try {
    localStorage.setItem(KEY + profileId, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    /* Storage is optional: without it, the last day stays lit. */
  }
}

export const isNew = (arrivedAt: string, since: string) => Date.parse(arrivedAt) > Date.parse(since)
