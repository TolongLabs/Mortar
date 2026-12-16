/** Follow-ups to T7: a link followed while the page is open, and the Next Step card's markup. */
import { describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import type { CaseEvent } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import { BOOKING_ID, PROFILES, mixedEvents, readingEvent, scenarioSnapshot, type ProfileKey } from './pageScenario'

const state = vi.hoisted(() => ({ snapshot: null as unknown }))

vi.mock('@/lib/api', async () => {
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  return {
    fetchSnapshot: vi.fn(async () => state.snapshot),
    fetchSignals: vi.fn(async () => fixture.SIGNALS_9001),
    fetchPlaybooks: vi.fn(async () => fixture.RANKING_9001),
    fetchBookingDocuments: vi.fn(async () => ({ documents: [] })),
    fetchRenovationPackages: vi.fn(async () => []),
    reviewEvent: vi.fn(async () => ({})),
    extractMessage: vi.fn(async () => ({})),
    postMessage: vi.fn(),
    postEvent: vi.fn(async () => ({})),
    postApplication: vi.fn(async () => ({})),
    postTask: vi.fn(async () => ({})),
    updateTask: vi.fn(async () => ({}))
  }
})
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))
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
vi.setConfig({ testTimeout: 40_000 })
configure({ asyncUtilTimeout: 10_000 })

/** Stands in for a link elsewhere in the app: it moves the router without remounting the page. */
function Jump({ to }: { to: string }) {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(to)}>
      Go {to.split('?')[1]}
    </button>
  )
}

async function open(profile: ProfileKey, events: CaseEvent[], links: string[] = []) {
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', PROFILES[profile])
  state.snapshot = scenarioSnapshot(events)
  render(
    <MemoryRouter initialEntries={[`/bookings/${BOOKING_ID}`]}>
      <ThemeProvider>
        <PersonaProvider>
          <SnapshotProvider>
            {links.map((to) => (
              <Jump key={to} to={to} />
            ))}
            <Routes>
              <Route path="/bookings/:id" element={<BookingDetailPage />} />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
  await screen.findByText('Next Step')
}
const fold = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })

describe('a link followed while the booking page is open', () => {
  const messages = `/bookings/${BOOKING_ID}?view=messages`
  const tasks = `/bookings/${BOOKING_ID}?view=tasks`

  it('?view=messages opens Timeline on the same page', async () => {
    await open('loan', mixedEvents(), [messages])
    expect(fold('Timeline').getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Go view=messages' }))
    await waitFor(() => expect(fold('Timeline').getAttribute('aria-expanded')).toBe('true'))
    expect(fold('Case Facts').getAttribute('aria-expanded')).toBe('false')
  })

  it('?view=tasks opens Case Facts and the task inside it on the same page', async () => {
    await open('loan', mixedEvents(), [tasks])
    expect(fold('Case Facts').getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Go view=tasks' }))
    await waitFor(() => expect(fold('Case Facts').getAttribute('aria-expanded')).toBe('true'))
    expect(await screen.findByText('Request Latest Three Months Payslips From Buyer')).toBeTruthy()
    expect(fold('Timeline').getAttribute('aria-expanded')).toBe('false')
  })

  it('one link after the other opens each fold, and a fold the person closed stays closed until the link changes', async () => {
    await open('loan', mixedEvents(), [messages, tasks])
    fireEvent.click(screen.getByRole('button', { name: 'Go view=messages' }))
    await waitFor(() => expect(fold('Timeline').getAttribute('aria-expanded')).toBe('true'))
    fireEvent.click(fold('Timeline'))
    expect(fold('Timeline').getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(screen.getByRole('button', { name: 'Go view=tasks' }))
    await waitFor(() => expect(fold('Case Facts').getAttribute('aria-expanded')).toBe('true'))
    expect(fold('Timeline').getAttribute('aria-expanded')).toBe('false')
  })
})

describe('the Next Step card markup', () => {
  it.each(['manager', 'sales', 'loan', 'legal'] as const)(
    '%s: the chips list is not inside a definition list',
    async (who) => {
      await open(who, [...mixedEvents(), readingEvent()])
      const card = screen.getByRole('region', { name: 'Case Next Step' })
      expect(within(card).getByText(/1 Reading To Review/)).toBeTruthy()
      const chips = within(card)
        .getByText(/1 Reading To Review/)
        .closest('ul')
      expect(chips, 'the chips are a list').toBeTruthy()
      expect(chips!.closest('dl'), 'the chips list sits in a dl').toBeNull()
      for (const dl of card.querySelectorAll('dl')) {
        // A dl holds only dt and dd (inside optional div groups): never a list.
        expect(dl.querySelector('ul, ol, li'), 'a list inside a dl').toBeNull()
      }
    }
  )
})
