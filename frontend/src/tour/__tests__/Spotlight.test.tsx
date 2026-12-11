import { act, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Spotlight } from '@/tour/Spotlight'
import { useReducedMotion } from 'framer-motion'

vi.mock('framer-motion', async (importOriginal) => ({
  ...(await importOriginal<typeof import('framer-motion')>()),
  useReducedMotion: vi.fn()
}))

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)

describe('Spotlight', () => {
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
    const panels = [...container.querySelectorAll('[data-tour-veil]')]
    expect(panels).toHaveLength(4)
    for (const panel of panels) {
      expect(panel.className).toContain('backdrop-blur-[3px]')
      expect(panel.className).toContain('bg-black/20')
      expect(panel.className).toContain('dark:bg-black/40')
      expect(panel.className).toContain('pointer-events-none')
      expect(panel.className).not.toContain('border-2')
      expect(panel.className).not.toContain('border-v2-focus')
    }
    expect((panels[0] as HTMLElement).style.height).toBe('92px')
    expect((panels[1] as HTMLElement).style.top).toBe('168px')
    expect((panels[2] as HTMLElement).style.width).toBe('42px')
    expect((panels[3] as HTMLElement).style.left).toBe('258px')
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
