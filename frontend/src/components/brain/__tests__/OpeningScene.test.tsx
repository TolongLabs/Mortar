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
/** Those of them in the warm inks, which only strong mist brings out. */
let warm: number
let hasContext: boolean
/** Tells the scene whether it is on screen, as the browser does. */
let report: (isIntersecting: boolean) => void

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
  warm = 0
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
  vi.stubGlobal(
    'IntersectionObserver',
    class extends Observer {
      constructor(onChange: (entries: { isIntersecting: boolean }[]) => void) {
        super()
        report = (isIntersecting) => onChange([{ isIntersecting }])
      }
    }
  )
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 300))
  const context = {
    fillRect() {},
    beginPath() {},
    arc() {},
    fill() {},
    drawImage(_sheet: unknown, _x: number, y: number, side: number) {
      drawn++
      if (y >= INK_COUNT * side) warm++
    }
  }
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

  it('does no work for typing or a press while it is off screen', () => {
    const { container } = render(<Page />)
    play(3)
    report(false)
    expect(frames.size).toBe(0)
    const measured = vi.mocked(HTMLElement.prototype.getBoundingClientRect).mock.calls.length
    const field = container.querySelector('textarea')!
    fireEvent.input(field, { target: { value: 'W' } })
    fireEvent.pointerDown(field)
    expect(vi.mocked(HTMLElement.prototype.getBoundingClientRect).mock.calls.length).toBe(measured)
    report(true)
    expect(frames.size).toBe(1)
  })

  it('follows the pointer, more for a quick move than a slow one, and not for arriving', () => {
    const { container } = render(<Page />)
    const pane = container.firstElementChild!
    const field = container.querySelector('textarea')!
    play(60)
    /** How much turns warm in 40 frames, the first of them moving so far each. */
    const after = (step: number, moves: number) => {
      const before = warm
      for (let n = 0; n <= moves; n++) {
        // This jsdom has no PointerEvent, and a plain one would lose its place.
        fireEvent(field, new MouseEvent('pointermove', { bubbles: true, clientX: 60 + n * step, clientY: 60 }))
        play(1)
      }
      fireEvent.pointerLeave(pane)
      play(39 - moves)
      const count = warm - before
      play(60)
      return count
    }
    expect(after(0, 1)).toBe(0)
    // The same way, slowly and then at once.
    const slow = after(10, 24)
    const quick = after(120, 2)
    expect(slow).toBeGreaterThan(0)
    expect(quick).toBeGreaterThan(slow * 2)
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
    /** What still listens, by its own function: taking off another one leaves it here. */
    const bound = new Map<unknown, unknown>()
    const listening = (type: string) => [...bound.values()].filter((t) => t === type).length
    const { container, rerender, unmount } = render(<div data-testid="pane" />)
    const pane = container.firstElementChild!
    for (const target of [pane, document]) {
      const { addEventListener, removeEventListener } = target
      vi.spyOn(target, 'addEventListener').mockImplementation(function (this: EventTarget, ...args: unknown[]) {
        bound.set(args[1], args[0])
        Reflect.apply(addEventListener, target, args)
      })
      vi.spyOn(target, 'removeEventListener').mockImplementation(function (this: EventTarget, ...args: unknown[]) {
        if (bound.get(args[1]) === args[0]) bound.delete(args[1])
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
    expect(listening('pointermove')).toBe(1)
    expect(listening('visibilitychange')).toBe(1)
    expect(frames.size).toBe(1)
    expect(watching.size).toBe(2)
    rerender(<div data-testid="pane" />)
    expect([...bound.values()]).toEqual([])
    // A report the browser had already queued starts nothing.
    report(true)
    expect(frames.size).toBe(0)
    expect(watching.size).toBe(0)
    unmount()
  })
})

describe('buildScene', () => {
  const plan: Plan = {
    cols: 190,
    rows: 140,
    right: 155,
    ground: 140,
    tall: true,
    look: 'night',
    quiet: [[35, 12, 120, 9]]
  }

  it('keeps every dot out from behind the text, even under the pointer', () => {
    const scene = buildScene(plan)
    for (let t = 0; t < 1; t += 0.05) {
      scene.puff(90, 16, 20, 0, 1)
      scene.step(t, 0.05, 1, 0)
    }
    expect(Math.max(...scene.cells.slice(24 * plan.cols, 25 * plan.cols))).toBeGreaterThan(0)
    for (let y = 12; y <= 21; y++) for (let x = 35; x <= 155; x++) expect(scene.cells[y * plan.cols + x]).toBe(0)
  })

  it('has a sprite for every dot it asks for', () => {
    const scene = buildScene(plan)
    for (let n = 0; n < 9; n++) scene.puff(100, 130, 0, 0, 1)
    for (let t = 0; t < 0.3; t += 0.1) scene.step(t, 0.1, 1, 0)
    const most = Math.max(...scene.cells)
    expect(most).toBeGreaterThanOrEqual(INK_COUNT * SIZES)
    expect(most).toBeLessThan(INK_COUNT * 2 * SIZES)
  })
})
