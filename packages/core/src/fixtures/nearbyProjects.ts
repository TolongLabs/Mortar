/** Projects near Aster Heights, all made up: the names, prices and dates describe no real project. */
export interface NearbyProject {
  name: string
  distanceKm: number
  priceRm: number
  builtUpSqft: number
  /** Month the project is ready, as `YYYY-MM`. */
  readyOn: string
  furnished: boolean
}

export const NEARBY_PROJECTS: readonly NearbyProject[] = [
  { name: 'Meranti Row', distanceKm: 0.4, priceRm: 465_000, builtUpSqft: 880, readyOn: '2029-12', furnished: true },
  { name: 'Kelisa Walk', distanceKm: 1.8, priceRm: 598_000, builtUpSqft: 1000, readyOn: '2028-03', furnished: false },
  { name: 'Tanah Hijau', distanceKm: 3.1, priceRm: 540_000, builtUpSqft: 900, readyOn: '2028-06', furnished: true }
]

/** What Aster Heights offers beside them. The booking holds its price, and Settings holds the unit sizes. */
export const OWN_PROJECT: Pick<NearbyProject, 'readyOn' | 'furnished'> = { readyOn: '2027-12', furnished: false }
