import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { DEFAULT_PROJECT_SETTINGS } from '@mortar/core'
import { fetchProjectSettings } from '@/lib/api'
import { booking } from '@/pages/__tests__/mockSnapshot'
import { CompareNearbyDialog } from '../CompareNearbyDialog'

vi.mock('@/lib/api', () => ({ fetchProjectSettings: vi.fn(), saveProjectSettings: vi.fn() }))
vi.mock('@/components/ui/toastConfig', () => ({ notify: { success: vi.fn(), error: vi.fn() } }))
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
)

const BOOKING = booking('BK-0101', { project: 'Aster Heights', unit: 'B-15-08', priceRm: 520_000 })

async function open() {
  render(<CompareNearbyDialog booking={BOOKING} />)
  await waitFor(() => expect(fetchProjectSettings).toHaveBeenCalled())
  fireEvent.click(screen.getByRole('button', { name: 'Compare Nearby Projects' }))
  return screen.getByRole('dialog', { name: 'Compare Nearby Projects' })
}

describe('CompareNearbyDialog', () => {
  beforeEach(() => {
    vi.mocked(fetchProjectSettings).mockReset().mockResolvedValue({ settings: DEFAULT_PROJECT_SETTINGS })
  })

  it('shows the booking beside three projects and says the nearest is cheaper', async () => {
    const dialog = await open()
    expect(await within(dialog).findByText('About 950 sq ft')).toBeTruthy()
    expect(within(dialog).getAllByRole('row')).toHaveLength(5)
    expect(within(dialog).getByText(/^Meranti Row is about RM 19 less per sq ft/)).toBeTruthy()
    expect(within(dialog).getByText('Simulated projects')).toBeTruthy()
  })

  it('shows prices without a size when Settings cannot be read', async () => {
    vi.mocked(fetchProjectSettings).mockRejectedValue(new Error('offline'))
    const dialog = await open()
    expect(within(dialog).getByText(/^Meranti Row is RM 55,000 less in total/)).toBeTruthy()
    expect(within(dialog).queryByText(/^About/)).toBeNull()
  })

  it('opens the data note on a press and on keyboard focus', async () => {
    const dialog = await open()
    expect(screen.queryByRole('tooltip')).toBeNull()
    const info = within(dialog).getByRole('button', { name: 'Where This Data Comes From' })
    fireEvent.pointerDown(info)
    fireEvent.click(info)
    expect((await screen.findByRole('tooltip')).textContent).toContain('Made-up projects for this demo.')
    fireEvent.blur(info)
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull())
    fireEvent.focus(info)
    expect(await screen.findByRole('tooltip')).toBeTruthy()
  })

  it('copies the message in the language on screen', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    const writeText = vi.fn<(text: string) => Promise<void>>(async () => {})
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      const dialog = await open()
      await within(dialog).findByText('About 950 sq ft')
      fireEvent.click(within(dialog).getByRole('button', { name: 'Copy Message' }))
      fireEvent.click(within(dialog).getByRole('button', { name: 'Bahasa Malaysia' }))
      fireEvent.click(within(dialog).getByRole('button', { name: 'Copy Message' }))
      const [english, malay] = writeText.mock.calls.map(([text]) => text)
      expect(english).toMatch(/^Hi Raymond, .*Meranti Row is about RM 19 less per sq ft.* call/)
      expect(malay).toMatch(/^Hai Raymond, .*Meranti Row lebih murah kira-kira RM 19/)
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original)
      else Reflect.deleteProperty(navigator, 'clipboard')
    }
  })
})
