import { describe, expect, test } from 'vitest'
import { interiorOffer } from '../renovation'

type RenovationPackage = Parameters<typeof interiorOffer>[0][number]

// Rules: plan.md Amendments C4. interiorOffer is NOT in contracts/C.md (brief-check conflict 2): the pure
// decision behind the toggle so it can be unit-tested. Package fields mirror renovation_packages.
const pkgs: RenovationPackage[] = [
  { id: 'p-warm', name: 'Modern Warm', priceRm: 38000, packId: 'modern-warm', finishId: 'oak' },
  { id: 'p-light', name: 'Scandi Light', priceRm: 45500, packId: 'scandi-light', finishId: 'white' }
]

describe('interiorOffer', () => {
  test('booked unit with a package opens Renovated, showing that package name and price', () => {
    const o = interiorOffer(pkgs, 'p-light')
    expect(o.defaultMode).toBe('renovated')
    expect(o.renovated).toEqual(pkgs[1])
  })

  test('unsold unit or booking without a package opens Bare and offers every package to preview', () => {
    for (const none of [null, undefined, '']) {
      const o = interiorOffer(pkgs, none)
      expect(o.defaultMode).toBe('bare')
      expect(o.renovated).toBeNull()
      expect(o.offered.map((p) => p.id)).toEqual(['p-warm', 'p-light'])
    }
  })

  test('a package id that no longer exists behaves as no package', () => {
    const o = interiorOffer(pkgs, 'p-deleted')
    expect(o.defaultMode).toBe('bare')
    expect(o.renovated).toBeNull()
  })

  test('no packages at all: Bare only, nothing offered', () => {
    const o = interiorOffer([], null)
    expect(o).toMatchObject({ defaultMode: 'bare', renovated: null, offered: [] })
  })
})
