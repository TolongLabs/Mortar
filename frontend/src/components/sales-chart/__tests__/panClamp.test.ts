import { describe, expect, it } from 'vitest'
import { clampToBounds } from '@/components/sales-chart/panClamp'

const BOUNDS = {
  min: [-40, 0, -25] as [number, number, number],
  max: [60, 80, 35] as [number, number, number]
}

describe('clampToBounds', () => {
  it('keeps a target that is inside the bounds unchanged', () => {
    expect(clampToBounds({ x: 10, z: 5 }, BOUNDS)).toEqual({ x: 10, z: 5 })
  })

  it('keeps a target on the boundary edges unchanged', () => {
    expect(clampToBounds({ x: -40, z: 35 }, BOUNDS)).toEqual({ x: -40, z: 35 })
    expect(clampToBounds({ x: 60, z: -25 }, BOUNDS)).toEqual({ x: 60, z: -25 })
  })

  it('clamps each of the four sides into the bounds', () => {
    expect(clampToBounds({ x: -100, z: 0 }, BOUNDS)).toEqual({ x: -40, z: 0 })
    expect(clampToBounds({ x: 120, z: 0 }, BOUNDS)).toEqual({ x: 60, z: 0 })
    expect(clampToBounds({ x: 0, z: -80 }, BOUNDS)).toEqual({ x: 0, z: -25 })
    expect(clampToBounds({ x: 0, z: 90 }, BOUNDS)).toEqual({ x: 0, z: 35 })
  })

  it('clamps both x and z when outside a corner', () => {
    expect(clampToBounds({ x: -55, z: 50 }, BOUNDS)).toEqual({ x: -40, z: 35 })
    expect(clampToBounds({ x: 95, z: -40 }, BOUNDS)).toEqual({ x: 60, z: -25 })
  })
})
