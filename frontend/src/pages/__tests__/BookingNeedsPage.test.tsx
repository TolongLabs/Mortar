/** PR C: one booking, the simple view (/bookings/:id/needs). */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingNeedsPage } from '@/pages/BookingNeedsPage'

const h = vi.hoisted(() => ({
  view: null as unknown,
  fetchFlowView: vi.fn(),
  keyedIntoHims: vi.fn(),
  saveEspaDetails: vi.fn(),
  saveOption: vi.fn(),
  confirmDeposit: vi.fn(),
  uploadDocument: vi.fn(),
  reviewEvent: vi.fn()
}))
vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>()
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  return {
    ...original,
    fetchSnapshot: vi.fn(async () => snapshot),
    fetchFlowView: (...a: unknown[]) => h.fetchFlowView(...a),
    keyedIntoHims: (...a: unknown[]) => h.keyedIntoHims(...a),
    saveEspaDetails: (...a: unknown[]) => h.saveEspaDetails(...a),
    saveOption: (...a: unknown[]) => h.saveOption(...a),
    confirmDeposit: (...a: unknown[]) => h.confirmDeposit(...a),
    uploadDocument: (...a: unknown[]) => h.uploadDocument(...a),
    reviewEvent: (...a: unknown[]) => h.reviewEvent(...a)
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

const GROUPS = {
  buyer: {
    name: 'SAMPLE BUYER',
    phone: '+60 00-0** 0000',
    ic: '000000-**-0000',
    address: null,
    postcode: null,
    city: 'Synville',
    state: 'Synstate',
    country: 'Synland',
    citizenship: 'Syncitizen',
    race: 'Synrace'
  },
  witness: { name: 'Testwitness Syn', ic: null, mobile: '+60 00-0** 4902', email: 'w@example.com' },
  sale: { firstNamedBuyer: 'SAMPLE BUYER', financing: 'loan', priceRm: 750000 },
  unit: { unit: 'B-15-08', project: 'Sample Project' },
  fromProjectRecords: ['spaDate']
}
const view = (
  id: string,
  button: { label: string; action: string } | null,
  extra: Record<string, unknown> = {},
  didCount = 7
) => ({
  card: {
    id,
    step: 'papers',
    sentence: `Sentence of ${id}.`,
    button,
    missing: [],
    askWho: 'Sam',
    offerIds: [],
    waitingFor: null,
    ...((extra.card as object) ?? {})
  },
  actions: button ? [{ id: button.action, label: button.label, main: true }] : [],
  progressStep: 'papers',
  didThis: [
    { at: '2026-12-10T10:00:00+08:00', text: 'Filed the Payslip' },
    { at: '2026-12-09T10:00:00+08:00', text: 'Filed the EPF Statement' },
    { at: '2026-12-08T10:00:00+08:00', text: 'Filed the Bank Statement' }
  ],
  didCount,
  offers: [],
  banks: [],
  papers: [],
  ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'card'))
})

function mount(v: unknown, profile = 'sales-nurul-aina') {
  h.view = v
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', profile)
  return render(
    <MemoryRouter initialEntries={['/bookings/BK-9001/needs']}>
      <ThemeProvider>
        <PersonaProvider>
          <SnapshotProvider>
            <Routes>
              <Route path="/bookings/:id/needs" element={<BookingNeedsPage />} />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}
const mains = () => document.querySelectorAll('[data-flow-main]')

beforeEach(() => {
  for (const f of Object.values(h)) if (typeof f === 'function') (f as ReturnType<typeof vi.fn>).mockReset?.()
  h.fetchFlowView.mockImplementation(async () => h.view)
  for (const f of [h.keyedIntoHims, h.saveEspaDetails, h.saveOption, h.confirmDeposit, h.uploadDocument, h.reviewEvent])
    f.mockResolvedValue({})
})

describe('Mortar needs, one booking', () => {
  it('a yes is answered right here with the flow page call; one coral button; Do It By Hand opens the flow page', async () => {
    mount(view('key_into_hims', { label: 'Keyed Into HIMS', action: 'key_into_hims' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Keyed Into HIMS' }))
    await waitFor(() => expect(h.keyedIntoHims).toHaveBeenCalledWith('BK-9001'))
    expect(mains().length).toBeLessThanOrEqual(1)
    const hand = screen.getByRole('link', { name: 'Do It By Hand' })
    expect(hand.getAttribute('href')).toBe('/bookings/BK-9001/flow')
  })

  it('the heading counts the things: three missing details are three things', async () => {
    mount(
      view(
        'espa_details_missing',
        { label: 'Save eSPA Details', action: 'save_espa_details' },
        {
          card: { missingDetails: ['buyer.address', 'buyer.postcode', 'witness.ic'] },
          espaDetails: { groups: GROUPS, missing: ['buyer.address', 'buyer.postcode', 'witness.ic'] }
        }
      )
    )
    await screen.findByLabelText(/postcode/i)
    expect(screen.getAllByRole('heading', { level: 2 }).some((h) => /\b3\b/.test(h.textContent ?? ''))).toBe(true)
  })

  it('missing eSPA details are typed here and saved with the flow page call, keeping what was already stored', async () => {
    mount(
      view(
        'espa_details_missing',
        { label: 'Save eSPA Details', action: 'save_espa_details' },
        {
          card: { missingDetails: ['buyer.postcode', 'witness.ic'] },
          espaDetails: {
            groups: { ...GROUPS, buyer: { ...GROUPS.buyer, address: '1 Lorong Syntest 9' } },
            missing: ['buyer.postcode', 'witness.ic']
          }
        }
      )
    )
    fireEvent.change(await screen.findByLabelText(/postcode/i), { target: { value: '00456' } })
    fireEvent.click(screen.getByRole('button', { name: /^Save/ }))
    await waitFor(() => expect(h.saveEspaDetails).toHaveBeenCalledTimes(1))
    const [id, body] = h.saveEspaDetails.mock.calls[0]!
    expect(id).toBe('BK-9001')
    expect(body.buyer.postcode).toBe('00456')
    expect(body.buyer.address).toBe('1 Lorong Syntest 9')
    expect(body.buyer.city).toBe('Synville')
    // the masked witness mobile may come back as shown: the server keeps the stored value for a masked form
    expect(body.witness.name).toBe('Testwitness Syn')
  })

  it('a card that needs nothing says so with the card sentence, and still offers Do It By Hand', async () => {
    mount(view('waiting_for_banks', null))
    expect(await screen.findByText('Sentence of waiting_for_banks.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Do It By Hand' }).getAttribute('href')).toBe('/bookings/BK-9001/flow')
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('what Mortar did is one folded line with the whole count, closed until opened', async () => {
    mount(view('key_into_hims', { label: 'Keyed Into HIMS', action: 'key_into_hims' }, {}, 7))
    await screen.findByRole('button', { name: 'Keyed Into HIMS' })
    const folded = document.querySelector('details') as HTMLDetailsElement
    expect(folded).toBeTruthy()
    expect(folded.open).toBe(false)
    expect(folded.querySelector('summary')!.textContent).toMatch(/\b7\b/)
    expect(folded.textContent).toContain('Filed the Payslip')
  })

  it('with nothing done there is no folded line', async () => {
    mount(view('waiting_for_banks', null, { didThis: [] }, 0))
    await screen.findByText('Sentence of waiting_for_banks.')
    expect(document.querySelector('details')).toBeNull()
  })

  it('a booking that is not there says so plainly and links back to Mortar Needs', async () => {
    h.fetchFlowView.mockRejectedValue(new Error('This Booking Is Not Here.'))
    mount(null)
    expect((await screen.findAllByText(/This Booking Is Not Here/)).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: /Mortar Needs/ }).getAttribute('href')).toBe('/needs')
    expect(document.body.textContent).not.toMatch(/\b404\b/)
  })

  it('has no Send button, shows no IC or phone, and a refusal shows the server sentence', async () => {
    h.keyedIntoHims.mockRejectedValueOnce(new Error('Legal Has To Check The eSPA Details First.'))
    mount(view('key_into_hims', { label: 'Keyed Into HIMS', action: 'key_into_hims' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Keyed Into HIMS' }))
    expect(await screen.findByText(/Legal Has To Check/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /\bsend\b/i })).toBeNull()
    expect(document.body.textContent).not.toMatch(/000000-00|\+60 00-000|\b409\b/)
  })

  it('a desk with no action for the card sees nothing needed from it', async () => {
    const forLegal = view('key_into_hims', { label: 'Keyed Into HIMS', action: 'key_into_hims' })
    ;(forLegal as { actions: unknown[] }).actions = []
    mount(forLegal, 'legal-admin')
    await screen.findByText('Sentence of key_into_hims.')
    expect(screen.queryByRole('button', { name: 'Keyed Into HIMS' })).toBeNull()
  })
})
