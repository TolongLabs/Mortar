import { describe, expect, it } from 'vitest'
import { REFERENCE_DATE } from '../sim/constants'
import { STORIES, shiftStoryDates } from './stories'

const DAY = 86_400_000
const ISO = /^(\d{4}-\d{2}-\d{2})(.*)$/s
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY)
const MSG = 'MSG-9006-3'

/** Walks both trees together: every ISO date moved by `n` days with its time kept, every other value equal. */
function expectShifted(before: unknown, after: unknown, n: number, path = ''): void {
  if (typeof before === 'string') {
    const m = ISO.exec(before)
    if (m && /^20\d\d/.test(before)) expect(after, path).toBe(`${addDays(m[1]!, n)}${m[2]}`)
    else if (!path.endsWith(`${MSG}.body`)) expect(after, path).toBe(before)
    return
  }
  if (Array.isArray(before)) {
    expect(Array.isArray(after), path).toBe(true)
    expect((after as unknown[]).length, path).toBe(before.length)
    before.forEach((item, i) => expectShifted(item, (after as unknown[])[i], n, `${path}[${i}]`))
    return
  }
  if (before && typeof before === 'object') {
    const b = before as Record<string, unknown>
    const a = after as Record<string, unknown>
    expect(Object.keys(a).sort(), path).toEqual(Object.keys(b).sort())
    // A message is named by its id in the path so its body can be told apart below.
    const here = typeof b.id === 'string' && b.id === MSG ? `${path}.${MSG}` : path
    for (const key of Object.keys(b)) expectShifted(b[key], a[key], n, `${here}.${key}`)
    return
  }
  expect(after, path).toBe(before)
}

describe('shiftStoryDates', () => {
  it('moves nothing when the target is the day the stories are written for', () => {
    expect(shiftStoryDates(STORIES, REFERENCE_DATE)).toEqual(STORIES)
  })

  it.each(['2026-12-16', '2026-12-20', '2027-01-05', '2026-09-30'])(
    'moves every story date by the same number of days (to %s), keeping times and everything else',
    (to) => {
      const n = daysBetween(REFERENCE_DATE, to)
      const shifted = shiftStoryDates(STORIES, to)
      expect(shifted).toHaveLength(STORIES.length)
      expectShifted(STORIES, shifted, n)
    }
  )

  it('does not change the original stories', () => {
    const snapshot = JSON.stringify(STORIES)
    shiftStoryDates(STORIES, '2026-12-16')
    expect(JSON.stringify(STORIES)).toBe(snapshot)
  })

  it('rewrites MSG-9006-3 to the shifted weekday and date and nothing else in its text', () => {
    const original = STORIES.flatMap((s) => s.messages).find((m) => m.id === MSG)!
    expect(original.body).toContain('Friday, 25 September 2026')
    for (const to of ['2026-12-16', '2026-09-22', '2027-01-05']) {
      const n = daysBetween(REFERENCE_DATE, to)
      const day = new Date(Date.parse(`${addDays('2026-09-25', n)}T00:00:00Z`))
      const weekday = day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
      const long = day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      const message = shiftStoryDates(STORIES, to)
        .flatMap((s) => s.messages)
        .find((m) => m.id === MSG)!
      expect(message.body).toBe(original.body.replace('Friday, 25 September 2026', `${weekday}, ${long}`))
    }
  })

  it('leaves no story text pointing at 25 September 2026 once shifted away from it', () => {
    const text = JSON.stringify(shiftStoryDates(STORIES, '2026-12-16').flatMap((s) => s.messages))
    expect(text).not.toContain('25 September 2026')
  })
})
