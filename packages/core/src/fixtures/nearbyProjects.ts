/** Projects near Aster Heights, all made up: the names, prices and dates describe no real project. */
export interface NearbyProject {
  name: string
  distanceKm: number
  priceRm: number
  builtUpSqft: number
  /** Month the project is ready, as `YYYY-MM`. */
  readyOn: string
  furnished: boolean
  /** Sample figures, made up: units sold, units in the project, of those sold Bumiputera, and median months from booking to SPA. */
  sold: number
  total: number
  bumiputeraSold: number
  monthsToSpa: number
  /** Sample figures, made up: they add up to `sold` and `total`. */
  unitTypes: readonly { name: string; total: number; sold: number; soldAMonth: number }[]
  /** Derived: share of units sold and the median days to SPA. */
  soldPct: number
  daysToSpa: number
}

type NearbyInput = Omit<NearbyProject, 'soldPct' | 'daysToSpa'>

const NEARBY_INPUT: readonly NearbyInput[] = [
  {
    name: 'Meranti Row',
    distanceKm: 0.4,
    priceRm: 465_000,
    builtUpSqft: 880,
    readyOn: '2029-12',
    furnished: true,
    sold: 260,
    total: 366,
    bumiputeraSold: 118,
    monthsToSpa: 1.0,
    unitTypes: [
      { name: '2 Bed', total: 150, sold: 112, soldAMonth: 9 },
      { name: '3 Bed', total: 168, sold: 124, soldAMonth: 11 },
      { name: '4 Bed', total: 48, sold: 24, soldAMonth: 2 }
    ]
  },
  {
    name: 'Kelisa Walk',
    distanceKm: 1.8,
    priceRm: 598_000,
    builtUpSqft: 1000,
    readyOn: '2028-03',
    furnished: false,
    sold: 220,
    total: 333,
    bumiputeraSold: 103,
    monthsToSpa: 1.2,
    unitTypes: [
      { name: '2 Bed', total: 90, sold: 66, soldAMonth: 4 },
      { name: '3 Bed', total: 183, sold: 124, soldAMonth: 7 },
      { name: '4 Bed', total: 60, sold: 30, soldAMonth: 2 }
    ]
  },
  {
    name: 'Tanah Hijau',
    distanceKm: 3.1,
    priceRm: 540_000,
    builtUpSqft: 900,
    readyOn: '2028-06',
    furnished: true,
    sold: 180,
    total: 310,
    bumiputeraSold: 64,
    monthsToSpa: 1.5,
    unitTypes: [
      { name: '2 Bed', total: 120, sold: 82, soldAMonth: 6 },
      { name: '3 Bed', total: 142, sold: 76, soldAMonth: 5 },
      { name: '4 Bed', total: 48, sold: 22, soldAMonth: 1.5 }
    ]
  }
]

export const NEARBY_PROJECTS: readonly NearbyProject[] = NEARBY_INPUT.map((p) => ({
  ...p,
  soldPct: Math.round((p.sold / p.total) * 100),
  daysToSpa: Math.round(p.monthsToSpa * 30)
}))

/** What Aster Heights offers beside them. The booking holds its price, and Settings holds the unit sizes. */
export const OWN_PROJECT: Pick<NearbyProject, 'readyOn' | 'furnished'> = { readyOn: '2027-12', furnished: false }
