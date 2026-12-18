/** #639: the flow page's Papers card reads the case page's usual papers. Made-up data only. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { SimpleFlowPage } from '@/pages/SimpleFlowPage'
import type { FlowView } from '@/lib/api'
import { BOOKING_ID, PROFILES, calmEvents, mixedEvents, received, scenarioSnapshot } from './pageScenario'

const h = vi.hoisted(() => ({ view: null as unknown, snapshot: null as unknown }))

vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...original,
    fetchSnapshot: vi.fn(async () => h.snapshot),
    fetchFlowView: vi.fn(async () => h.view)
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

const DOCS = [
  ['payslip', 'Payslip'],
  ['epf_statement', 'EPF Statement'],
  ['bank_statement', 'Bank Statement'],
  ['ic_copy', 'IC Copy'],
  ['employment_letter', 'Employment Letter'],
  ['tax_form', 'Tax Form']
] as const

function view(papers: FlowView['papers']): FlowView {
  return {
    card: {
      id: 'papers_missing',
      step: 'papers',
      sentence: 'Some papers are missing.',
      button: null,
      missing: [],
      askWho: null,
      offerIds: [],
      waitingFor: null
    },
    actions: [],
    progressStep: 'papers',
    didThis: [],
    offers: [],
    banks: [],
    papers
  } as FlowView
}

/** The server's list says every paper is on file, so a card that read it would never say Needed or To Send. */
const allOnFile = () => view(DOCS.map(([document, label]) => ({ document, label, onFile: true })))

function open(snapshot: Snapshot, v: FlowView = allOnFile()) {
  h.view = v
  h.snapshot = snapshot
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', PROFILES.loan)
  render(
    <MemoryRouter initialEntries={[`/bookings/${BOOKING_ID}/flow`]}>
      <ThemeProvider>
        <PersonaProvider>
          <SnapshotProvider>
            <Routes>
              <Route path="/bookings/:id/flow" element={<SimpleFlowPage />} />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
  return screen.findByRole('region', { name: 'Papers' })
}

describe('flow page Papers card (#639)', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn(async () => undefined) },
      configurable: true
    })
  })

  it('shows the case page papers, in its order, whatever the flow view lists', async () => {
    const region = await open(scenarioSnapshot(mixedEvents()))
    expect(region.textContent).toContain('2 of 6')
    expect(
      within(region)
        .getAllByRole('listitem')
        .map((row) => row.textContent)
    ).toEqual([
      'EPF StatementNeeded',
      'Bank StatementNeeded',
      'Employment LetterNeeded',
      'Tax FormNeeded',
      'PayslipApex BankTo Send',
      'IC CopyOn File'
    ])
    expect(within(region).queryByRole('button', { name: /^Show/ })).toBeNull()
  })

  it('leaves Copy Message to the Do This Now card when that card already offers it', async () => {
    await open(scenarioSnapshot(mixedEvents()), {
      ...allOnFile(),
      actions: [{ id: 'copy_message', label: 'Copy Message', main: false }]
    } as FlowView)
    const region = screen.getByRole('region', { name: 'Papers' })
    expect(within(region).queryByRole('button', { name: /^Copy Message/ })).toBeNull()
  })

  it('offers Copy Message inside the card while a paper is needed, and it copies', async () => {
    const region = await open(scenarioSnapshot(mixedEvents()))
    fireEvent.click(within(region).getByRole('button', { name: /^Copy Message To Ask / }))
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1))
  })

  it('a cash buyer with no bank shows 1 of 1, the IC copy, and no Copy Message once it is on file', async () => {
    const snapshot = scenarioSnapshot([received('ic_copy')], [])
    snapshot.bookings = snapshot.bookings.map((b) => (b.id === BOOKING_ID ? { ...b, financing: 'cash' } : b))
    const region = await open(snapshot, view([{ document: 'ic_copy', label: 'IC Copy', onFile: true }]))
    expect(region.textContent).toContain('1 of 1')
    fireEvent.click(within(region).getByRole('button', { name: /^Show/ }))
    expect(
      within(region)
        .getAllByRole('listitem')
        .map((row) => row.textContent)
    ).toEqual(['IC CopyOn File'])
    expect(within(region).queryByRole('button', { name: /^Copy Message/ })).toBeNull()
  })

  it('reads 6 of 6 and folds when every paper is in', async () => {
    const region = await open(scenarioSnapshot(calmEvents()))
    expect(region.textContent).toContain('6 of 6')
    expect(within(region).getByRole('button', { name: /^Show/ }).getAttribute('aria-expanded')).toBe('false')
    expect(within(region).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('says Could Not Copy, and does not throw, when the browser has no clipboard', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    const region = await open(scenarioSnapshot(mixedEvents()))
    fireEvent.click(within(region).getByRole('button', { name: /^Copy Message To Ask / }))
    expect(await within(region).findByText(/Could Not Copy/)).toBeTruthy()
    expect(within(region).getByRole('button', { name: /^Copy Message To Ask / })).toBeTruthy()
  })
})
