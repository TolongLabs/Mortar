/** #655: the "What this means" line states our sold share first, then the nearby average. Made-up figures only. */
import { describe, expect, it } from 'vitest'
import { nearbyTakeaway, type ProjectFigures } from './forecastNearby'

const row = (over: Partial<ProjectFigures>): ProjectFigures => ({
  name: 'Project',
  distanceKm: 1,
  ours: false,
  perSqftRm: 400,
  soldPct: 50,
  daysToSpa: 60,
  unitsSold: 10,
  bumiputeraSold: 3,
  ...over
})
const ours = (over: Partial<ProjectFigures> = {}) =>
  row({
    name: 'Aster Heights (ours)',
    ours: true,
    distanceKm: null,
    perSqftRm: 432,
    soldPct: 13,
    daysToSpa: 45,
    ...over
  })

describe('nearbyTakeaway', () => {
  it('leads with our sold share and the nearby average (the mean, rounded), then price and speed', () => {
    const text = nearbyTakeaway([
      ours(),
      row({ name: 'A', perSqftRm: 400, soldPct: 60, daysToSpa: 60 }),
      row({ name: 'B', perSqftRm: 400, soldPct: 70, daysToSpa: 60 })
    ])
    expect(text).toBe(
      'Our project has sold 13% of its units; the nearby average is 65%. Aster Heights asks RM 32 a sq ft more than the nearby average and takes 15 days less to reach an SPA.'
    )
  })

  it('rounds the nearby average sold share', () => {
    const text = nearbyTakeaway([ours(), row({ name: 'A', soldPct: 60 }), row({ name: 'B', soldPct: 61 })])
    expect(text.startsWith('Our project has sold 13% of its units; the nearby average is 61%. ')).toBe(true)
  })

  it('keeps the same sold sentence when days to SPA is unknown', () => {
    const text = nearbyTakeaway([
      ours({ daysToSpa: null }),
      row({ name: 'A', soldPct: 60 }),
      row({ name: 'B', soldPct: 70 })
    ])
    expect(text).toBe(
      'Our project has sold 13% of its units; the nearby average is 65%. Aster Heights asks RM 32 a sq ft more than the nearby average.'
    )
  })

  it('leaves the sold sentence out when our share or the nearby shares are unknown', () => {
    expect(nearbyTakeaway([ours({ soldPct: null }), row({ soldPct: 60 })])).not.toContain('sold')
    expect(nearbyTakeaway([ours(), row({ soldPct: null })])).not.toContain('sold')
  })

  it('puts the review advice last, and only when the price is higher and the SPA slower', () => {
    const dear = nearbyTakeaway([
      ours({ daysToSpa: 80 }),
      row({ name: 'A', perSqftRm: 400, soldPct: 60, daysToSpa: 60 })
    ])
    expect(dear.endsWith(' Ask the Manager to review price or offer.')).toBe(true)
    expect(dear.startsWith('Our project has sold')).toBe(true)
    const quick = nearbyTakeaway([ours(), row({ name: 'A', perSqftRm: 400, soldPct: 60, daysToSpa: 60 })])
    expect(quick).not.toContain('review price or offer')
  })

  it('has nothing to compare without a nearby project', () => {
    expect(nearbyTakeaway([ours()])).toBe('There is no nearby comparison to show yet.')
  })
})
