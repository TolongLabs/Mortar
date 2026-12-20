/** PR C: Mortar Needs (/needs): one row per thing a person may answer, in the row only for a yes and the deposit amount. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { NeedsPage } from '@/pages/NeedsPage'

const h = vi.hoisted(() => ({
  needs: null as unknown,
  fetchNeeds: vi.fn(),
  fetchFlowView: vi.fn(),
  keyedIntoHims: vi.fn(),
  buyerReady: vi.fn(),
  confirmDeposit: vi.fn(),
  saveOption: vi.fn(),
  saveEspaDetails: vi.fn(),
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
    fetchNeeds: (...a: unknown[]) => h.fetchNeeds(...a),
    fetchFlowView: (...a: unknown[]) => h.fetchFlowView(...a),
    keyedIntoHims: (...a: unknown[]) => h.keyedIntoHims(...a),
    buyerReady: (...a: unknown[]) => h.buyerReady(...a),
    confirmDeposit: (...a: unknown[]) => h.confirmDeposit(...a),
    saveOption: (...a: unknown[]) => h.saveOption(...a),
    saveEspaDetails: (...a: unknown[]) => h.saveEspaDetails(...a),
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

type Action = { id: string; label: string; main: boolean }
const entry = (
  bookingId: string,
  cardId: string,
  button: { label: string; action: string } | null,
  extra: {
    actions?: Action[]
    option?: { paidSen: number | null; limitSen: number }
    missing?: string[]
    sentence?: string
  } = {}
) => ({
  bookingId,
  buyerFirstName: `Buyer${bookingId.slice(-1)}`,
  unit: `U-0${bookingId.slice(-1)}`,
  card: {
    id: cardId,
    step: 'papers',
    sentence: extra.sentence ?? `Sentence of ${bookingId}.`,
    button,
    missing: [],
    askWho: null,
    offerIds: [],
    waitingFor: null,
    ...(extra.missing ? { missingDetails: extra.missing } : {})
  },
  actions: extra.actions ?? (button ? [{ id: button.action, label: button.label, main: true }] : []),
  espaMissing: extra.missing ?? [],
  ...(extra.option ? { option: extra.option } : {})
})
const KEY = entry('BK-9001', 'key_into_hims', { label: 'Keyed Into HIMS', action: 'key_into_hims' })
const READY = entry('BK-9007', 'buyer_not_ready', { label: 'Buyer Has Set It Up', action: 'buyer_ready' })
const DEPOSIT = entry(
  'BK-9002',
  'option_waiting',
  { label: 'Confirm Deposit Received', action: 'confirm_deposit' },
  {
    option: { paidSen: 1_200_000, limitSen: 2_500_000 }
  }
)
const AMOUNT = entry(
  'BK-9003',
  'option_needs_amount',
  { label: 'Enter Amount By Hand', action: 'record_option' },
  {
    option: { paidSen: null, limitSen: 2_500_000 }
  }
)
const PAPERS = entry('BK-9004', 'papers_missing', { label: 'Choose Files', action: 'drop_papers' })
const DETAILS = entry(
  'BK-9005',
  'espa_details_missing',
  { label: 'Save eSPA Details', action: 'save_espa_details' },
  {
    missing: ['buyer.postcode', 'witness.ic']
  }
)
const REVIEW = entry('BK-9006', 'spa_review', { label: 'Approve eSPA Details', action: 'review_spa' })

function mount(bookings: unknown[], nothingCount = 0, profile = 'sales-nurul-aina') {
  h.needs = { bookings, nothingCount }
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', profile)
  return render(
    <MemoryRouter initialEntries={['/needs']}>
      <ThemeProvider>
        <PersonaProvider>
          <SnapshotProvider>
            <Routes>
              <Route path="/needs" element={<NeedsPage />} />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}
const rowOf = async (text: string) => {
  const li = (await screen.findAllByText(text))[0]!.closest('li')
  expect(li).toBeTruthy()
  return within(li as HTMLElement)
}

beforeEach(() => {
  for (const f of Object.values(h)) if (typeof f === 'function') (f as ReturnType<typeof vi.fn>).mockReset?.()
  h.fetchNeeds.mockImplementation(async () => h.needs)
  h.fetchFlowView.mockImplementation(async () => ({ option: { id: 'OPT-9', paidSen: 1_200_000 } }))
  for (const f of [
    h.keyedIntoHims,
    h.buyerReady,
    h.confirmDeposit,
    h.saveOption,
    h.saveEspaDetails,
    h.uploadDocument,
    h.reviewEvent
  ])
    f.mockResolvedValue({})
})

describe('Mortar Needs, all bookings', () => {
  it('shows one row for each need, with the buyer, the booking and the card sentence', async () => {
    mount([KEY, DEPOSIT, PAPERS, REVIEW])
    for (const e of [KEY, DEPOSIT, PAPERS, REVIEW]) {
      const row = await rowOf(e.card.sentence)
      expect(row.getByText(e.buyerFirstName)).toBeTruthy()
      expect(row.getByText(new RegExp(`${e.bookingId} ·`))).toBeTruthy()
    }
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(4)
  })

  it('a yes is answered in its row with the flow page call, once', async () => {
    mount([KEY, READY])
    fireEvent.click((await rowOf(KEY.card.sentence)).getByRole('button', { name: 'Keyed Into HIMS' }))
    await waitFor(() => expect(h.keyedIntoHims).toHaveBeenCalledWith('BK-9001'))
    expect(h.keyedIntoHims).toHaveBeenCalledTimes(1)
    fireEvent.click((await rowOf(READY.card.sentence)).getByRole('button', { name: 'Buyer Has Set It Up' }))
    await waitFor(() => expect(h.buyerReady).toHaveBeenCalledWith('BK-9007'))
  })

  it('the deposit yes confirms the deposit it read fresh from the booking (the list carries no record id)', async () => {
    mount([DEPOSIT])
    fireEvent.click((await rowOf(DEPOSIT.card.sentence)).getByRole('button', { name: 'Confirm Deposit Received' }))
    await waitFor(() => expect(h.confirmDeposit).toHaveBeenCalledTimes(1))
    expect(h.fetchFlowView).toHaveBeenCalledWith('BK-9002')
    expect(h.confirmDeposit.mock.calls[0]).toEqual(['BK-9002', { optionId: 'OPT-9', paidSen: 1_200_000 }])
  })

  it('the deposit is not confirmed when the booking now shows another amount than the row did', async () => {
    h.fetchFlowView.mockImplementation(async () => ({ option: { id: 'OPT-9', paidSen: 1_300_000 } }))
    mount([DEPOSIT])
    fireEvent.click((await rowOf(DEPOSIT.card.sentence)).getByRole('button', { name: 'Confirm Deposit Received' }))
    await waitFor(() => expect(h.fetchFlowView).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 50))
    expect(h.confirmDeposit).not.toHaveBeenCalled()
  })

  it('the deposit amount is typed in the row in ringgit and sent as whole sen', async () => {
    mount([AMOUNT])
    const row = await rowOf(AMOUNT.card.sentence)
    fireEvent.change(row.getByRole('textbox'), { target: { value: '12,000.50' } })
    fireEvent.click(row.getByRole('button', { name: /^Save/ }))
    await waitFor(() => expect(h.saveOption).toHaveBeenCalledTimes(1))
    expect(h.saveOption.mock.calls[0]).toEqual(['BK-9003', { paidSen: 1_200_050 }])
  })

  it('a bad amount sends nothing', async () => {
    mount([AMOUNT])
    const row = await rowOf(AMOUNT.card.sentence)
    for (const typed of ['0', 'abc', '']) {
      fireEvent.change(row.getByRole('textbox'), { target: { value: typed } })
      fireEvent.click(row.getByRole('button', { name: /^Save/ }))
    }
    await new Promise((r) => setTimeout(r, 50))
    expect(h.saveOption).not.toHaveBeenCalled()
  })

  it('papers and eSPA details are not answered in the row: each links to the booking needs page', async () => {
    mount([PAPERS, DETAILS])
    for (const e of [PAPERS, DETAILS]) {
      const row = await rowOf(e.card.sentence)
      expect(row.queryByRole('textbox')).toBeNull()
      expect(row.queryByRole('button')).toBeNull()
      const links = row.getAllByRole('link').map((a) => a.getAttribute('href'))
      expect(links).toContain(`/bookings/${e.bookingId}/needs`)
    }
    expect(document.querySelector('input[type="file"]')).toBeNull()
    expect(h.uploadDocument).not.toHaveBeenCalled()
  })

  it('a need that needs a screen (Legal reviewing the details) opens the flow page', async () => {
    mount([REVIEW], 0, 'legal-admin')
    const row = await rowOf(REVIEW.card.sentence)
    expect(row.getAllByRole('link').map((a) => a.getAttribute('href'))).toContain('/bookings/BK-9006/flow')
    expect(row.queryByRole('button')).toBeNull()
  })

  it('a need the person has no action for is not a row (the list is for what they may do)', async () => {
    const forLegal = entry(
      'BK-9001',
      'key_into_hims',
      { label: 'Keyed Into HIMS', action: 'key_into_hims' },
      { actions: [] }
    )
    mount([forLegal, REVIEW], 0, 'legal-admin')
    await screen.findByText(REVIEW.card.sentence)
    expect(screen.queryByText(forLegal.card.sentence)).toBeNull()
  })

  it('counts the bookings that need nothing instead of listing them', async () => {
    mount([KEY], 12)
    await screen.findByText(KEY.card.sentence)
    expect(document.body.textContent).toMatch(/12\b[^.]*nothing/i)
  })

  it('with nothing to answer there are no rows, a plain empty state, and still the count', async () => {
    mount([], 3)
    await screen.findByText(/3\b[^.]*nothing/i)
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('the Buyer and Witness eSPA groups of one booking are one row, not two', async () => {
    const both = entry(
      'BK-9005',
      'espa_details_missing',
      { label: 'Save eSPA Details', action: 'save_espa_details' },
      {
        missing: ['buyer.postcode', 'witness.ic']
      }
    )
    mount([both])
    await screen.findAllByText(both.card.sentence)
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
  })

  it('two bookings with a need each give two rows', async () => {
    mount([KEY, READY])
    await screen.findByText(KEY.card.sentence)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('reloads the list after an answer, and a refusal shows the server sentence with no status code', async () => {
    h.keyedIntoHims.mockRejectedValueOnce(new Error('Legal Has To Check The eSPA Details First.'))
    mount([KEY])
    fireEvent.click((await rowOf(KEY.card.sentence)).getByRole('button', { name: 'Keyed Into HIMS' }))
    expect(await screen.findByText(/Legal Has To Check/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\b409\b/)
    await waitFor(() => expect(h.fetchNeeds.mock.calls.length).toBeGreaterThanOrEqual(2))
  })

  it('has no Send button and no Send Nudge: Mortar sends nothing', async () => {
    mount([KEY, READY, DEPOSIT, AMOUNT, PAPERS, DETAILS, REVIEW], 4)
    await screen.findByText(KEY.card.sentence)
    expect(screen.queryByRole('button', { name: /\bsend\b/i })).toBeNull()
    expect(screen.queryByRole('link', { name: /\bsend\b/i })).toBeNull()
    expect(document.body.textContent).not.toMatch(/Send Nudge/i)
  })

  it('never shows an IC number or a phone number', async () => {
    mount([KEY, DEPOSIT], 1)
    await screen.findByText(KEY.card.sentence)
    expect(document.body.textContent).not.toMatch(/000000-00|\+60 00-000/)
  })
})
