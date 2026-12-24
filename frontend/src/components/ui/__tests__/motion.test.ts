import { describe, expect, it } from 'vitest'
import { DRAWER_MOTION, MENU_MOTION, MODAL_MOTION, SCRIM_MOTION } from '../motion'

describe('overlay motion', () => {
  it.each(Object.entries({ DRAWER_MOTION, MENU_MOTION, MODAL_MOTION, SCRIM_MOTION }))(
    '%s stands still under reduced motion and sets its own time in both states',
    (_, classes) => {
      const list = classes.split(' ')
      expect(list.filter((name) => !name.startsWith('motion-safe:'))).toEqual([])
      // `animate-in` and `animate-out` bring 150 ms with them; only a duration under the same state replaces it.
      for (const state of ['open', 'closed'])
        expect(list.some((name) => name.startsWith(`motion-safe:data-[state=${state}]:[animation-duration:`))).toBe(
          true
        )
    }
  )
})
