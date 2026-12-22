import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { afterEach, expect, it, vi } from 'vitest'
import { restLandingMotion, startLandingMotion } from '../landingMotion'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('switches ScrollTrigger off after a visit, and never under a visit that is still on', () => {
  const media = { matches: false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {} }
  vi.stubGlobal('matchMedia', () => media)
  const disable = vi.spyOn(ScrollTrigger, 'disable').mockImplementation(() => undefined)
  const leave = startLandingMotion(document.createElement('main'))
  restLandingMotion()
  expect(disable).not.toHaveBeenCalled()
  leave()
  expect(disable).toHaveBeenCalledTimes(1)
  restLandingMotion()
  expect(disable).toHaveBeenCalledTimes(2)
})
