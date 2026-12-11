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
})
