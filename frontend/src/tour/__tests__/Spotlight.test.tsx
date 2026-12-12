import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Spotlight } from '@/tour/Spotlight'
import { useReducedMotion } from 'framer-motion'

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

  it('opens the tab that holds a step’s target before spotlighting it', async () => {
    render(
      <>
        <Tabs defaultValue="tasks">
          <TabsList>
            <TabsTrigger value="actions">Actions</TabsTrigger>
            <TabsTrigger value="tasks">Your Tasks</TabsTrigger>
          </TabsList>
          <TabsContent value="actions" forceMount className="data-[state=inactive]:hidden">
            <div data-tour="today-card">First Row</div>
          </TabsContent>
          <TabsContent value="tasks" forceMount className="data-[state=inactive]:hidden">
            Tasks
          </TabsContent>
        </Tabs>
        <Spotlight
          step={{ label: 'My Queue', route: '/chase', target: '[data-tour="today-card"]', caption: 'Caption' }}
          onBack={() => {}}
          onNext={() => {}}
          canBack={false}
          last={false}
        />
      </>
    )
    await act(async () => {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)))
    })
    expect(screen.getByRole('tab', { name: 'Actions' }).getAttribute('data-state')).toBe('active')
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
          step={{ label: 'Overview', route: '/chase', target: '[data-tour="today-header"]', caption: 'Caption' }}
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

  it('scrolls a tall Timeline to its top with a margin', async () => {
    vi.mocked(useReducedMotion).mockReturnValue(false)
    const scrollIntoView = vi.fn(function (this: HTMLElement) {
      expect(this.style.scrollMarginTop).toBe('16px')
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
          step={{ label: 'Timeline', route: '/bookings/1', target: '[data-tour="case-timeline"]', caption: 'Caption' }}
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
            step={{ label: 'Target', route: '/chase', target: '[data-tour="target"]', caption: 'A longer caption' }}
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
          step={{ label: 'Timeline', route: '/bookings/1', target: '[data-tour="case-timeline"]', caption: 'Caption' }}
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
          step={{ label: 'Overview', route: '/chase', target: '[data-tour="today-header"]', caption: 'Caption' }}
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
        step={{ label: 'Overview', route: '/chase', target: '[data-tour="absent"]', caption: 'Caption' }}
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
})
