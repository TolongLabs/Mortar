import { describe, expect, it } from 'vitest'
import { DEFAULT_PROJECT_SETTINGS } from './projectSettings'
import { STORIES } from './fixtures/stories'
import { REFERENCE_DATE, summarizeCases } from './sim'
import { compareNearby, compareWith, comparisonDraft, offersComparison, type ComparedProject } from './nearby'
import type { Booking, CaseEvent } from './types'

const story = STORIES.find((entry) => entry.booking.id === 'BK-9004')!
const at = (priceRm: number): Booking => ({ ...story.booking, priceRm })

const own: ComparedProject = {
  name: 'Own Project',
  distanceKm: null,
  priceRm: 500_000,
  builtUpSqft: 1000,
  perSqftRm: 500,
  readyOn: '2028-01',
  furnished: false
}
const other = (over: Partial<ComparedProject>): ComparedProject => ({ ...own, name: 'Other', distanceKm: 1, ...over })

describe('compareNearby', () => {
  it('lists the booking first, then the nearby projects from nearest to farthest', () => {
    const { rows } = compareNearby(story.booking, DEFAULT_PROJECT_SETTINGS)
    expect(rows.map((row) => [row.name, row.distanceKm, row.priceRm, row.builtUpSqft, row.perSqftRm])).toEqual([
      ['Aster Heights', null, 520_000, 950, 547],
      ['Cedar Row', 0.4, 465_000, 880, 528],
      ['Harbour Walk', 1.8, 598_000, 1000, 598],
      ['Tanah Hijau', 3.1, 540_000, 900, 600]
    ])
  })

  it('says so when the nearest project is better', () => {
    expect(compareNearby(story.booking, DEFAULT_PROJECT_SETTINGS).sentence).toBe(
      'Cedar Row is about RM 19 less per sq ft, includes furniture, and is ready 24 months later.'
    )
  })

  it('says so when the booking is better', () => {
    expect(compareNearby(at(440_000), withSize(1200)).sentence).toBe(
      'Cedar Row is about RM 161 more per sq ft, includes furniture, and is ready 24 months later.'
    )
  })

  it('takes the size of the unit type closest in list price', () => {
    const size = (priceRm: number) => compareNearby(at(priceRm), DEFAULT_PROJECT_SETTINGS).rows[0]!.builtUpSqft
    expect([size(480_000), size(519_000), size(520_000), size(700_000)]).toEqual([750, 750, 950, 1200])
  })

  it('leaves the size out when a tied unit type has none', () => {
    const models = DEFAULT_PROJECT_SETTINGS.models.map((model) =>
      model.id === 'model-b' ? { ...model, builtUpSqft: undefined } : model
    )
    const { rows } = compareNearby(story.booking, { ...DEFAULT_PROJECT_SETTINGS, models })
    expect(rows[0]).toMatchObject({ builtUpSqft: null, perSqftRm: null })
  })

  it('never calls a rounded tie an exact one, and still gives the total', () => {
    expect(compareNearby(at(396_374), DEFAULT_PROJECT_SETTINGS).sentence).toBe(
      'Cedar Row is about the same price per sq ft, is RM 68,626 more in total, includes furniture, and is ready 24 months later.'
    )
  })

  it('compares the price alone when Settings has no size for that unit type', () => {
    for (const settings of [withSize(undefined), null]) {
      const { rows, sentence } = compareNearby(story.booking, settings)
      expect(rows[0]).toMatchObject({ builtUpSqft: null, perSqftRm: null })
      expect(sentence).toBe('Cedar Row is RM 55,000 less in total, includes furniture, and is ready 24 months later.')
    }
  })
})

function withSize(builtUpSqft: number | undefined) {
  return {
    ...DEFAULT_PROJECT_SETTINGS,
    models: DEFAULT_PROJECT_SETTINGS.models.map(({ builtUpSqft: _, ...model }) => ({
      ...model,
      ...(builtUpSqft ? { builtUpSqft } : {})
    }))
  }
}

describe('compareWith', () => {
  it.each([
    [
      'worse on everything',
      { perSqftRm: 530, priceRm: 530_000, readyOn: '2028-02' },
      'Other is about RM 30 more per sq ft and is ready 1 month later.'
    ],
    [
      'ready sooner',
      { perSqftRm: 470, priceRm: 470_000, readyOn: '2027-07' },
      'Other is about RM 30 less per sq ft and is ready 6 months earlier.'
    ],
    [
      'cheaper in total only',
      { perSqftRm: 520, priceRm: 416_000 },
      'Other is about RM 20 more per sq ft, is RM 84,000 less in total, and is ready at the same time.'
    ],
    [
      'cheaper per sq ft only',
      { perSqftRm: 480, priceRm: 576_000 },
      'Other is about RM 20 less per sq ft, is RM 76,000 more in total, and is ready at the same time.'
    ],
    ['the same price', {}, 'Other is about the same price per sq ft and is ready at the same time.']
  ] as const)('states a project that is %s', (_, over, sentence) => {
    expect(compareWith(own, other(over), 'en')).toBe(sentence)
  })

  it('gives an equal total when only the price per sq ft differs', () => {
    expect(compareWith(own, other({ perSqftRm: 470 }), 'en')).toBe(
      'Other is about RM 30 less per sq ft, is the same total price, and is ready at the same time.'
    )
  })

  it('states the result each way in Malay', () => {
    expect(compareWith(own, other({ perSqftRm: 530, priceRm: 480_000, readyOn: '2027-07' }), 'ms')).toBe(
      'Other lebih mahal kira-kira RM 30 setiap kaki persegi, lebih murah RM 20,000 secara keseluruhan, dan siap 6 bulan lebih awal.'
    )
    expect(compareWith({ ...own, furnished: true }, other({ perSqftRm: 470, priceRm: 520_000 }), 'ms')).toBe(
      'Other lebih murah kira-kira RM 30 setiap kaki persegi, lebih mahal RM 20,000 secara keseluruhan, tidak termasuk perabot, dan siap pada masa yang sama.'
    )
  })

  it('says when the other project has no furniture and the booking does', () => {
    expect(compareWith({ ...own, furnished: true }, other({}), 'en')).toBe(
      'Other is about the same price per sq ft, does not include furniture, and is ready at the same time.'
    )
  })
})

describe('comparisonDraft', () => {
  it('gives the buyer the same facts and asks for a call, in both languages', () => {
    const { sentence } = compareNearby(story.booking, DEFAULT_PROJECT_SETTINGS)
    const english = comparisonDraft(story.booking, DEFAULT_PROJECT_SETTINGS, 'en')
    expect(english).toContain('Hi Lim,')
    expect(english).toContain('B-15-08')
    expect(english).toContain(sentence)
    expect(english).toMatch(/call/)

    const malay = comparisonDraft(story.booking, DEFAULT_PROJECT_SETTINGS, 'ms')
    expect(malay).toContain('Hai Lim,')
    expect(malay).toContain(
      'Cedar Row lebih murah kira-kira RM 19 setiap kaki persegi, termasuk perabot, dan siap 24 bulan lebih lewat.'
    )
    expect(malay).toMatch(/panggilan/)
  })
})

describe('offersComparison', () => {
  const concern = (note: string | null): CaseEvent => ({
    id: 'EV-T-1',
    bookingId: story.booking.id,
    applicationId: null,
    track: 'sales',
    kind: 'buyer_hesitant',
    occurredAt: '2026-09-17T11:20:00+08:00',
    recordedAt: '2026-09-17T11:20:00+08:00',
    reportedBy: 'Jev',
    verifiedBy: 'Nurul Aina',
    status: 'confirmed',
    source: 'jev',
    messageId: null,
    document: null,
    note
  })
  const offered = (...added: CaseEvent[]) =>
    offersComparison(
      summarizeCases(
        {
          bookings: [story.booking],
          applications: story.applications,
          events: [...story.events, ...added],
          tasks: []
        },
        REFERENCE_DATE
      )[0]!
    )

  it('offers it for an unanswered concern, whatever reason was recorded, except finances', () => {
    expect(offered(concern('98% Probability'))).toBe(true)
    expect(offered(concern(null))).toBe(true)
    expect(offered(concern('Comparing Another Project'))).toBe(true)
    expect(offered(concern('Reconsidering Finances'))).toBe(false)
  })

  it('does not offer it before a person confirms the concern, or once it is answered', () => {
    expect(offered()).toBe(false)
    expect(offered({ ...concern(null), status: 'provisional' })).toBe(false)
    expect(
      offered(concern(null), {
        ...concern(null),
        id: 'EV-T-2',
        kind: 'buyer_contacted',
        occurredAt: '2026-09-18T09:00:00+08:00',
        recordedAt: '2026-09-18T09:00:00+08:00'
      })
    ).toBe(false)
  })

  it('still offers it on a case passed to another desk', () => {
    expect(
      offered(concern(null), {
        ...concern(null),
        id: 'EV-T-4',
        kind: 'passed_to',
        note: 'loan_admin',
        occurredAt: '2026-09-18T09:00:00+08:00',
        recordedAt: '2026-09-18T09:00:00+08:00'
      })
    ).toBe(true)
  })

  it('reads the latest concern when there are two', () => {
    const earlier = { ...concern('Reconsidering Finances'), id: 'EV-T-0', occurredAt: '2026-09-16T09:00:00+08:00' }
    expect(offered(earlier, concern(null))).toBe(true)
  })

  it.each(['cancelled', 'lapsed', 'spa_signed'] as const)('does not offer it on a %s booking', (kind) => {
    expect(
      offered(concern(null), {
        ...concern(null),
        id: 'EV-T-3',
        kind,
        occurredAt: '2026-09-18T09:00:00+08:00',
        recordedAt: '2026-09-18T09:00:00+08:00'
      })
    ).toBe(false)
  })
})
