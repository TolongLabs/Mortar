import { describe, expect, it } from 'vitest'
import type { Wall } from '@mortar/core'
import { floorRepeatMm, roomShape, wallTrim } from '../interior/geometry'

describe('interior finishes', () => {
  const wall: Wall = {
    a: { x: 0, y: 0 },
    b: { x: 3000, y: 4000 },
    thickness: 150,
    height: 2800,
    openings: [
      { kind: 'window', offset: 2500, width: 1800, sill: 900, head: 2200 },
      { kind: 'door', offset: 500, width: 1000, sill: 0, head: 2100 }
    ]
  }

  it('stops skirting at both jambs, continues below the window and leaves the door open', () => {
    const { skirting, frames } = wallTrim(wall)
    expect(skirting.reduce((length, part) => length + part.size[0], 0)).toBe(4000)
    for (const { center, size } of [...skirting, ...frames]) {
      const along = center[0] + 2500
      if (Math.abs(along - 1000) < size[0] / 2) expect(center[1] - size[1] / 2).toBeGreaterThan(2000)
    }
    const mullion = frames.find((part) => part.center[0] === 900 && part.size[1] > 1000)!
    expect(mullion.center[1] - mullion.size[1] / 2).toBeGreaterThan(900)
    expect(mullion.center[1] + mullion.size[1] / 2).toBeLessThan(2200)
  })

  it('lays nine 175 mm boards per repeat without resetting UVs at a room boundary', () => {
    const repeat = floorRepeatMm('textures/wood_floor_diff.webp', 1200)
    const floor = roomShape(
      {
        type: 'BED',
        label: 'Bedroom',
        outline: [
          { x: 1575, y: 0 },
          { x: 3150, y: 0 },
          { x: 3150, y: 3000 },
          { x: 1575, y: 3000 }
        ]
      },
      repeat
    )
    const uv = floor.getAttribute('uv')
    const horizontal = Array.from({ length: uv.count }, (_, index) => uv.getX(index))
    expect(Math.min(...horizontal)).toBeCloseTo(1)
    expect(Math.max(...horizontal)).toBeCloseTo(2)
    expect(floorRepeatMm('textures/scuffed_cement_diff.webp', 1200)).toBe(1200)
    floor.dispose()
  })
})
