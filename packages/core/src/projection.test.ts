import { describe, expect, test } from 'vitest'
import { STORIES } from './fixtures/stories'
import { DEMO_PROFILES, scopeSnapshot } from './profiles'
import { changePace, monthName, projectionCount, projectPace, PROJECTION_MEASURES, type Projection } from './projection'
import { DEFAULT_SEED, generate, REFERENCE_DATE } from './sim'
import { addDays } from './sim/dates'
import { forecastInsights } from './sim/insights'
import type { Booking, CaseEvent, IsoDate, Snapshot } from './types'

const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
const DEMO: Snapshot = {
  meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null },
  bookings: [...generated.bookings, ...STORIES.map((s) => s.booking)],
  applications: [...generated.applications, ...STORIES.flatMap((s) => s.applications)],
  events: [...generated.events, ...STORIES.flatMap((s) => s.events)],
  messages: [],
  playbooks: [],
  tasks: [],
  extractions: [],
  signals: [],
  nextActions: []
}

/** One booking on each of `dates`, each signed `signedAfter` days later when given. */
function made(asOf: IsoDate, dates: IsoDate[], signedAfter?: number, change: Partial<CaseEvent> = {}): Snapshot {
  const bookings: Booking[] = dates.map((bookingDate, i) => ({
    ...DEMO.bookings[0]!,
    id: `BK-${1000 + i}`,
    bookingDate
  }))
  const events = bookings.flatMap((b): CaseEvent[] => {
    if (signedAfter === undefined) return []
    const at = `${addDays(b.bookingDate, signedAfter)}T10:00:00+08:00`
    return [
      {
        ...DEMO.events[0]!,
        id: `EV-${b.id}`,
        bookingId: b.id,
        kind: 'spa_signed',
        status: 'confirmed',
        occurredAt: at,
        recordedAt: at,
        ...change
      }
    ]
  })
  return { ...DEMO, meta: { ...DEMO.meta, referenceDate: asOf }, bookings, applications: [], events }
}
/** Every `gap` days from `from` to `to`. */
const every = (gap: number, from: IsoDate, to: IsoDate) => {
  const dates: IsoDate[] = []
  for (let d = from; d <= to; d = addDays(d, gap)) dates.push(d)
  return dates
}
const drawn = (snapshot: Snapshot, measure: (typeof PROJECTION_MEASURES)[number], months: number): Projection => {
  const { projection } = projectPace(snapshot, measure, months)
  if (!projection) throw new Error('expected a projection')
  return projection
}

describe('projectPace', () => {
  test('a steady pace carries on, month length and all, and its months start after the one under way', () => {
    const p = drawn(made('2026-09-10', every(1, '2026-03-01', '2026-09-10')), 'new_bookings', 6)
    expect(p.months.map((m) => [m.month, m.expected])).toEqual([
      ['2026-10', 31],
      ['2026-11', 30],
      ['2026-12', 31],
      ['2027-01', 31],
      ['2027-02', 28],
      ['2027-03', 31]
    ])
    // The ten days of September so far neither slow the pace nor read as a whole month.
    expect(p.past[p.past.length - 1]).toEqual({ month: '2026-09', value: 10, soFar: true })
    expect(p.past.slice(0, -1).every((m) => !m.soFar && m.value >= 30)).toBe(true)
  })

  test.each(PROJECTION_MEASURES)(
    'the range of %s holds the pace, widens each month and adds up as shown',
    (measure) => {
      const p = drawn(DEMO, measure, 12)
      expect(p.months).toHaveLength(12)
      const widths = p.months.map(
        (m) => (m.high - m.low) / Number(new Date(Date.UTC(+m.month.slice(0, 4), +m.month.slice(5), 0)).getUTCDate())
      )
      for (const m of p.months) {
        expect(m.low).toBeGreaterThanOrEqual(0)
        expect(m.low).toBeLessThan(m.expected)
        expect(m.high).toBeGreaterThan(m.expected)
      }
      expect(widths[11]!).toBeGreaterThan(widths[5]!)
      expect(widths[5]!).toBeGreaterThan(widths[0]!)
      for (const key of ['expected', 'low', 'high'] as const)
        expect(p.total[key]).toBe(p.months.reduce((n, m) => n + m[key], 0))
    }
  )

  test('months that happen to match still leave a range', () => {
    const p = drawn(made('2026-08-31', every(2, '2026-03-05', '2026-08-31')), 'new_bookings', 1)
    expect(p.months[0]!.high - p.months[0]!.low).toBeGreaterThanOrEqual(6)
  })

  test('reads no event after the report date, not yet recorded, or not confirmed', () => {
    const days = every(3, '2026-04-01', '2026-08-20')
    const base = made('2026-09-18', days, 20)
    const known = drawn(base, 'spa_signings', 3)
    const more = every(1, '2026-08-25', '2026-08-29')
    const extra = (change: Partial<CaseEvent>, after = 20): Snapshot => {
      const added = made('2026-09-18', more, after, change)
      const rename = (id: string) => id.replace('BK-1', 'BK-7')
      return {
        ...base,
        bookings: [...base.bookings, ...added.bookings.map((b) => ({ ...b, id: rename(b.id) }))],
        events: [...base.events, ...added.events.map((e) => ({ ...e, id: `X${e.id}`, bookingId: rename(e.bookingId) }))]
      }
    }
    expect(drawn(extra({}), 'spa_signings', 3).total.expected).toBeGreaterThan(known.total.expected)
    for (const snapshot of [
      extra({ status: 'provisional' }),
      extra({ recordedAt: '2026-09-19T09:00:00+08:00' }),
      extra({}, 40)
    ])
      expect(drawn(snapshot, 'spa_signings', 3).months).toEqual(known.months)
    const later = made('2026-09-18', [...days, '2026-09-19', '2026-10-01'])
    expect(drawn(later, 'new_bookings', 3).months).toEqual(drawn(made('2026-09-18', days), 'new_bookings', 3).months)
  })

  test('the first 30 days, when nothing could have signed yet, do not slow the signing pace', () => {
    const p = drawn(made('2026-09-18', every(1, '2026-05-01', '2026-09-18'), 29), 'spa_signings', 1)
    expect(p.months[0]).toMatchObject({ month: '2026-10', expected: 31 })
  })

  test('only the last 180 days set the pace', () => {
    const old = every(1, '2025-06-01', '2025-12-31')
    const now = every(3, '2026-01-01', '2026-09-18')
    expect(drawn(made('2026-09-18', [...old, ...now]), 'new_bookings', 2).months).toEqual(
      drawn(made('2026-09-18', now), 'new_bookings', 2).months
    )
  })

  test.each([
    ['no booking', made('2026-09-18', [])],
    ['under 60 days', made('2026-09-18', every(1, '2026-07-22', '2026-09-18'))],
    ['under 10 records', made('2026-09-18', every(20, '2026-05-01', '2026-09-18'))]
  ])('says so plainly with %s', (_label, snapshot) => {
    const result = projectPace(snapshot, 'new_bookings', 6)
    expect(result.projection).toBeNull()
    expect('reason' in result && result.reason).toContain('Too little history')
    expect(result.bookingIds).toHaveLength(snapshot.bookings.length)
  })

  test('counts only what the person may open, and refuses a desk whose bookings leave it', () => {
    const [sales] = DEMO_PROFILES
    const scoped = scopeSnapshot(DEMO, sales!)
    const mine = projectPace(scoped, 'new_bookings', 6)
    expect(mine.bookingIds.sort()).toEqual(scoped.bookings.map((b) => b.id).sort())
    expect(mine.projection!.total.expected).toBeLessThan(drawn(DEMO, 'new_bookings', 6).total.expected)
    expect(mine.projection!.basis).toContain('on bookings you can open')
    for (const profile of DEMO_PROFILES.filter((p) => p.persona === 'loan-admin' || p.persona === 'legal-admin'))
      for (const measure of PROJECTION_MEASURES)
        expect(projectPace(scopeSnapshot(DEMO, profile), measure, 6)).toMatchObject({
          projection: null,
          bookingIds: []
        })
  })

  test('on the demo data the first month sits beside the day-30 forecast, and is never called it', () => {
    const { forecast } = forecastInsights(DEMO, REFERENCE_DATE)
    const p = drawn(DEMO, 'spa_signings', 6)
    const [first] = p.months
    expect(first!.low).toBeLessThanOrEqual(forecast.expectedSignings)
    expect(first!.high).toBeGreaterThanOrEqual(forecast.expectedSignings)
    expect(p.takeaway).not.toContain('forecast')
    expect(p.basis).toContain('It is not the day-30 forecast')
  })

  test('a month is named in three letters', () => {
    expect(monthName('2026-09')).toBe('Sep 2026')
  })
})

describe('changePace', () => {
  test.each(PROJECTION_MEASURES)('no change to %s gives the projection back', (measure) => {
    const p = drawn(DEMO, measure, 12)
    expect(changePace(p, 0)).toEqual({ months: p.months, total: p.total })
  })

  test.each(PROJECTION_MEASURES)(
    'across every change to %s, a faster pace is never less, nothing is below zero, and the total adds up',
    (measure) => {
      const p = drawn(DEMO, measure, 12)
      const step = measure === 'booking_value' ? 100_000 : 1
      let before = changePace(p, -100)
      for (let percent = -99; percent <= 200; percent++) {
        const changed = changePace(p, percent)
        for (const key of ['expected', 'low', 'high'] as const) {
          expect(changed.total[key]).toBe(changed.months.reduce((n, m) => n + m[key], 0))
          changed.months.forEach((m, i) => {
            expect(m[key]).toBeGreaterThanOrEqual(before.months[i]![key])
            expect(m[key] % step).toBe(0)
          })
        }
        before = changed
      }
      expect(changePace(p, -150).total).toEqual({ expected: 0, low: 0, high: 0 })
    }
  )

  test('scales each month, rounded by the step of its measure', () => {
    const month = { month: '2027-01', expected: 21, low: 15, high: 25 }
    expect(changePace({ measure: 'spa_signings', months: [month] }, -20).months).toEqual([
      { month: '2027-01', expected: 17, low: 12, high: 20 }
    ])
    const value = { month: '2027-01', expected: 4_300_000, low: 3_000_000, high: 5_100_000 }
    expect(changePace({ measure: 'booking_value', months: [value, value] }, 30)).toMatchObject({
      total: { expected: 11_200_000, low: 7_800_000, high: 13_200_000 }
    })
  })

  test('one of a thing is named in the singular', () => {
    expect(projectionCount('spa_signings', 1)).toBe('1 SPA signing')
    expect(projectionCount('new_bookings', 2)).toBe('2 new bookings')
    expect(projectionCount('booking_value', 12_300_000)).toBe('RM 12.3m of new bookings')
  })
})
