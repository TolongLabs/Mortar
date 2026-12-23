import { NEARBY_PROJECTS } from './fixtures/nearbyProjects'

export { NEARBY_PROJECTS }
import { DEFAULT_PROJECT_SETTINGS, type ProjectSettings, type UnitModel } from './projectSettings'
import type { Booking, CaseEvent } from './types'

/** One project's figures for the Forecast: ours from the bookings, the rest from the labelled sample data. */
export interface ProjectFigures {
  name: string
  /** `null` for our own project. */
  distanceKm: number | null
  ours: boolean
  perSqftRm: number | null
  /** Share of units sold, `null` when the project's units, or some of its bookings, are unknown. */
  soldPct: number | null
  /** Median days from booking to a signed SPA, `null` while none has signed. */
  daysToSpa: number | null
  unitsSold: number
  bumiputeraSold: number
}

const DAY_MS = 86_400_000
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return Math.round(sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2)
}

/** Bookings that count as sold: the SPA is signed (booked is not sold) and none has been cancelled or has lapsed. */
export function soldBookings(bookings: Booking[], events: CaseEvent[]): Booking[] {
  // Only confirmed events count: a provisional, disputed or superseded one has not settled anything.
  const signed = new Set(
    events.filter((e) => e.status === 'confirmed' && e.kind === 'spa_signed').map((e) => e.bookingId)
  )
  const exited = new Set(
    events
      .filter((e) => e.status === 'confirmed' && (e.kind === 'cancelled' || e.kind === 'lapsed'))
      .map((e) => e.bookingId)
  )
  return bookings.filter((b) => signed.has(b.id) && !exited.has(b.id))
}

/** The unit model a price is nearest to. */
export const modelAt = (models: UnitModel[], priceRm: number): UnitModel =>
  models.reduce((best, m) => (Math.abs(m.priceRm - priceRm) < Math.abs(best.priceRm - priceRm) ? m : best))

/** Our signed bookings by unit model. A month's pace is counted from the first of those bookings to `asOf`. */
export function ourUnitTypes(
  data: { bookings: Booking[]; events: CaseEvent[]; projectSettings?: ProjectSettings },
  asOf: string
): { model: UnitModel; sold: number; soldAMonth: number }[] {
  const { models } = data.projectSettings ?? DEFAULT_PROJECT_SETTINGS
  const sold = soldBookings(data.bookings, data.events)
  const first = Math.min(...sold.map((b) => Date.parse(b.bookingDate)))
  const months = Math.max(1, (Date.parse(asOf) - first) / (30 * DAY_MS))
  return models.map((model) => {
    const units = sold.filter((b) => modelAt(models, b.priceRm).id === model.id).length
    return { model, sold: units, soldAMonth: Math.round((units / months) * 10) / 10 }
  })
}

/** Our project first, then the nearby ones nearest first. Our share sold is unknown where bookings are left out. */
export function projectFigures(data: {
  bookings: Booking[]
  events: CaseEvent[]
  projectSettings?: ProjectSettings
  partial?: boolean
}): ProjectFigures[] {
  const settings = data.projectSettings ?? DEFAULT_PROJECT_SETTINGS
  const sold = soldBookings(data.bookings, data.events)
  const sized = settings.models.filter((m) => m.builtUpSqft)
  const sqft = sum(sized.map((m) => m.builtUpSqft!))
  const totalUnits =
    (settings.blocks?.length ?? 1) * (settings.maxFloor - settings.minFloor + 1) * settings.unitsPerFloor
  const soldIds = new Set(sold.map((b) => b.id))
  const days = data.events
    .filter((e) => e.status === 'confirmed' && e.kind === 'spa_signed' && soldIds.has(e.bookingId))
    .flatMap((e) => {
      const booked = sold.find((b) => b.id === e.bookingId)!
      return [Math.round((Date.parse(e.occurredAt.slice(0, 10)) - Date.parse(booked.bookingDate)) / DAY_MS)]
    })
  const ours: ProjectFigures = {
    name: `${settings.projectName} (ours)`,
    distanceKm: null,
    ours: true,
    perSqftRm: sqft > 0 ? Math.round(sum(sized.map((m) => m.priceRm)) / sqft) : null,
    soldPct: totalUnits > 0 && !data.partial ? Math.min(100, Math.round((sold.length / totalUnits) * 100)) : null,
    daysToSpa: median(days),
    unitsSold: sold.length,
    bumiputeraSold: sold.filter((b) => b.bumiputera).length
  }
  const nearby = NEARBY_PROJECTS.map((p) => ({
    name: p.name,
    distanceKm: p.distanceKm,
    ours: false,
    perSqftRm: Math.round(p.priceRm / p.builtUpSqft),
    soldPct: p.soldPct,
    daysToSpa: p.daysToSpa,
    unitsSold: p.sold,
    bumiputeraSold: p.bumiputeraSold
  }))
  return [ours, ...[...nearby].sort((a, b) => a.distanceKm - b.distanceKm)]
}

/** The "what this means" line, built from the figures alone. */
export function nearbyTakeaway(rows: ProjectFigures[]): string {
  const ours = rows.find((r) => r.ours)
  const others = rows.filter((r) => !r.ours)
  const avg = (pick: (r: ProjectFigures) => number | null) => {
    const v = others.flatMap((r) => pick(r) ?? [])
    return v.length ? sum(v) / v.length : null
  }
  const price = avg((r) => r.perSqftRm)
  const spa = avg((r) => r.daysToSpa)
  if (!ours || price === null || ours.perSqftRm === null) return 'There is no nearby comparison to show yet.'
  const gap = ours.perSqftRm - Math.round(price)
  const priceText =
    gap === 0
      ? 'asks the same a sq ft as the nearby average'
      : `asks RM ${Math.abs(gap)} a sq ft ${gap > 0 ? 'more' : 'less'} than the nearby average`
  const name = ours.name.replace(' (ours)', '')
  // Our own sold share first, then the nearby average.
  const sold = avg((r) => r.soldPct)
  const soldText =
    ours.soldPct !== null && sold !== null
      ? `Our project has sold ${ours.soldPct}% of its units; the nearby average is ${Math.round(sold)}%. `
      : ''
  if (spa === null || ours.daysToSpa === null) return `${soldText}${name} ${priceText}.`
  const slower = ours.daysToSpa - Math.round(spa)
  const speed =
    slower === 0
      ? 'and signs as fast'
      : `and takes ${Math.abs(slower)} days ${slower > 0 ? 'longer' : 'less'} to reach an SPA`
  return `${soldText}${name} ${priceText} ${speed}.${gap > 0 && slower > 0 ? ' Ask the Manager to review price or offer.' : ''}`
}
