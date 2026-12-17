import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_PROFILES } from '@mortar/core'
import { Spotlight } from '@/tour/Spotlight'
import type { TourStep } from '@/tour/story/script'
import { useReducedMotion } from 'framer-motion'

const NURUL = DEMO_PROFILES[0]

/** A step on the page that lights `target`. */
function stepOf(target: string, more: Partial<TourStep> = {}): TourStep & { target: string } {
  return {
    chapter: 'Sales',
    who: NURUL,
    beat: 'quiet',
    route: '/chase',
    title: 'Title',
    body: 'Caption',
    target,
    ...more
  }
}

vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: vi.fn()
}))

describe('Spotlight', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('jumps to the target when reduced motion is requested', async () => {
    const motionPreference = vi.mocked(useReducedMotion)
    motionPreference.mockReturnValue(true)
    const scrollIntoView = vi.fn()
    render(
      <>
        <div
          data-tour="today-header"
          ref={(target) => {
            if (target) target.scrollIntoView = scrollIntoView
          }}
        >
          Overview
        </div>
        <Spotlight
          step={stepOf('[data-tour="today-header"]', { body: 'Caption' })}
          onBack={() => {}}
          onNext={() => {}}
          canBack={false}
          last={false}
        />
      </>
    )

    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant', block: 'center' }))
    motionPreference.mockReset()
  })

  it('scrolls a tall Timeline to its top, clear of the pinned title bar', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(false)
    const scrollIntoView = vi.fn(function (this: HTMLElement) {
      // Clear of the title bar a scrolled page pins to the top, and 16 px more.
      expect(this.style.scrollMarginTop).toBe('88px')
    })
    render(
      <>
        <div
          data-tour="case-timeline"
          ref={(target) => {
            if (!target) return
            target.getBoundingClientRect = () => new DOMRect(480, 100, 700, window.innerHeight - 50)
            target.scrollIntoView = scrollIntoView
          }}
        >
          Timeline
        </div>
        <Spotlight
          step={stepOf('[data-tour="case-timeline"]', { body: 'Caption' })}
          onBack={() => {}}
          onNext={() => {}}
          canBack={false}
          last={false}
        />
      </>
    )

    await waitFor(() => expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' }))
    expect(screen.getByText('Timeline').style.scrollMarginTop).toBe('')
  })

  it.each([
    { width: 1440, height: 900, placement: 'below', top: 592, left: 544 },
    { width: 1440, height: 900, placement: 'above', top: 452, left: 544 },
    { width: 1280, height: 720, placement: 'right', top: 279.5, left: 662 }
  ])(
    'places a measured caption $placement at $width x $height, clear of the open bar',
    async ({ width, height, placement, top, left }) => {
      vi.stubGlobal('innerWidth', width)
      vi.stubGlobal('innerHeight', height)
      const targetBox =
        placement === 'right'
          ? new DOMRect(440, 100, 210, height - 205)
          : new DOMRect(
              width / 2 - 100,
              height - (placement === 'below' ? 400 : 280),
              200,
              placement === 'below' ? 80 : 125
            )
      const captionHeight = 156
      const barHeight = 42
      const barGap = 8
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        if (this.getAttribute('role') === 'alert') return new DOMRect(0, 0, 352, captionHeight)
        if (this.id === 'tour-step-bar') return new DOMRect(0, height - 44 - barGap - barHeight, 672, barHeight)
        if (this.dataset.tour === 'target') return targetBox
        return new DOMRect()
      })
      const scrollIntoView = vi.fn(function (this: HTMLElement) {
        if (placement !== 'right') expect(this.style.scrollMarginBottom).toBe('110px')
      })

      render(
        <>
          <nav id="tour-step-bar" style={{ marginBottom: barGap, visibility: 'hidden' }} />
          <div
            data-tour="target"
            ref={(target) => {
              if (target) target.scrollIntoView = scrollIntoView
            }}
          />
          <Spotlight
            step={stepOf('[data-tour="target"]', { body: 'A longer caption' })}
            onBack={() => {}}
            onNext={() => {}}
            canBack={false}
            last={false}
          />
        </>
      )
      const caption = screen.getByRole('alert')
      await waitFor(() => expect(caption.style.top).toBe(`${top}px`))
      expect(caption.style.left).toBe(`${left}px`)
      expect(top + captionHeight).toBeLessThan(height - 44 - barGap - barHeight)
      await waitFor(() => expect(scrollIntoView).toHaveBeenCalled())
    }
  )

  it('keeps the content scrollport clear of the bar until the tour ends', () => {
    const { rerender } = render(<main data-content-shell style={{ marginBlockEnd: 8 }} />)
    const shell = screen.getByRole('main')
    rerender(
      <>
        <main data-content-shell style={{ marginBlockEnd: 8 }} />
        <Spotlight
          step={stepOf('[data-tour="case-timeline"]', { body: 'Caption' })}
          onBack={() => {}}
          onNext={() => {}}
          canBack={false}
          last={false}
        />
      </>
    )
    expect(shell.style.marginBlockEnd).toBe('44px')
    rerender(<main data-content-shell style={{ marginBlockEnd: 8 }} />)
    expect(shell.style.marginBlockEnd).toBe('8px')
  })

  it('veils everything except the target, with no bordered ring, and marks the sharp hole', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(false)
    const { container } = render(
      <>
        <div
          data-tour="today-header"
          ref={(target) => {
            if (target) {
              target.getBoundingClientRect = () =>
                ({
                  top: 100,
                  left: 50,
                  width: 200,
                  height: 60,
                  bottom: 160,
                  right: 250,
                  x: 50,
                  y: 100,
                  toJSON: () => {}
                }) as unknown as DOMRect
            }
          }}
        >
          Overview
        </div>
        <Spotlight
          step={stepOf('[data-tour="today-header"]', { body: 'Caption' })}
          onBack={() => {}}
          onNext={() => {}}
          canBack={false}
          last={false}
        />
      </>
    )
    await waitFor(() => expect(container.querySelector('[data-tour-focus]')).not.toBeNull())
    const focus = container.querySelector('[data-tour-focus]') as HTMLElement
    expect(focus.style.top).toBe('92px')
    expect(focus.style.left).toBe('42px')
    expect(focus.style.width).toBe('216px')
    expect(focus.style.height).toBe('76px')
    const veils = container.querySelectorAll<HTMLElement>('[data-tour-veil]')
    expect(veils).toHaveLength(1)
    const veil = veils[0]
    expect(veil.className).toContain('backdrop-blur-[3px]')
    expect(veil.className).toContain('bg-v2-overlay-focus')
    expect(veil.className).toContain('fixed inset-0')
    expect(veil.className).toContain('pointer-events-none')
    expect(veil.className).not.toContain('border-2')
    expect(veil.className).not.toContain('border-v2-focus')
    expect(focus.className).toContain('invisible')
    const source = /^url\("data:image\/svg\+xml,(.*)"\)$/.exec(veil.style.maskImage)?.[1] ?? ''
    expect(source).not.toBe('')
    const mask = new DOMParser().parseFromString(decodeURIComponent(source), 'image/svg+xml')
    const opening = mask.querySelector('rect[filter]')
    expect(opening?.getAttribute('x')).toBe('42')
    expect(opening?.getAttribute('y')).toBe('92')
    expect(opening?.getAttribute('width')).toBe('216')
    expect(opening?.getAttribute('height')).toBe('76')
    expect(opening?.getAttribute('rx')).toBe('12')
    expect(mask.querySelector('feGaussianBlur')?.getAttribute('stdDeviation')).toBe('6')
  })

  it('shows the caption with no veil hole when the target is missing', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(false)
    const { container } = render(
      <Spotlight
        step={stepOf('[data-tour="absent"]', { body: 'Caption' })}
        onBack={() => {}}
        onNext={() => {}}
        canBack={false}
        last={false}
      />
    )
    expect(screen.getByText('Caption')).toBeTruthy()
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
    })
    expect(container.querySelector('[data-tour-focus]')).toBeNull()
    expect(container.querySelectorAll('[data-tour-veil]')).toHaveLength(0)
  })

  it('lights several rows as one box', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(false)
    const box = (top: number) => () => new DOMRect(40, top, 300, 50)
    const { container } = render(
      <>
        <ol data-tour="rows">
          <li ref={(row) => row && (row.getBoundingClientRect = box(100))}>Nurul called</li>
          <li ref={(row) => row && (row.getBoundingClientRect = box(160))}>Lim stays</li>
          <li ref={(row) => row && (row.getBoundingClientRect = box(220))}>Older</li>
        </ol>
        <Spotlight
          step={stepOf('[data-tour="rows"] > li:nth-child(-n+2)')}
          onBack={() => {}}
          onNext={() => {}}
          canBack={false}
          last={false}
        />
      </>
    )
    await waitFor(() => expect(container.querySelector('[data-tour-focus]')).not.toBeNull())
    const focus = container.querySelector<HTMLElement>('[data-tour-focus]')!
    expect(focus.style.top).toBe('92px')
    expect(focus.style.left).toBe('32px')
    expect(focus.style.width).toBe('316px')
    expect(focus.style.height).toBe('126px')
  })

  it('rings the button the step lights, and its card offers the same action', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true)
    const onNext = vi.fn()
    const { container } = render(
      <>
        <section
          data-tour="card"
          ref={(card) => card && (card.getBoundingClientRect = () => new DOMRect(40, 100, 500, 200))}
        >
          <button
            type="button"
            data-tour="lit"
            ref={(button) => button && (button.getBoundingClientRect = () => new DOMRect(60, 250, 120, 32))}
          >
            Review Reading
          </button>
        </section>
        <Spotlight
          step={stepOf('[data-tour="card"]', { press: { target: '[data-tour="lit"]', does: 'Review Reading' } })}
          onBack={() => {}}
          onNext={onNext}
          canBack
          last={false}
        />
      </>
    )
    await waitFor(() => expect(container.querySelector('[data-tour-press]')).not.toBeNull())
    const ring = container.querySelector<HTMLElement>('[data-tour-press]')!
    expect(ring.style.top).toBe('250px')
    expect(ring.style.width).toBe('120px')
    expect(ring.getAttribute('aria-hidden')).toBe('true')
    const action = within(screen.getByRole('alert')).getByRole('button', { name: 'Review Reading' })
    fireEvent.click(action)
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('moves the caption off the lit button when the place below would cover it', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true)
    vi.stubGlobal('innerWidth', 1280)
    vi.stubGlobal('innerHeight', 720)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('role') === 'alert') return new DOMRect(0, 0, 352, 150)
      if (this.dataset.tour === 'card') return new DOMRect(300, 300, 500, 100)
      if (this.dataset.tour === 'lit') return new DOMRect(450, 420, 200, 40)
      return new DOMRect()
    })
    render(
      <>
        <section data-tour="card" />
        <button type="button" data-tour="lit">
          Compare Nearby Projects
        </button>
        <Spotlight
          step={stepOf('[data-tour="card"]', {
            press: { target: '[data-tour="lit"]', does: 'Compare Nearby Projects' }
          })}
          onBack={() => {}}
          onNext={() => {}}
          canBack
          last={false}
        />
      </>
    )
    const caption = screen.getByRole('alert')
    await waitFor(() => expect(caption.style.top).toBe('138px'))
    expect(Number.parseFloat(caption.style.top) + 150).toBeLessThanOrEqual(420)
  })

  it('on a phone, covers the top of a tall target rather than the button it lights', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true)
    vi.stubGlobal('innerWidth', 390)
    vi.stubGlobal('innerHeight', 844)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('role') === 'alert') return new DOMRect(0, 0, 358, 260)
      if (this.dataset.tour === 'card') return new DOMRect(16, 80, 358, 740)
      if (this.dataset.tour === 'lit') return new DOMRect(24, 700, 200, 40)
      return new DOMRect()
    })
    render(
      <>
        <section data-tour="card" />
        <button type="button" data-tour="lit">
          Review Reading
        </button>
        <Spotlight
          step={stepOf('[data-tour="card"]', { press: { target: '[data-tour="lit"]', does: 'Review Reading' } })}
          onBack={() => {}}
          onNext={() => {}}
          canBack
          last={false}
        />
      </>
    )
    const caption = screen.getByRole('alert')
    await waitFor(() => expect(caption.style.top).toBe('16px'))
  })

  it('keeps the caption below the title bar a scrolled page pins to the top', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(true)
    vi.stubGlobal('innerWidth', 1280)
    vi.stubGlobal('innerHeight', 720)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('role') === 'alert') return new DOMRect(0, 0, 352, 150)
      if (this.dataset.heroSticky !== undefined) return new DOMRect(300, 16, 900, 56)
      if (this.dataset.tour === 'tall') return new DOMRect(300, 60, 500, 600)
      return new DOMRect()
    })
    render(
      <>
        <div data-hero-sticky="" />
        <section data-tour="tall" />
        <Spotlight step={stepOf('[data-tour="tall"]')} onBack={() => {}} onNext={() => {}} canBack last={false} />
      </>
    )
    const caption = screen.getByRole('alert')
    await waitFor(() => expect(caption.style.top).not.toBe(''))
    expect(Number.parseFloat(caption.style.top)).toBeGreaterThanOrEqual(72 + 12)
  })

  it('says whose screen it is, on which day, with a title above the words', () => {
    render(
      <Spotlight
        step={stepOf('[data-tour="absent"]', { title: 'The Quiet One Comes First', body: 'Words' })}
        onBack={() => {}}
        onNext={() => {}}
        canBack={false}
        last={false}
      />
    )
    const card = within(screen.getByRole('alert'))
    expect(card.getByText('Day 1 · Nurul’s Screen')).toBeTruthy()
    expect(card.getByRole('heading', { name: 'The Quiet One Comes First' })).toBeTruthy()
  })

  it('offers Finish on the last step, and no Back on the first', () => {
    render(<Spotlight step={stepOf('[data-tour="absent"]')} onBack={() => {}} onNext={() => {}} canBack={false} last />)
    const card = within(screen.getByRole('alert'))
    expect(card.getByRole('button', { name: 'Finish' })).toBeTruthy()
    expect(card.getByRole('button', { name: 'Back' }).hasAttribute('disabled')).toBe(true)
  })
})
