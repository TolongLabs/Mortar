import { fetchUnitLayout as request, type UnitLayout } from '@/lib/api'

export type { UnitLayout }

const cache = new Map<string, Promise<UnitLayout>>()

/**
 * GET /api/layouts/unit/:unit through the api.ts helper, once per unit. A failed lookup is forgotten so
 * the next try asks again, and reads as "no layout" so the tower behaves as it does today.
 */
export function fetchUnitLayout(unit: string): Promise<UnitLayout> {
  const hit = cache.get(unit)
  if (hit) return hit
  const run = request(unit).catch((): UnitLayout => {
    cache.delete(unit)
    return { layout: null, source: null, plan: null }
  })
  cache.set(unit, run)
  return run
}

/** Forget every answer, after plans or ranges changed in Settings, so the Sales Chart asks again. */
export function clearUnitLayoutCache(): void {
  cache.clear()
}
