/**
 * The analyses Mortar AI draws inside an answer: our project beside the nearby ones, on price and speed, on
 * Bumiputera units and on unit types, a second bank after a rejection (`secondBankScenario`), and the loans each bank
 * has yet to decide. A figure these records do not hold reads No Data: never a zero, and never a bar.
 */
import { ballInCourt } from './ball'
import { count, days, rm } from './brain/helpers'
import { NEARBY_PROJECTS } from './fixtures/nearbyProjects'
import { nearbyTakeaway, ourUnitTypes, projectFigures, soldBookings } from './forecastNearby'
import { DEFAULT_PROJECT_SETTINGS } from './projectSettings'
import { DEFAULT_ASSUMPTIONS } from './sim/assumptions'
import { summarizeCases } from './sim/cases'
import { forecastInsights } from './sim/insights'
import { secondBankScenario, type SecondBankScenario } from './sim/planning'
import type { Booking, CaseSummary, Snapshot } from './types'

export const ANALYSIS_NAMES = [
  'nearby_projects',
  'second_bank',
  'nearby_bumiputera',
  'nearby_unit_types',
  'loans_by_bank'
] as const
export type AnalysisName = (typeof ANALYSIS_NAMES)[number]

export interface Analysis {
  name: AnalysisName
  takeaway: string
  /** `values` are the columns after the first, which holds the name. */
  table: {
    columns: string[]
    rows: { name: string; note?: string; bookingId?: string; values: string[]; ours?: boolean }[]
  }
  /** `of` is what a full bar stands for. A `null` value has no bar. */
  bars: {
    title: string
    of: number
    rows: { label: string; value: number | null; display: string; ours?: boolean }[]
  }
  basis: string
}

export const NO_DATA = 'No Data'
/** The longest waits a table has room for. */
const SHOWN = 5
/** Reads a name staff typed, a project's or a unit's, before any sentence or label is made with it. */
export type ReadTyped = (typed: string) => string

function nearbyProjects(snapshot: Snapshot, read: ReadTyped): { analysis: Analysis; bookingIds: string[] } {
  const settings = snapshot.projectSettings ?? DEFAULT_PROJECT_SETTINGS
  const rows = projectFigures({
    ...snapshot,
    projectSettings: { ...settings, projectName: read(settings.projectName) }
  })
  const sold = soldBookings(snapshot.bookings, snapshot.events)
  const share = (soldPct: number | null) => (soldPct === null ? NO_DATA : `${soldPct}%`)
  return {
    analysis: {
      name: 'nearby_projects',
      takeaway: nearbyTakeaway(rows),
      table: {
        columns: ['Project', 'Price A Sq Ft', 'Sold', 'Time To SPA'],
        rows: rows.map(({ name, ours, distanceKm, perSqftRm, soldPct, daysToSpa }) => ({
          name,
          ...(ours ? { ours } : { note: `${distanceKm} km away` }),
          values: [
            perSqftRm === null ? NO_DATA : rm(perSqftRm),
            share(soldPct),
            daysToSpa === null ? NO_DATA : days(daysToSpa)
          ]
        }))
      },
      bars: {
        title: 'Share Of Units Sold',
        of: 100,
        rows: rows.map(({ name, ours, soldPct }) => ({
          label: name,
          value: soldPct,
          display: share(soldPct),
          ...(ours && { ours })
        }))
      },
      basis: `From ${count(sold.length, 'signed booking')}${snapshot.partial ? ' you can open' : ''} and ${count(rows.length - 1, 'nearby project')}.`
    },
    bookingIds: sold.map((b) => b.id)
  }
}

function secondBank(snapshot: Snapshot, read: ReadTyped): { analysis: Analysis; bookingIds: string[] } {
  const insights = forecastInsights(snapshot, snapshot.meta.referenceDate, { model: snapshot.forecastModel })
  const scenario = secondBankScenario(insights)
  const { attempted, signed, resolved, pending, eligible } = scenario
  // None finished does not mean that none signed, and a desk that loses a booking as it signs cannot tell.
  const finished = (label: string, value: number) =>
    resolved === 0 || snapshot.signedLeave
      ? { label, value: null, display: NO_DATA }
      : { label, value, display: String(value) }
  return {
    analysis: {
      name: 'second_bank',
      takeaway: secondBankTakeaway(scenario, snapshot.signedLeave),
      table: {
        columns: [
          eligible.length > SHOWN ? `Not Sent Yet, ${SHOWN} Of ${eligible.length}` : 'Not Sent Yet',
          'Waiting',
          'Value'
        ],
        rows: eligible.slice(0, SHOWN).map(({ unit, bookingId, daysInStage, priceRm }) => ({
          name: read(unit),
          bookingId,
          values: [daysInStage === null ? NO_DATA : days(daysInStage), rm(priceRm)]
        }))
      },
      bars: {
        title: 'After A Second Bank',
        of: attempted,
        rows:
          attempted === 0
            ? []
            : [
                finished('Signed', signed),
                finished('Cancelled Or Lapsed', resolved - signed),
                { label: 'Still Open', value: pending, display: String(pending) }
              ]
      },
      basis: snapshot.partial
        ? `From the bookings you can open: ${attempted} sent to a second bank and ${eligible.length} not sent.`
        : `From ${count(attempted, 'booking')} sent to a second bank and ${eligible.length} not sent.`
    },
    bookingIds: [...insights.secondBank.rows, ...eligible].map((row) => row.bookingId)
  }
}

/** What happened to the bookings already sent, then how many could be: counts only, never a promised rate. */
function secondBankTakeaway({ signed, resolved, eligible }: SecondBankScenario, signedLeave?: boolean): string {
  const past = signedLeave
    ? 'A booking leaves your list when it signs, so how the others did cannot be counted here.'
    : resolved === 0
      ? 'There is no finished second-bank booking to go by yet.'
      : `Of ${count(resolved, 'finished booking')} that went to a second bank, ${signed} signed.`
  const waiting = eligible.length
  const now =
    waiting === 0
      ? 'No rejected booking is waiting to go to one now.'
      : `${count(waiting, 'rejected booking')} ${waiting === 1 ? 'has' : 'have'} not been sent to one.`
  return `${past} ${now}`
}

/** The nearby projects the two comparisons below count: within 5 km, nearest first. */
const within5Km = () => NEARBY_PROJECTS.filter((p) => p.distanceKm <= 5).sort((a, b) => a.distanceKm - b.distanceKm)

/** What both comparisons read about our own project. */
function ourSales(snapshot: Snapshot, read: ReadTyped) {
  const settings = snapshot.projectSettings ?? DEFAULT_PROJECT_SETTINGS
  const sold = soldBookings(snapshot.bookings, snapshot.events)
  return {
    name: read(settings.projectName),
    sold,
    reach: snapshot.partial ? ' you can open' : '',
    basis: `From ${count(sold.length, 'signed booking')}${snapshot.partial ? ' you can open' : ''} and ${count(within5Km().length, 'nearby project')}.`
  }
}

/** A comparison as the table and bars draw it: ours first at 0 km, one bar a project, scaled to the longest. */
function beside(
  title: string,
  columns: string[],
  rows: { name: string; km: number; ours?: boolean; values: string[]; value: number | null }[]
): Pick<Analysis, 'table' | 'bars'> {
  const shown = (value: number | null) => (value === null ? NO_DATA : String(value))
  return {
    table: {
      columns: ['Project', 'Distance', ...columns],
      rows: rows.map(({ name, km, ours, values, value }) => ({
        name,
        ...(ours && { ours }),
        values: [`${km} km`, ...values, shown(value)]
      }))
    },
    bars: {
      title,
      of: Math.max(0, ...rows.map((row) => row.value ?? 0)),
      rows: rows.map(({ name, ours, value }) => ({
        label: name,
        value,
        display: shown(value),
        ...(ours && { ours })
      }))
    }
  }
}

function nearbyBumiputera(snapshot: Snapshot, read: ReadTyped): { analysis: Analysis; bookingIds: string[] } {
  const { name, sold, reach, basis } = ourSales(snapshot, read)
  // Only demo bookings carry the mark. With none marked, or a desk that loses a booking as it signs, there is no count.
  const unmarked = sold.filter((b) => b.bumiputera === undefined || b.bumiputera === null).length
  const ours =
    snapshot.signedLeave || (sold.length > 0 && unmarked === sold.length)
      ? null
      : sold.filter((b) => b.bumiputera).length
  const nearby = within5Km()
  const average = Math.round(nearby.reduce((n, p) => n + p.bumiputeraSold, 0) / nearby.length)
  const highest = nearby.reduce((best, p) => (p.bumiputeraSold > best.bumiputeraSold ? p : best))
  const said =
    ours === null
      ? `${NO_DATA} on Bumiputera units sold`
      : `${count(ours, 'Bumiputera unit')} sold${reach && ' in the bookings you can open'}`
  return {
    analysis: {
      name: 'nearby_bumiputera',
      takeaway: `${name}: ${said}. Nearby projects average ${average}; ${highest.name} is highest at ${highest.bumiputeraSold}.`,
      ...beside(
        'Bumiputera Units Sold',
        ['Bumiputera Units Sold'],
        [
          { name, km: 0, ours: true, values: [], value: ours },
          ...nearby.map((p) => ({ name: p.name, km: p.distanceKm, values: [], value: p.bumiputeraSold }))
        ]
      ),
      basis: ours !== null && unmarked > 0 ? `${basis} ${unmarked} of ours have no Bumiputera mark.` : basis
    },
    bookingIds: sold.map((b) => b.id)
  }
}

const fastest = <T extends { soldAMonth: number }>(types: readonly T[]) =>
  types.reduce((best, t) => (t.soldAMonth > best.soldAMonth ? t : best))

function nearbyUnitTypes(snapshot: Snapshot, read: ReadTyped): { analysis: Analysis; bookingIds: string[] } {
  const { name, sold, reach, basis } = ourSales(snapshot, read)
  const mine = fastest(ourUnitTypes(snapshot, snapshot.meta.referenceDate))
  const known = !snapshot.signedLeave && mine.sold > 0
  const bedrooms = mine.model.bedrooms === undefined ? '' : `, ${mine.model.bedrooms} Bed`
  const type = known ? `${read(mine.model.name)}${bedrooms}` : NO_DATA
  const nearby = within5Km().map((p) => ({ name: p.name, km: p.distanceKm, best: fastest(p.unitTypes) }))
  const lead = nearby.reduce((top, p) => (p.best.soldAMonth > top.best.soldAMonth ? p : top))
  const inReach = reach && ', in the bookings you can open,'
  const ours = known
    ? `at ${name}${inReach} it is ${type}, at ${mine.soldAMonth} a month.`
    : `${NO_DATA} on which type sells fastest at ${name}.`
  return {
    analysis: {
      name: 'nearby_unit_types',
      takeaway: `${lead.best.name} sells fastest nearby, at ${lead.best.soldAMonth} a month at ${lead.name}; ${ours}`,
      ...beside(
        'Fastest Type, Sold A Month',
        ['Fastest Type', 'Sold A Month'],
        [
          { name, km: 0, ours: true, values: [type], value: known ? mine.soldAMonth : null },
          ...nearby.map(({ name, km, best }) => ({ name, km, values: [best.name], value: best.soldAMonth }))
        ]
      ),
      basis: `${basis}${known ? ' A unit counts as the type nearest its price, and ours a month runs from the first of those bookings.' : ''}`
    },
    bookingIds: sold.map((b) => b.id)
  }
}

/** The loans each bank has yet to decide, on the bookings a bank holds. The bank that has kept one longest comes first. */
export function bankQueues(cases: readonly CaseSummary[], bookings: ReadonlyMap<string, Booking>) {
  const banks = new Map<string, { booking: Booking; workDays: number | null }[]>()
  for (const summary of cases) {
    const booking = bookings.get(summary.bookingId)
    if (!booking || ballInCourt(summary).holder !== 'bank') continue
    for (const { bank, status, pendingWorkDays = null } of summary.applications) {
      if (status !== 'submitted') continue
      banks.set(bank, [...(banks.get(bank) ?? []), { booking, workDays: pendingWorkDays }])
    }
  }
  return [...banks]
    .map(([bank, loans]) => ({ bank, loans, longest: Math.max(...loans.map(({ workDays }) => workDays ?? 0)) }))
    .sort((a, b) => b.longest - a.longest || b.loans.length - a.loans.length || a.bank.localeCompare(b.bank))
}

function loansByBank(snapshot: Snapshot, read: ReadTyped): { analysis: Analysis; bookingIds: string[] } {
  const cases = summarizeCases(snapshot, snapshot.meta.referenceDate, DEFAULT_ASSUMPTIONS)
  const queues = bankQueues(cases, new Map(snapshot.bookings.map((b) => [b.id, b])))
  const rows = queues
    .map(({ bank, loans, longest }) => ({
      bank: read(bank),
      loans: loans.length,
      longest: loans.some(({ workDays }) => workDays !== null) ? longest : null
    }))
    .sort((a, b) => b.loans - a.loans)
  const loans = rows.reduce((n, row) => n + row.loans, 0)
  const bookingIds = [...new Set(queues.flatMap((q) => q.loans.map(({ booking }) => booking.id)))]
  const most = rows[0]
  const level = rows.filter((row) => row.loans === most?.loans).length
  return {
    analysis: {
      name: 'loans_by_bank',
      takeaway: !most
        ? 'No loan is waiting on a bank now.'
        : level > 1
          ? `${count(loans, 'loan')} ${loans === 1 ? 'waits' : 'wait'} on ${count(rows.length, 'bank')}; ${level} banks have the most, ${most.loans} each.`
          : `${count(loans, 'loan')} ${loans === 1 ? 'waits' : 'wait'} on ${count(rows.length, 'bank')}; ${most.bank} has the most, ${most.loans}.`,
      table: {
        columns: ['Bank', 'Loans', 'Longest Wait'],
        rows: rows.map(({ bank, loans, longest }) => ({
          name: bank,
          values: [String(loans), longest === null ? NO_DATA : count(longest, 'working day')]
        }))
      },
      bars: {
        title: 'Loans Waiting On Each Bank',
        of: most?.loans ?? 0,
        rows: rows.map(({ bank, loans }) => ({ label: bank, value: loans, display: String(loans) }))
      },
      basis: `From ${count(bookingIds.length, 'booking')}${snapshot.partial ? ' you can open' : ''} waiting on a bank. A booking sent to two banks counts at both.`
    },
    bookingIds
  }
}

const ANALYSES: Record<
  AnalysisName,
  (snapshot: Snapshot, read: ReadTyped) => { analysis: Analysis; bookingIds: string[] }
> = {
  nearby_projects: nearbyProjects,
  second_bank: secondBank,
  nearby_bumiputera: nearbyBumiputera,
  nearby_unit_types: nearbyUnitTypes,
  loans_by_bank: loansByBank
}

/** One analysis, and every booking behind a figure in it. */
export const analyse = (
  name: AnalysisName,
  snapshot: Snapshot,
  read: ReadTyped = (typed) => typed
): { analysis: Analysis; bookingIds: string[] } => ANALYSES[name](snapshot, read)
