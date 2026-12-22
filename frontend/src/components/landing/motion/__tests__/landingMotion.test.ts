import { afterEach, expect, it, vi } from 'vitest'
import { restLandingMotion, startLandingMotion } from '../landingMotion'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('switches ScrollTrigger off after a visit, and never under a visit that is still on', () => {
  const media = { matches: false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {} }
  vi.stubGlobal('matchMedia', () => media)
  // ScrollTrigger lets go of the page's scroll when it is switched off.
  const removed = vi.spyOn(EventTarget.prototype, 'removeEventListener')
  const letGo = () => removed.mock.calls.filter(([type]) => type === 'scroll').length
  const leave = startLandingMotion(document.createElement('main'))
  restLandingMotion()
  expect(letGo()).toBe(0)
  leave()
  expect(letGo()).toBeGreaterThan(0)
})
