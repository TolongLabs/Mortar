import { StrictMode } from 'react'
import { act, fireEvent, render } from '@testing-library/react'
import { AnimatePresence } from 'framer-motion'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OpeningScene } from '../OpeningScene'
import { buildScene, INK_COUNT, SIZES, type Plan } from '../openingScene'

const motion = vi.hoisted(() => ({ reduce: false }))
vi.mock('framer-motion', async (actual) => ({
  ...(await actual<typeof import('framer-motion')>()),
  useReducedMotion: () => motion.reduce
}))

/** The frames waiting to run, and the observers still watching. */
let frames: Map<number, FrameRequestCallback>
let watching: Set<object>
let clock: number
let drawn: number
let hasContext: boolean

/** Runs the frames that are due, `ms` apart. */
const play = (count: number, ms = 40) =>
  act(() => {
    for (let n = 0; n < count; n++) {
      clock += ms
      const due = [...frames.values()]
      frames.clear()
      for (const run of due) run(clock)
    }
  })

function Page({ fresh = true }: { fresh?: boolean }) {
  return (
    <div data-testid="pane">
      <AnimatePresence>{fresh && <OpeningScene />}</AnimatePresence>
      <textarea />
    </div>
  )
}
const scene = (root: HTMLElement) => root.querySelector('[data-opening-scene]')

beforeEach(() => {
  motion.reduce = false
  frames = new Map()
  watching = new Set()
  clock = 1000
  drawn = 0
  hasContext = true
  let id = 0
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    frames.set(++id, run)
    return id
  })
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => frames.delete(handle))
  vi.spyOn(performance, 'now').mockImplementation(() => clock)
  class Observer {
    observe() {
      watching.add(this)
    }
    unobserve() {}
    disconnect() {
      watching.delete(this)
    }
  }
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 300))
  const context = { fillRect() {}, beginPath() {}, arc() {}, fill() {}, drawImage: () => void drawn++ }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => (hasContext ? context : null) as never)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('OpeningScene', () => {
  it('draws, keeps moving, and is hidden from assistive technology', () => {
    const { container } = render(<Page />)
    play(40)
    const settled = drawn
    expect(settled).toBeGreaterThan(0)
    play(40)
    expect(drawn).toBeGreaterThan(settled)
    expect(scene(container)!.getAttribute('aria-hidden')).toBe('true')
  })

  it('answers typing on the page', () => {
    const quiet = render(<Page />)
    play(40)
    let before = drawn
    play(10)
    const atRest = drawn - before
    before = drawn
    fireEvent.input(quiet.container.querySelector('textarea')!, { target: { value: 'W' } })
    play(10)
    expect(drawn - before).toBeGreaterThan(atRest * 1.5)
  })

  it('stops while the tab is hidden, and goes on after', () => {
    render(<Page />)
    play(3)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    fireEvent(document, new Event('visibilitychange'))
    expect(frames.size).toBe(0)
    hidden.mockReturnValue(false)
    fireEvent(document, new Event('visibilitychange'))
    expect(frames.size).toBe(1)
  })

  it('takes itself off the page when the first question is asked, and stops', () => {
    const { container, rerender } = render(<Page />)
    play(40)
    rerender(<Page fresh={false} />)
    play(5)
    expect(scene(container)).not.toBeNull()
    play(12)
    expect(scene(container)).toBeNull()
    expect(frames.size).toBe(0)
    expect(watching.size).toBe(0)
  })

  it('is one finished picture with reduced motion, and fades within 120 ms', () => {
    motion.reduce = true
    const { container, rerender } = render(<Page />)
    play(1)
    const finished = drawn
    expect(finished).toBeGreaterThan(0)
    fireEvent.pointerMove(container.querySelector('textarea')!, { clientX: 50, clientY: 50 })
    fireEvent.input(container.querySelector('textarea')!, { target: { value: 'W' } })
    expect(frames.size).toBe(0)
    play(5)
    expect(drawn).toBe(finished)
    vi.useFakeTimers()
    rerender(<Page fresh={false} />)
    act(() => vi.advanceTimersByTime(120))
    expect(scene(container)).toBeNull()
  })

  it('survives a browser with no canvas context, and still goes away', () => {
    hasContext = false
    const { container, rerender } = render(<Page />)
    play(3)
    expect(scene(container)).not.toBeNull()
    rerender(<Page fresh={false} />)
    expect(scene(container)).toBeNull()
  })

  it('leaves nothing running or listening once it is gone, mounted twice or not', () => {
    const bound = new Map<string, number>()
    const count = (by: number) => (type: string) => void bound.set(type, (bound.get(type) ?? 0) + by)
    const { container, rerender, unmount } = render(<div data-testid="pane" />)
    const pane = container.firstElementChild!
    for (const target of [pane, document]) {
      const { addEventListener, removeEventListener } = target
      vi.spyOn(target, 'addEventListener').mockImplementation(function (this: EventTarget, ...args: unknown[]) {
        count(1)(args[0] as string)
        Reflect.apply(addEventListener, target, args)
      })
      vi.spyOn(target, 'removeEventListener').mockImplementation(function (this: EventTarget, ...args: unknown[]) {
        count(-1)(args[0] as string)
        Reflect.apply(removeEventListener, target, args)
      })
    }
    rerender(
      <div data-testid="pane">
        <StrictMode>
          <OpeningScene />
        </StrictMode>
      </div>
    )
    play(3)
    expect(bound.get('pointermove')).toBe(1)
    expect(bound.get('visibilitychange')).toBe(1)
    expect(frames.size).toBe(1)
    expect(watching.size).toBe(2)
    rerender(<div data-testid="pane" />)
    expect([...bound].filter(([, left]) => left !== 0)).toEqual([])
    expect(frames.size).toBe(0)
    expect(watching.size).toBe(0)
    unmount()
  })
})

describe('buildScene', () => {
  const plan: Plan = {
    cols: 190,
    rows: 140,
    left: 35,
    right: 155,
    ground: 120,
    tall: true,
    look: 'night',
    quiet: [[35, 12, 120, 9]]
  }
  const still = { x: 0, y: 0, power: 0 }

  it('keeps every dot out from behind the text, even under the pointer', () => {
    const scene = buildScene(plan)
    scene.pulse(90, 16, 1)
    for (let t = 0; t < 1; t += 0.05) scene.step(t, 0.05, { x: 90, y: 16, power: 1 }, 1, 0)
    for (let y = 12; y <= 21; y++) for (let x = 35; x <= 155; x++) expect(scene.cells[y * plan.cols + x]).toBe(0)
  })

  it("lights a booking's own window, higher for a higher floor", () => {
    const rowOf = (floor: number) => {
      const scene = buildScene({ ...plan, look: 'day', home: { floor, unit: 3 } })
      scene.step(0, 0, still, 1, 0)
      // By day a booking's is the only lit window, the one full-size accent dot under the roof line.
      const accent = 10 * SIZES
      const lit = [...scene.cells].flatMap((c, i) =>
        c >= accent + 14 && c < accent + SIZES && i % plan.cols > 156 ? [Math.floor(i / plan.cols)] : []
      )
      return Math.max(...lit)
    }
    expect(rowOf(25)).toBeLessThan(rowOf(5))
  })

  it('has a sprite for every dot it asks for', () => {
    const scene = buildScene(plan)
    scene.pulse(150, 60, 1)
    for (let t = 0; t < 2; t += 0.1) scene.step(t, 0.1, { x: 165, y: 60, power: 1 }, 1, 0)
    expect(Math.max(...scene.cells)).toBeLessThan(INK_COUNT * 2 * SIZES)
  })
})
