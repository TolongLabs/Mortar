/**
 * Every step of the story, on the real page it walks through.
 *
 * `tourSteps.test.ts` can only tell that a target is shaped like a selector.
 * This draws the tour's own stage, the whole app on the practice copy at that
 * step, and waits for the step's target and the button it lights. A renamed
 * attribute, a card that does not draw for Lim's case at that moment, or a page
 * that asks the server for anything fails here rather than in front of a person
 * halfway through the story.
 */
import { render, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import TourStage from './TourStage'
import { TOUR_STEPS } from './story/script'

vi.mock('@/components/sales-chart/webgl', () => ({ canUseWebGL: () => false }))
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

/** Every request a page makes. Static files, such as the furniture list, may load; nothing may reach `/api`. */
// A server call fails at once, so the next page's calls are still made and counted.
const fetchCalls = vi.fn((url: RequestInfo | URL) =>
  String(url).includes('/api/')
    ? Promise.reject(new TypeError('No server in this test'))
    : new Promise<Response>(() => {})
)
const serverCalls = () => fetchCalls.mock.calls.map(([url]) => String(url)).filter((url) => url.includes('/api/'))

describe('tour anchors', () => {
  beforeAll(() => {
    for (const observer of ['ResizeObserver', 'IntersectionObserver'] as const) {
      vi.stubGlobal(
        observer,
        class {
          observe() {}
          unobserve() {}
          disconnect() {}
        }
      )
    }
    Element.prototype.scrollIntoView = () => {}
    Element.prototype.hasPointerCapture = () => false
    Element.prototype.releasePointerCapture = () => {}
    window.scrollTo = () => {}
  })

  beforeEach(() => {
    window.localStorage.clear()
    fetchCalls.mockClear()
    vi.stubGlobal('fetch', fetchCalls)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    document.querySelectorAll('[data-tour-layer]').forEach((layer) => layer.remove())
  })

  for (const [index, step] of TOUR_STEPS.entries()) {
    const name = `step ${index + 1}, ${step.title}`
    it(`${name} finds what it lights on ${step.route}, with no call to the server`, async () => {
      const said = vi.spyOn(console, 'error')
      const { unmount } = render(
        <ThemeProvider>
          <PersonaProvider>
            <TourStage index={index} scene={0} onGoTo={() => {}} onEnd={() => {}} />
          </PersonaProvider>
        </ThemeProvider>
      )
      await waitFor(
        () => {
          for (const selector of [step.target, step.show, step.press?.target].flatMap(
            // Each part of a list must be there, not just one.
            (list) => list?.split(', ') ?? []
          )) {
            const found = document.querySelector(selector)
            expect(found, `${name} has nothing for ${selector}`).toBeTruthy()
            expect(found?.closest('[hidden], [inert]'), `${name}: ${selector} is hidden`).toBeNull()
          }
          expect(document.querySelector('[data-tour-card]'), `${name} shows no card`).toBeTruthy()
        },
        { timeout: 8000 }
      )
      unmount()
      expect(serverCalls()).toEqual([])
      // A call the practice server cannot answer never reaches fetch; it says so instead.
      const unanswered = said.mock.calls
        .map(([first]) => String(first))
        .filter((text) => text.includes('no practice answer'))
      said.mockRestore()
      expect(unanswered).toEqual([])
    }, 20_000)
  }
})
