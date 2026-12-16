import { isOpen, rm } from './brain/helpers'
import { NEARBY_PROJECTS, OWN_PROJECT } from './fixtures/nearbyProjects'
import type { FollowUpLanguage } from './followUp'
import type { ProjectSettings } from './projectSettings'
import { RECONSIDERING_FINANCES } from './sim/constants'
import type { Booking, CaseSummary } from './types'

/** True while the buyer of an open booking has a concern nobody has answered, unless it is about their finances. */
export function offersComparison(summary: CaseSummary): boolean {
  return isOpen(summary) && summary.buyerConcern && summary.buyerConcernNote !== RECONSIDERING_FINANCES
}

export interface ComparedProject {
  name: string
  /** `null` for the booking's own project. */
  distanceKm: number | null
  priceRm: number
  /** `null` when Settings holds no size for the booking's unit type. */
  builtUpSqft: number | null
  perSqftRm: number | null
  readyOn: string
  furnished: boolean
}

const perSqft = (priceRm: number, sqft: number | null) => (sqft === null ? null : Math.round(priceRm / sqft))

/** The booking does not record a size, so it takes that of the unit type closest in list price; a tie goes to the larger. */
function likelySize(priceRm: number, settings: ProjectSettings | null): number | null {
  const gap = (model: { priceRm: number }) => Math.abs(model.priceRm - priceRm)
  const [closest] = [...(settings?.models ?? [])].sort(
    (a, b) => gap(a) - gap(b) || (b.builtUpSqft ?? 0) - (a.builtUpSqft ?? 0)
  )
  return closest?.builtUpSqft ?? null
}

const months = (readyOn: string) => {
  const [year, month] = readyOn.split('-').map(Number)
  return year! * 12 + month!
}

const PHRASES = {
  en: {
    price: (gap: number, unit: string) =>
      gap === 0 ? `is the same price${unit}` : `is ${rm(Math.abs(gap))} ${gap < 0 ? 'less' : 'more'}${unit}`,
    perSqft: ' per sq ft',
    total: ' in total',
    furniture: (included: boolean) => (included ? 'includes furniture' : 'does not include furniture'),
    ready: (gap: number) => {
      const count = Math.abs(gap)
      if (count === 0) return 'is ready at the same time'
      return `is ready ${count} ${count === 1 ? 'month' : 'months'} ${gap > 0 ? 'later' : 'earlier'}`
    },
    and: 'and'
  },
  ms: {
    price: (gap: number, unit: string) =>
      gap === 0 ? `sama harga${unit}` : `lebih ${gap < 0 ? 'murah' : 'mahal'} ${rm(Math.abs(gap))}${unit}`,
    perSqft: ' setiap kaki persegi',
    total: ' secara keseluruhan',
    furniture: (included: boolean) => (included ? 'termasuk perabot' : 'tidak termasuk perabot'),
    ready: (gap: number) =>
      gap === 0 ? 'siap pada masa yang sama' : `siap ${Math.abs(gap)} bulan lebih ${gap > 0 ? 'lewat' : 'awal'}`,
    and: 'dan'
  }
}

/**
 * One sentence on how `other` differs from the booking's own project, whichever
 * is better. The total price is added when it points the other way from the
 * price per sq ft, so neither figure hides that the other project costs less.
 */
export function compareWith(own: ComparedProject, other: ComparedProject, language: FollowUpLanguage): string {
  const say = PHRASES[language]
  const total = other.priceRm - own.priceRm
  const each = own.perSqftRm === null || other.perSqftRm === null ? null : other.perSqftRm - own.perSqftRm
  const parts = [each === null ? say.price(total, '') : say.price(each, say.perSqft)]
  if (each !== null && total !== 0 && Math.sign(total) !== Math.sign(each)) parts.push(say.price(total, say.total))
  if (own.furnished !== other.furnished) parts.push(say.furniture(other.furnished))
  parts.push(say.ready(months(other.readyOn) - months(own.readyOn)))
  const last = parts.pop()!
  return `${other.name} ${parts.join(', ')}${parts.length > 1 ? ',' : ''} ${say.and} ${last}.`
}

function comparedProjects(booking: Booking, settings: ProjectSettings | null): [ComparedProject, ...ComparedProject[]] {
  const size = likelySize(booking.priceRm, settings)
  return [
    {
      ...OWN_PROJECT,
      name: booking.project,
      distanceKm: null,
      priceRm: booking.priceRm,
      builtUpSqft: size,
      perSqftRm: perSqft(booking.priceRm, size)
    },
    ...NEARBY_PROJECTS.map((project) => ({
      ...project,
      perSqftRm: perSqft(project.priceRm, project.builtUpSqft)
    })).sort((a, b) => a.distanceKm - b.distanceKm)
  ]
}

/** The booking's project beside the nearby ones, nearest first, and one sentence on the nearest. */
export function compareNearby(
  booking: Booking,
  settings: ProjectSettings | null
): { rows: ComparedProject[]; sentence: string } {
  const rows = comparedProjects(booking, settings)
  return { rows, sentence: compareWith(rows[0], rows[1]!, 'en') }
}

/** The message staff copy to the buyer: the same facts as the sentence, and a request for a call. */
export function comparisonDraft(
  booking: Booking,
  settings: ProjectSettings | null,
  language: FollowUpLanguage
): string {
  const [own, nearest] = comparedProjects(booking, settings)
  const name = booking.buyer.name.trim().split(/\s+/)[0]
  const facts = compareWith(own, nearest!, language)
  return language === 'en'
    ? `Hi ${name}, I compared unit ${booking.unit} at ${booking.project} with the nearest project. ${facts} Could we have a call to talk it through? Thanks.`
    : `Hai ${name}, saya telah membandingkan unit ${booking.unit} di ${booking.project} dengan projek yang paling dekat. ${facts} Boleh kita berbincang melalui panggilan telefon? Terima kasih.`
}
