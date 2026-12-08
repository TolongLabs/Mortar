export type Tier = 'phone' | 'desktop'

/** Phone tier: a coarse pointer, a narrow viewport or a low-memory device. */
export function detectTier(): Tier {
  if (typeof window === 'undefined') return 'desktop'
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  return coarse || window.innerWidth < 768 || (memory !== undefined && memory <= 4) ? 'phone' : 'desktop'
}
