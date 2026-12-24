/** The two analyses drawn in an answer (#810): the same figures as Forecast, and No Data for one Mortar lacks. */
import { describe, expect, it } from 'vitest'
import { analyse, type Analysis } from './analyses'
import { FORECAST_CARD_QUESTIONS, FORECAST_DOCUMENT_QUESTIONS, askBrain, buildAskContext, matchQuestion } from './brain'
import { STORIES } from './fixtures/stories'
import { NEARBY_PROJECTS } from './fixtures/nearbyProjects'
import { nearbyTakeaway, ourUnitTypes, projectFigures, soldBookings } from './forecastNearby'
import { DEFAULT_PROJECT_SETTINGS } from './projectSettings'
import { DEMO_PROFILES, scopeSnapshot } from './profiles'
import { ballInCourt } from './ball'
import { DEFAULT_ASSUMPTIONS, DEFAULT_SEED, REFERENCE_DATE, demoPaperEvents, generate, summarizeCases } from './sim'
import { forecastInsights } from './sim/insights'
import { secondBankScenario } from './sim/planning'
import type { Snapshot } from './types'

const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
const EVERYTHING: Snapshot = {
  bookings: [...generated.bookings, ...STORIES.map((s) => s.booking)],
  applications: [...generated.applications, ...STORIES.flatMap((s) => s.applications)],
  events: [...generated.events, ...STORIES.flatMap((s) => s.events)],
  messages: [],
  playbooks: [],
  tasks: [],
  extractions: [],
  signals: [],
  nextActions: [],
  meta: { seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, resetAt: null }
}
const as = (id: string) =>
  scopeSnapshot(
    EVERYTHING,
    DEMO_PROFILES.find((p) => p.id === id)!
  )
const manager = as('manager')
const sales = as('sales-nurul-aina')
const loan = as('loan-tan-mei-ling')
const narrowed = (snapshot: Snapshot, keep: (id: string) => boolean): Snapshot => ({
  ...snapshot,
  bookings: snapshot.bookings.filter((b) => keep(b.id)),
  applications: snapshot.applications.filter((a) => keep(a.bookingId)),
  events: snapshot.events.filter((e) => keep(e.bookingId))
})
const insights = (s: Snapshot) => forecastInsights(s, s.meta.referenceDate, { model: s.forecastModel })
const bar = (a: Analysis, label: string) => a.bars.rows.find((r) => r.label === label)

describe('loans by bank', () => {
  // As the demo has it: the papers are in, so a booking sent to a bank waits on that bank.
  const seeded: Snapshot = { ...manager, events: [...manager.events, ...demoPaperEvents(manager, REFERENCE_DATE)] }
  it('counts the loans each bank has yet to decide, most first, on the bookings a bank holds', () => {
    const { analysis, bookingIds } = analyse('loans_by_bank', seeded)
    const cases = summarizeCases(seeded, seeded.meta.referenceDate, DEFAULT_ASSUMPTIONS)
    const held = cases.filter((c) => ballInCourt(c).holder === 'bank')
    const waiting = held.flatMap((c) => c.applications.filter((a) => a.status === 'submitted'))
    const banks = [...new Set(waiting.map((a) => a.bank))]
    expect(banks.length).toBeGreaterThan(1)
    expect([...bookingIds].sort()).toEqual(
      held
        .filter((c) => c.applications.some((a) => a.status === 'submitted'))
        .map((c) => c.bookingId)
        .sort()
    )
    expect(analysis.table.rows).toHaveLength(banks.length)
    for (const bank of banks) {
      const loans = waiting.filter((a) => a.bank === bank)
      const longest = Math.max(...loans.map((a) => a.pendingWorkDays ?? 0))
      expect(analysis.table.rows.find((r) => r.name === bank)!.values).toEqual([
        String(loans.length),
        `${longest} working ${longest === 1 ? 'day' : 'days'}`
      ])
    }
    const values = analysis.bars.rows.map((r) => r.value!)
    expect(values).toEqual([...values].sort((a, b) => b - a))
    expect(analysis.bars.of).toBe(values[0])
  })

  it('says so when no loan is waiting, and names no leader when two banks are level', () => {
    expect(
      analyse(
        'loans_by_bank',
        narrowed(seeded, () => false)
      ).analysis
    ).toMatchObject({
      takeaway: 'No loan is waiting on a bank now.',
      table: { rows: [] },
      bars: { of: 0, rows: [] }
    })
    const cases = summarizeCases(seeded, seeded.meta.referenceDate, DEFAULT_ASSUMPTIONS)
    const firstOf = new Map(
      cases
        .filter((c) => ballInCourt(c).holder === 'bank')
        .flatMap((c) => c.applications.filter((a) => a.status === 'submitted').map((a) => [a.bank, c] as const))
        .filter(([, c]) => c.applications.filter((a) => a.status === 'submitted').length === 1)
    )
    const two = [...firstOf.values()].slice(0, 2).map((c) => c.bookingId)
    expect(
      analyse(
        'loans_by_bank',
        narrowed(seeded, (id) => two.includes(id))
      ).analysis.takeaway
    ).toBe('2 loans wait on 2 banks; 2 banks have the most, 1 each.')
  })
})

describe('nearby Bumiputera units and unit types', () => {
  const sold = soldBookings(manager.bookings, manager.events)
  const distances = ['0 km', '0.4 km', '1.8 km', '3.1 km']

  it('counts Bumiputera units, not all units, ours from the signed bookings and theirs from the fixture', () => {
    const { analysis, bookingIds } = analyse('nearby_bumiputera', manager)
    const ours = sold.filter((b) => b.bumiputera).length
    expect(ours).toBeLessThan(sold.length)
    expect(analysis.table.columns).toEqual(['Project', 'Distance', 'Bumiputera Units Sold'])
    expect(analysis.table.rows.map((r) => r.values)).toEqual(
      [ours, 118, 103, 64].map((n, i) => [distances[i], String(n)])
    )
    expect(analysis.bars.rows.map((r) => r.value)).toEqual([ours, 118, 103, 64])
    expect(analysis.takeaway).toBe(
      `${DEFAULT_PROJECT_SETTINGS.projectName}: ${ours} Bumiputera units sold. Nearby projects average 95; Meranti Row is highest at 118.`
    )
    expect(bookingIds).toEqual(sold.map((b) => b.id))
  })

  it('reads No Data where no signed booking carries the mark, or a desk loses bookings as they sign', () => {
    const unmarked = { ...manager, bookings: manager.bookings.map((b) => ({ ...b, bumiputera: null })) }
    for (const snapshot of [unmarked, { ...manager, signedLeave: true }]) {
      const { analysis } = analyse('nearby_bumiputera', snapshot)
      expect(analysis.table.rows[0]!.values).toEqual(['0 km', 'No Data'])
      expect(analysis.bars.rows[0]!.value).toBeNull()
      expect(analysis.takeaway).toContain('No Data on Bumiputera units sold')
    }
    expect(analyse('nearby_bumiputera', sales).analysis.takeaway).toContain('in the bookings you can open')
  })

  it('names the unit type that sells fastest at each project, and the one that leads', () => {
    const { analysis, bookingIds } = analyse('nearby_unit_types', manager)
    const best = ourUnitTypes(manager, REFERENCE_DATE).sort((a, b) => b.soldAMonth - a.soldAMonth)[0]!
    const ours = `${best.model.name}, ${best.model.bedrooms} Bed`
    expect(analysis.table.rows.map((r) => r.values)).toEqual([
      ['0 km', ours, String(best.soldAMonth)],
      ['0.4 km', '3 Bed', '11'],
      ['1.8 km', '3 Bed', '7'],
      ['3.1 km', '2 Bed', '6']
    ])
    expect(analysis.takeaway).toBe(
      `3 Bed sells fastest nearby, at 11 a month at Meranti Row; at ${DEFAULT_PROJECT_SETTINGS.projectName} it is ${ours}, at ${best.soldAMonth} a month.`
    )
    expect(bookingIds).toEqual(sold.map((b) => b.id))
    // No booking records its unit type, so the reader is told how it was read.
    expect(analysis.basis).toContain('A unit counts as the type nearest its price')
    expect(analyse('nearby_unit_types', { ...manager, signedLeave: true }).analysis.table.rows[0]!.values).toEqual([
      '0 km',
      'No Data',
      'No Data'
    ])
  })

  it("holds nearby unit types that add up to each project's units", () => {
    for (const p of NEARBY_PROJECTS) {
      expect(p.unitTypes.reduce((n, t) => n + t.sold, 0)).toBe(p.sold)
      expect(p.unitTypes.reduce((n, t) => n + t.total, 0)).toBe(p.total)
    }
  })

  it('leads each question to its own words from the records', () => {
    for (const name of ['nearby_bumiputera', 'nearby_unit_types'] as const) {
      const { analysis } = analyse(name, manager)
      expect(askBrain(FORECAST_CARD_QUESTIONS[name], buildAskContext(manager))?.text).toBe(
        `${analysis.takeaway} ${analysis.basis}`
      )
    }
  })
})

describe('nearby projects', () => {
  it("holds the Forecast page's takeaway, table and shares, ours marked", () => {
    const rows = projectFigures(manager)
    const { analysis } = analyse('nearby_projects', manager)
    expect(analysis.takeaway).toBe(nearbyTakeaway(rows))
    expect(analysis.table.rows).toEqual(
      rows.map((r) => ({
        name: r.name,
        ...(r.ours ? { ours: true } : { note: `${r.distanceKm} km away` }),
        values: [`RM ${r.perSqftRm}`, `${r.soldPct}%`, `${r.daysToSpa} days`]
      }))
    )
    expect(analysis.bars.rows.map((r) => [r.label, r.value, r.display])).toEqual(
      rows.map((r) => [r.name, r.soldPct, `${r.soldPct}%`])
    )
    expect(analysis.bars.rows.filter((r) => r.ours).map((r) => r.label)).toEqual([rows[0]!.name])
    expect(analysis.bars.of).toBe(100)
  })

  it('names every signed booking as behind it, and nothing else', () => {
    const sold = soldBookings(manager.bookings, manager.events).map((b) => b.id)
    const { analysis, bookingIds } = analyse('nearby_projects', manager)
    expect(sold.length).toBeGreaterThan(10)
    expect([...bookingIds].sort()).toEqual([...sold].sort())
    expect(analysis.basis).toBe(`From ${sold.length} signed bookings and 3 nearby projects.`)
  })

  it('has no share sold for a desk that sees part of the project, rather than a small one', () => {
    for (const desk of [sales, loan]) {
      const { analysis } = analyse('nearby_projects', desk)
      expect(analysis.table.rows[0]!.values[1]).toBe('No Data')
      expect(analysis.bars.rows[0]).toMatchObject({ value: null, display: 'No Data' })
      expect(analysis.takeaway).not.toContain('% of its units')
      expect(analysis.basis).toContain('you can open')
    }
  })

  it('has no days to SPA where no booking has signed', () => {
    const { analysis, bookingIds } = analyse('nearby_projects', loan)
    expect(analysis.table.rows[0]!.values[2]).toBe('No Data')
    expect(bookingIds).toEqual([])
  })
})

describe('second bank', () => {
  it("holds the Forecast page's scenario: what happened, and the bookings not sent yet", () => {
    const scenario = secondBankScenario(insights(manager))
    const { analysis } = analyse('second_bank', manager)
    expect(scenario.resolved).toBeGreaterThan(0)
    expect(bar(analysis, 'Signed')).toMatchObject({ value: scenario.signed, display: String(scenario.signed) })
    expect(bar(analysis, 'Cancelled Or Lapsed')?.value).toBe(scenario.resolved - scenario.signed)
    expect(bar(analysis, 'Still Open')?.value).toBe(scenario.pending)
    expect(analysis.bars.of).toBe(scenario.attempted)
    expect(analysis.table.rows.map((r) => [r.name, r.bookingId])).toEqual(
      scenario.eligible.slice(0, 5).map((b) => [b.unit, b.bookingId])
    )
    expect(analysis.takeaway).toContain(
      `Of ${scenario.resolved} finished bookings that went to a second bank, ${scenario.signed} signed.`
    )
  })

  it('names every booking counted, the ones the table has no room for included', () => {
    const { secondBank } = insights(manager)
    const { bookingIds } = analyse('second_bank', manager)
    expect([...bookingIds].sort()).toEqual([...secondBank.rows, ...secondBank.followUp].map((r) => r.bookingId).sort())
  })

  it('shows the five longest waits of a long list and says how many there are', () => {
    const [first] = insights(manager).secondBank.followUp
    const copies = Array.from({ length: 6 }, (_, i) => `BK-8${i}00`)
    const booking = manager.bookings.find((b) => b.id === first!.bookingId)!
    const alone = narrowed(manager, (id) => id === booking.id)
    const long: Snapshot = {
      ...alone,
      bookings: copies.map((id) => ({ ...booking, id })),
      applications: copies.flatMap((id) =>
        alone.applications.map((a) => ({ ...a, id: `${id}-${a.id}`, bookingId: id }))
      ),
      events: copies.flatMap((id) =>
        alone.events.map((e) => ({
          ...e,
          id: `${id}-${e.id}`,
          bookingId: id,
          applicationId: e.applicationId && `${id}-${e.applicationId}`
        }))
      )
    }
    const { analysis, bookingIds } = analyse('second_bank', long)
    expect(analysis.table.columns[0]).toBe('Not Sent Yet, 5 Of 6')
    expect(analysis.table.rows).toHaveLength(5)
    expect(bookingIds).toHaveLength(6)
  })

  it('has no outcome where none has finished, rather than none signed', () => {
    const { analysis } = analyse('second_bank', { ...loan, signedLeave: false })
    expect(secondBankScenario(insights(loan))).toMatchObject({ resolved: 0, signed: 0 })
    expect(bar(analysis, 'Signed')).toMatchObject({ value: null, display: 'No Data' })
    expect(bar(analysis, 'Cancelled Or Lapsed')).toMatchObject({ value: null, display: 'No Data' })
    expect(analysis.takeaway).toContain('There is no finished second-bank booking to go by yet.')
  })

  it('has no outcome for a desk that loses a booking as it signs, even while one that ended is in view', () => {
    const { analysis } = analyse('second_bank', { ...manager, signedLeave: true })
    expect(insights(manager).secondBank.resolvedCount).toBeGreaterThan(0)
    expect(bar(analysis, 'Signed')).toMatchObject({ value: null, display: 'No Data' })
    expect(bar(analysis, 'Cancelled Or Lapsed')).toMatchObject({ value: null, display: 'No Data' })
    expect(analysis.takeaway).not.toMatch(/\d+ signed/)
  })

  it('has no table and no bars with nothing behind them', () => {
    const { analysis, bookingIds } = analyse(
      'second_bank',
      narrowed(manager, () => false)
    )
    expect(analysis.table.rows).toEqual([])
    expect(analysis.bars.rows).toEqual([])
    expect(bookingIds).toEqual([])
    expect(analysis.takeaway).toContain('No rejected booking is waiting to go to one now.')
  })
})

describe("the Forecast cards' questions, with no AI", () => {
  const context = buildAskContext(manager)

  it('each reaches its own answer', () => {
    const ids = Object.values(FORECAST_CARD_QUESTIONS).map((q) => matchQuestion(q)?.id)
    expect(ids).toEqual([
      'CARD-RATE',
      'CARD-EXPECTED',
      'CARD-SECOND-BANK',
      'CARD-NEARBY',
      'CARD-UNIT-TYPES',
      'CARD-BUMIPUTERA',
      'CARD-BANKS'
    ])
  })

  it('answers the two analyses with their takeaway and basis', () => {
    for (const name of ['nearby_projects', 'second_bank'] as const) {
      const { analysis } = analyse(name, manager)
      expect(askBrain(FORECAST_CARD_QUESTIONS[name], context)?.text).toBe(`${analysis.takeaway} ${analysis.basis}`)
    }
  })

  it('says in words too that a desk counts only what it can open, and no share sold', () => {
    const reply = askBrain(FORECAST_CARD_QUESTIONS.nearby_projects, buildAskContext(sales))
    expect(reply?.text).toContain('you can open')
    expect(reply?.text).not.toContain('% of its units')
    expect(askBrain(FORECAST_CARD_QUESTIONS.rate, buildAskContext(sales))?.text).toContain('bookings you can open made')
  })

  it.each(['loan-tan-mei-ling', 'legal-admin'])('gives %s no rate, because its bookings leave as they sign', (id) => {
    const desk = as(id)
    expect(desk.bookings.length).toBeGreaterThan(0)
    const text = askBrain(FORECAST_CARD_QUESTIONS.rate, buildAskContext(desk))?.text
    expect(text).toBeTruthy()
    expect(text).not.toMatch(/\d+ of \d+|\d%/)
  })

  it.each(['loan-tan-mei-ling', 'legal-admin'])('gives %s no count of second-bank bookings that signed', (id) => {
    const lost = (profile: string) => askBrain(FORECAST_DOCUMENT_QUESTIONS.lost, buildAskContext(as(profile)))?.text
    expect(lost('manager')).toMatch(/\d+ signed/)
    expect(lost(id)).toMatch(/still open/)
    expect(lost(id)).not.toMatch(/\d+ signed|\d+ of \d+ completed/)
  })

  it('answers the rate and the expected cards with their own figures', () => {
    const rate = askBrain(FORECAST_CARD_QUESTIONS.rate, context)?.text
    expect(rate).toMatch(/^\d+ of \d+ bookings made from .+ to .+ signed by day 30, which is \d+%\./)
    const { forecast } = insights(manager)
    expect(askBrain(FORECAST_CARD_QUESTIONS.expected, context)?.text).toContain(
      `${Math.round(forecast.expectedSignings)} SPAs are expected by day 30, likely ${forecast.rangeLow} to ${forecast.rangeHigh}`
    )
  })
})
