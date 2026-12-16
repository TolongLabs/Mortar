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

/**
 * The booking does not record a size, so it takes that of the unit type closest
 * in list price; a tie goes to the larger. `null` when one of those has no size.
 */
function likelySize(priceRm: number, settings: ProjectSettings | null): number | null {
  if (!settings) return null
  const gaps = settings.models.map((model) => Math.abs(model.priceRm - priceRm))
  const closest = settings.models.filter((_, index) => gaps[index] === Math.min(...gaps))
  const sizes = closest.flatMap((model) => model.builtUpSqft ?? [])
  return sizes.length === closest.length ? Math.max(...sizes) : null
}

const months = (readyOn: string) => {
  const [year, month] = readyOn.split('-').map(Number)
  return year! * 12 + month!
}

const PHRASES = {
  en: {
    perSqft: (gap: number) =>
      gap === 0
        ? 'is about the same price per sq ft'
        : `is about ${rm(Math.abs(gap))} ${gap < 0 ? 'less' : 'more'} per sq ft`,
    total: (gap: number) =>
      gap === 0 ? 'is the same total price' : `is ${rm(Math.abs(gap))} ${gap < 0 ? 'less' : 'more'} in total`,
    furniture: (included: boolean) => (included ? 'includes furniture' : 'does not include furniture'),
    ready: (gap: number) => {
      const count = Math.abs(gap)
      if (count === 0) return 'is ready at the same time'
      return `is ready ${count} ${count === 1 ? 'month' : 'months'} ${gap > 0 ? 'later' : 'earlier'}`
    },
    and: 'and'
  },
  ms: {
    perSqft: (gap: number) =>
      gap === 0
        ? 'mempunyai harga setiap kaki persegi yang hampir sama'
        : `lebih ${gap < 0 ? 'murah' : 'mahal'} kira-kira ${rm(Math.abs(gap))} setiap kaki persegi`,
    total: (gap: number) =>
      gap === 0
        ? 'mempunyai jumlah harga yang sama'
        : `lebih ${gap < 0 ? 'murah' : 'mahal'} ${rm(Math.abs(gap))} secara keseluruhan`,
    furniture: (included: boolean) => (included ? 'termasuk perabot' : 'tidak termasuk perabot'),
    ready: (gap: number) =>
      gap === 0 ? 'siap pada masa yang sama' : `siap ${Math.abs(gap)} bulan lebih ${gap > 0 ? 'lewat' : 'awal'}`,
    and: 'dan'
  }
}

/**
 * One sentence on how `other` differs from the booking's own project, whichever
 * is better. The price per sq ft says "about", because the booking's size is a
 * likely one. The total is added when it does not point the same way, so
 * neither figure hides that the other project costs less.
 */
export function compareWith(own: ComparedProject, other: ComparedProject, language: FollowUpLanguage): string {
  const say = PHRASES[language]
  const total = other.priceRm - own.priceRm
  const each = own.perSqftRm === null || other.perSqftRm === null ? null : other.perSqftRm - own.perSqftRm
  const parts = each === null ? [] : [say.perSqft(each)]
  if (each === null || Math.sign(total) !== Math.sign(each)) parts.push(say.total(total))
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
