/** `show_what_if`: the past pace at another pace, worked out by code and kept out of the figures a drawing may use. */
import { describe, expect, test } from 'bun:test'
import {
  changePace,
  DEFAULT_SEED,
  DEMO_PROFILES,
  generate,
  projectionCount,
  projectPace,
  REFERENCE_DATE,
  scopeSnapshot,
  STORIES,
  type Snapshot
} from '@mortar/core'
import { composeFigures, createFigureLedger } from '../figures'
import { runWhatIf, WHAT_IF_LIMITS } from '../what-if'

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
const DRAWN = '2026-12-24T04:00:00.000Z'
const ASKED = { measure: 'spa_signings', months: 6, change: -20 }

describe('runWhatIf', () => {
  test('gives the projection at the past pace, the change asked, and both totals to the model', () => {
    const { projection, bookingIds } = projectPace(DEMO, 'spa_signings', 6)
    const result = runWhatIf(ASKED, DEMO, DRAWN)
    expect(result.block).toEqual({ kind: 'what_if', ...projection!, change: -20, drawnAt: DRAWN })
    expect(result.bookingIds).toEqual(bookingIds)
    const past = projection!.total.expected
    const changed = changePace(projection!, -20).total.expected
    expect(changed).toBeLessThan(past)
    expect(result.text).toContain(`about ${projectionCount('spa_signings', past)}`)
    expect(result.text).toContain(`about ${projectionCount('spa_signings', changed)}`)
    expect(result.text).toContain(`difference: ${past - changed} fewer`)
    expect(result.text).toContain('never call it the forecast')
  })

  test('says more for a faster pace, with money written as money', () => {
    const result = runWhatIf({ measure: 'booking_value', months: 1, change: 30 }, DEMO, DRAWN)
    expect(result.text).toMatch(/difference: RM \d+\.\dm more/)
  })

  test.each([
    ['an unknown measure', { measure: 'sales' }],
    ['no months', { months: 0 }],
    ['too many months', { months: 13 }],
    ['part of a month', { months: 1.5 }],
    ['a change below the least', { change: WHAT_IF_LIMITS.least - 1 }],
    ['a change above the most', { change: WHAT_IF_LIMITS.most + 1 }],
    ['part of a percent', { change: 12.5 }],
    ['a change in words', { change: '-20' }],
    ['no change given', { change: undefined }]
  ])('refuses %s', (_label, wrong) => {
    const result = runWhatIf({ ...ASKED, ...wrong }, DEMO, DRAWN)
    expect(result.block).toBeNull()
    expect(result.text).toContain('Nothing was shown')
  })

  test.each([WHAT_IF_LIMITS.least, WHAT_IF_LIMITS.most])('takes a change of %i', (change) => {
    expect(runWhatIf({ ...ASKED, change }, DEMO, DRAWN).block).not.toBeNull()
  })

  test('sends a change of 0 to show_projection', () => {
    const result = runWhatIf({ ...ASKED, change: 0 }, DEMO, DRAWN)
    expect(result.block).toBeNull()
    expect(result.text).toContain('show_projection')
  })

  test('gives the reason, and the bookings it rests on, instead of a block', () => {
    const short = { ...DEMO, bookings: DEMO.bookings.slice(0, 3) }
    const result = runWhatIf(ASKED, short, DRAWN)
    expect(result.block).toBeNull()
    expect(result.text).toContain('Too little history')
    expect(result.bookingIds).toEqual(short.bookings.map((b) => b.id))

    const loanDesk = scopeSnapshot(
      DEMO,
      DEMO_PROFILES.find((p) => p.persona === 'loan-admin')!
    )
    expect(runWhatIf(ASKED, loanDesk, DRAWN)).toMatchObject({ block: null, bookingIds: [] })
  })

  test('its figures are no source for a drawing of figures', () => {
    const { text } = runWhatIf(ASKED, DEMO, DRAWN)
    const figure = /about (\d+) SPA/.exec(text)![1]!
    const drawing = {
      title: 'What The Records Show',
      form: 'figures',
      rows: [{ label: 'Expected', values: [{ value: figure }] }]
    }
    const draw = (tool: string) => {
      const ledger = createFigureLedger()
      ledger.add(tool, text)
      return composeFigures(drawing, ledger, { restore: () => null }, new Set(), new Date(DRAWN)).block
    }
    // The same words from a record tool would be drawn, so it is the tool that is refused.
    expect(draw('count_sales')).not.toBeNull()
    expect(draw('show_what_if')).toBeNull()
  })
})
