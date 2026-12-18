/** #639: the flow page's Papers fold. The server's view.papers drives it. Made-up data only. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { SimpleFlowPage } from '@/pages/SimpleFlowPage'
import type { FlowView } from '@/lib/api'

const h = vi.hoisted(() => ({ view: null as unknown }))

vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>()
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  const booking = snapshot.bookings.find((b) => b.id === 'BK-9001')!
  booking.buyer = { ...booking.buyer, name: 'SAMPLE BUYER', ic: '000000-00-XXXX', phone: '+60 00-000 XXXX' }
  return { ...original, fetchSnapshot: vi.fn(async () => snapshot), fetchFlowView: vi.fn(async () => h.view) }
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

function open(v: FlowView) {
  h.view = v
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', 'loan-tan-mei-ling')
  render(
    <MemoryRouter initialEntries={['/bookings/BK-9001/flow']}>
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

  it('stays open with the count while a paper is needed', async () => {
    const region = await open(
      view(DOCS.map(([document, label]) => ({ document, label, onFile: !['payslip', 'tax_form'].includes(document) })))
    )
    expect(region.textContent).toContain('4 of 6')
    expect(within(region).getAllByRole('listitem')).toHaveLength(6)
    expect(within(region).getAllByText('Needed')).toHaveLength(2)
    expect(within(region).queryByRole('button', { name: /^Show/ })).toBeNull()
  })

  it('offers Copy Message inside the card while a paper is needed, and it copies', async () => {
    const region = await open(
      view(DOCS.map(([document, label]) => ({ document, label, onFile: document !== 'payslip' })))
    )
    const copy = within(region).getByRole('button', { name: /^Copy Message To Ask SAMPLE BUYER/ })
    fireEvent.click(copy)
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1))
  })

  it('a cash buyer shows 1 of 1 and no Copy Message when the paper is on file', async () => {
    const region = await open(view([{ document: 'ic_copy', label: 'IC Copy', onFile: true }]))
    expect(region.textContent).toContain('1 of 1')
    fireEvent.click(within(region).getByRole('button', { name: /^Show/ }))
    expect(within(region).getAllByRole('listitem')).toHaveLength(1)
    expect(within(region).queryByRole('button', { name: /^Copy Message/ })).toBeNull()
  })

  it('reads 6 of 6 and folds when every paper is in', async () => {
    const region = await open(view(DOCS.map(([document, label]) => ({ document, label, onFile: true }))))
    expect(region.textContent).toContain('6 of 6')
    expect(within(region).getByRole('button', { name: /^Show/ }).getAttribute('aria-expanded')).toBe('false')
    expect(within(region).queryAllByRole('listitem')).toHaveLength(0)
  })

  it('says Could Not Copy, and does not throw, when the browser has no clipboard', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    const region = await open(
      view(DOCS.map(([document, label]) => ({ document, label, onFile: document !== 'payslip' })))
    )
    fireEvent.click(within(region).getByRole('button', { name: /^Copy Message To Ask SAMPLE BUYER/ }))
    expect(await within(region).findByText(/Could Not Copy/)).toBeTruthy()
    expect(within(region).getByRole('button', { name: /^Copy Message To Ask SAMPLE BUYER/ })).toBeTruthy()
  })
})
