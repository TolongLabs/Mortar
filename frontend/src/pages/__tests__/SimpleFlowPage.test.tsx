/** The booking page's flow cards, reached from the old Simple View address. The server decides card and actions (contracts/FROZEN.md); the page draws them. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { bankDraft, REFERENCE_DATE, type FlowCard, type FlowOffer } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { BookingDetailPage } from '@/pages/BookingDetailPage'
import type { FlowView } from '@/lib/api'

const h = vi.hoisted(() => ({
  view: null as unknown,
  fetchFlowView: vi.fn(),
  saveFlowDrafts: vi.fn(),
  markFlowSent: vi.fn(),
  editFlowOffer: vi.fn(),
  decideFlow: vi.fn(),
  reviewFlowSpa: vi.fn(),
  resendFlowSpa: vi.fn(),
  setFlowSigningDate: vi.fn(),
  uploadDocument: vi.fn(),
  postEvent: vi.fn(),
  reviewEvent: vi.fn()
}))

vi.mock('@/lib/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/lib/api')>()
  const fixture = await import('@/components/bookings/__tests__/snapshotFixture')
  const snapshot = fixture.buildSnapshot()
  const booking = snapshot.bookings.find((b) => b.id === 'BK-9001')!
  booking.buyer = { ...booking.buyer, name: 'SAMPLE BUYER', ic: '000000-00-XXXX', phone: '+60 00-000 XXXX' }
  // A reading that waits for a check comes before the flow's card (BookingDetailPage.inlineReview), so none waits here.
  snapshot.events = snapshot.events.filter((e) => e.id !== fixture.PROPOSAL_9001.id)
  snapshot.extractions = []
  // The waiting proposal the signed-SPA confirmation must go through (decision 0042).
  snapshot.events.push({
    ...fixture.PROPOSAL_9001,
    id: 'EV-9001-SIGNED',
    track: 'legal',
    kind: 'spa_signed',
    applicationId: null,
    document: null,
    messageId: null
  } as never)
  return {
    ...original,
    fetchSnapshot: vi.fn(async () => snapshot),
    fetchFlowView: (...a: unknown[]) => (h.fetchFlowView as (...x: unknown[]) => unknown)(...a),
    saveFlowDrafts: (...a: unknown[]) => h.saveFlowDrafts(...a),
    markFlowSent: (...a: unknown[]) => h.markFlowSent(...a),
    editFlowOffer: (...a: unknown[]) => h.editFlowOffer(...a),
    decideFlow: (...a: unknown[]) => h.decideFlow(...a),
    reviewFlowSpa: (...a: unknown[]) => h.reviewFlowSpa(...a),
    resendFlowSpa: (...a: unknown[]) => h.resendFlowSpa(...a),
    setFlowSigningDate: (...a: unknown[]) => h.setFlowSigningDate(...a),
    uploadDocument: (...a: unknown[]) => h.uploadDocument(...a),
    postEvent: (...a: unknown[]) => h.postEvent(...a),
    reviewEvent: (...a: unknown[]) => h.reviewEvent(...a)
  }
})
// The wording of the email and the message is T1's (core tests); here the page only has to use them.
vi.mock('@mortar/core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mortar/core')>()),
  missingMessage: vi.fn((_b: unknown, docs: string[]) => `Please send: ${docs.join(', ')}`),
  bankDraft: vi.fn((i: { booking: { buyer: { name: string } }; bank: string; papers?: string[] }) => ({
    to: '',
    subject: `Housing loan application: ${i.booking.buyer.name}, ${i.bank}`,
    body: `Dear banker, ${i.booking.buyer.name} applies.`,
    attachments: (i.papers ?? []).map((name) => `${name}.pdf`)
  }))
}))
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

type Id = FlowCard['id']
const DOCS = [
  ['payslip', 'Payslip'],
  ['epf_statement', 'EPF Statement'],
  ['bank_statement', 'Bank Statement'],
  ['ic_copy', 'IC Copy'],
  ['employment_letter', 'Employment Letter'],
  ['tax_form', 'Tax Form']
] as const
const BANKS = [
  { bank: 'Crestline Bank', banker: 'Kelvin Teo', status: 'Not submitted' },
  { bank: 'Nusantara Bank', banker: 'Siti Rahman', status: 'Not submitted' },
  { bank: 'Apex Bank', banker: 'Daniel Lim', status: 'Not submitted' }
]
const offer = (over: Partial<FlowOffer> = {}): FlowOffer => ({
  id: 'OF-1',
  bank: 'Crestline Bank',
  amountRm: 468000,
  ratePct: 4.1,
  monthlyRm: 2100,
  acceptBy: '2026-12-31',
  nameUnit: 'match',
  documentId: null,
  aiRead: [],
  source: 'upload',
  receivedAt: '2026-12-10T10:00:00+08:00',
  ...over
})

type Act = FlowView['actions'][number]
function build(
  id: Id,
  over: Partial<FlowView> & {
    sentence?: string
    step?: FlowView['progressStep']
    main?: Act | null
    others?: Act[]
    offerIds?: string[]
    missing?: FlowCard['missing']
  } = {}
): FlowView {
  const main = over.main === undefined ? null : over.main
  const actions = [...(main ? [main] : []), ...(over.others ?? [])]
  return {
    card: {
      id,
      step: over.step ?? 'papers',
      sentence: over.sentence ?? `Sentence for ${id}.`,
      button: main ? { label: main.label, action: main.id as never } : null,
      missing: over.missing ?? [],
      askWho: null,
      offerIds: over.offerIds ?? [],
      waitingFor: null
    },
    actions,
    progressStep: over.step ?? 'papers',
    didThis: over.didThis ?? [],
    offers: over.offers ?? [],
    banks: over.banks ?? [],
    papers: over.papers ?? DOCS.map(([document, label]) => ({ document, label, onFile: true, hasFile: true })),
    spaDraft: over.spaDraft
  }
}
const M = (id: Act['id'], label: string): Act => ({ id, label, main: true })
const Q = (id: Act['id'], label: string): Act => ({ id, label, main: false })

// One view per card id the contract lists, each with the server's own sentence and actions.
const STATES: Record<Id, FlowView> = {
  papers_missing: build('papers_missing', {
    sentence: '2 papers are missing: Payslip and Tax Form. Ask SAMPLE BUYER, then drop them here.',
    missing: [
      { document: 'payslip', label: 'Payslip' },
      { document: 'tax_form', label: 'Tax Form' }
    ],
    main: M('drop_papers', 'Choose Files'),
    others: [Q('copy_message', 'Copy Message')]
  }),
  ready_to_submit: build('ready_to_submit', {
    sentence: 'All 6 papers are in. Submit to the banks?',
    banks: BANKS,
    main: M('review_drafts', 'Submit To Banks'),
    others: [Q('download_papers', 'Check The Papers')]
  }),
  drafts_saved: build('drafts_saved', {
    step: 'banks',
    banks: BANKS,
    sentence: '3 drafts are saved. Press Send in your mail app, then mark them sent.',
    main: M('mark_sent', 'Mark As Sent')
  }),
  waiting_for_banks: build('waiting_for_banks', {
    step: 'banks',
    banks: BANKS.map((b) => ({ ...b, status: 'Deciding' })),
    sentence: 'Nothing to do. 3 banks are deciding.'
  }),
  bank_wants_more: build('bank_wants_more', {
    step: 'banks',
    banks: BANKS,
    main: M('send_more_papers', 'Choose File'),
    others: [Q('copy_message', 'Copy Message')]
  }),
  bank_slow: build('bank_slow', { step: 'banks', banks: BANKS, main: M('call_banker', 'Record The Call') }),
  offer_unclear: build('offer_unclear', {
    step: 'offer',
    offers: [offer({ bank: '' })],
    offerIds: ['OF-1'],
    main: M('edit_offer', 'Pick The Bank'),
    others: [Q('edit_offer', 'Edit The Offer')]
  }),
  offer_ready: build('offer_ready', {
    step: 'offer',
    offers: [offer()],
    offerIds: ['OF-1'],
    main: M('decide_offer', 'SAMPLE BUYER Says Yes'),
    others: [
      Q('wait', 'SAMPLE BUYER Wants To Wait For All Offers'),
      Q('better_rate', 'Ask For A Better Rate'),
      Q('says_no', 'SAMPLE BUYER Says No'),
      Q('edit_offer', 'Edit')
    ]
  }),
  waiting_for_all_offers: build('waiting_for_all_offers', {
    step: 'offer',
    sentence: 'Nothing to do. Mortar will remind you on Thu 24 Dec.'
  }),
  wait_ask_again: build('wait_ask_again', {
    step: 'offer',
    offers: [offer(), offer({ id: 'OF-2', bank: 'Nusantara Bank' })],
    offerIds: ['OF-1', 'OF-2'],
    main: M('decide_offer', 'SAMPLE Says Yes'),
    others: [Q('wait', 'Keep Waiting')]
  }),
  pick_wait_date: build('pick_wait_date', { step: 'offer', main: M('pick_wait_date', 'Set The Reminder') }),
  all_answered: build('all_answered', {
    step: 'offer',
    offers: [offer(), offer({ id: 'OF-2', bank: 'Nusantara Bank' })],
    offerIds: ['OF-1', 'OF-2'],
    main: M('pick_bank', 'SAMPLE BUYER Takes This Offer')
  }),
  better_rate_waiting: build('better_rate_waiting', {
    step: 'offer',
    offers: [offer()],
    offerIds: ['OF-1'],
    main: M('decide_offer', 'Accept This Offer')
  }),
  says_no_manager: build('says_no_manager', { step: 'client_yes', main: M('release_or_keep', 'Release The Unit') }),
  says_no_waiting: build('says_no_waiting', { step: 'client_yes', sentence: 'Waiting for the Manager.' }),
  all_rejected: build('all_rejected', { step: 'banks', main: M('review_financing', 'Hold A Financing Review') }),
  spa_review: build('spa_review', {
    step: 'spa_draft',
    spaDraft: {
      fields: {
        bookingId: 'BK-9001',
        buyerName: 'SAMPLE BUYER',
        unit: 'B-15-08',
        priceRm: 750000,
        bank: 'Crestline Bank',
        loanAmountRm: 468000
      },
      problems: [],
      accepted: { nameUnit: 'match', documentId: null }
    },
    main: M('review_spa', 'Approve Draft'),
    others: [Q('send_back', 'Send Back')]
  }),
  spa_with_legal: build('spa_with_legal', { step: 'spa_draft', sentence: 'The SPA draft is with Legal.' }),
  sent_back: build('sent_back', { step: 'spa_draft', main: M('resend_to_legal', 'Resend To Legal') }),
  pick_signing_date: build('pick_signing_date', { step: 'signing_date', main: M('pick_signing_date', 'Confirm Date') }),
  awaiting_signed_spa: build('awaiting_signed_spa', { step: 'signed', main: M('drop_signed_spa', 'Choose File') }),
  confirm_signed: build('confirm_signed', { step: 'signed', main: M('confirm_signed', 'Yes, It Is Signed') }),
  signed: build('signed', { step: 'signed', sentence: 'Done. The SPA is signed.' }),
  closed: build('closed', { step: 'papers', sentence: 'This booking is closed.' }),
  check_case: build('check_case', { step: 'papers', main: M('open_case', 'Open The Booking') })
}

function Search() {
  return <output data-testid="search">{useLocation().search}</output>
}

function mount(view: FlowView, profile = 'loan-tan-mei-ling', search = '') {
  h.view = view
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', profile)
  return render(
    <MemoryRouter initialEntries={[`/bookings/BK-9001/flow${search}`]}>
      <ThemeProvider>
        <PersonaProvider>
          <SnapshotProvider>
            <Routes>
              <Route
                path="/bookings/:id/flow"
                element={
                  <>
                    <BookingDetailPage />
                    <Search />
                  </>
                }
              />
            </Routes>
          </SnapshotProvider>
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
}

beforeEach(() => {
  for (const f of Object.values(h)) if (typeof f === 'function') (f as ReturnType<typeof vi.fn>).mockReset?.()
  h.fetchFlowView.mockImplementation(async () => h.view)
  h.saveFlowDrafts.mockImplementation(async (_id: string, banks: { bank: string }[]) => ({
    drafts: banks.map((b) => ({ bank: b.bank, to: '', subject: 's', body: 'b', attachments: [] }))
  }))
  for (const f of [
    h.markFlowSent,
    h.editFlowOffer,
    h.decideFlow,
    h.reviewFlowSpa,
    h.resendFlowSpa,
    h.setFlowSigningDate,
    h.uploadDocument,
    h.postEvent,
    h.reviewEvent
  ])
    f.mockResolvedValue({})
})

const user = {
  click: async (el: Element) => {
    fireEvent.click(el)
  },
  type: async (el: Element, text: string) => {
    fireEvent.change(el, { target: { value: text } })
  }
}
const card = async () => within(await screen.findByTestId('flow-card'))
/** The emails open over the page. */
const emailScreen = async () => within(await screen.findByRole('dialog'))
const mains = () => document.querySelectorAll('[data-flow-main]')

/** The plain headline of each state. The four that only wait give way to the plain instruction when there is one. */
const HEADLINES = {
  papers_missing: 'Ask SAMPLE For 2 Papers',
  ready_to_submit: 'Send The Papers To The Banks',
  drafts_saved: 'Send The Drafts, Then Mark Them Sent',
  bank_wants_more: 'Send What The Bank Asked For',
  offer_unclear: 'Which Bank Sent This Offer?',
  offer_ready: 'Does SAMPLE Want This Offer?',
  wait_ask_again: 'Ask SAMPLE About The Offer',
  pick_wait_date: 'Pick A Day To Ask Again',
  all_answered: 'Which Offer Does SAMPLE Choose?',
  better_rate_waiting: 'Waiting For A Better Rate',
  waiting_for_all_offers: 'Nothing To Do Today',
  says_no_manager: 'Release The Unit Or Keep Trying?',
  says_no_waiting: 'Waiting For The Manager',
  spa_review: 'Check The eSPA Details',
  spa_with_legal: 'Legal Is Checking The eSPA Details',
  sent_back: 'Fix The eSPA Details',
  pick_signing_date: 'Pick The Signing Date',
  awaiting_signed_spa: 'Waiting For The Signed SPA',
  confirm_signed: 'Check The Signed SPA',
  signed: 'The SPA Is Signed',
  closed: 'This Booking Is Closed'
}
const WAITING: Id[] = ['waiting_for_banks', 'bank_slow', 'all_rejected', 'check_case']

describe('AC1: one card, at most one main button, at every state', () => {
  it.each(WAITING)('%s gives way to the plain instruction, with one coral button at most', async (id) => {
    mount(STATES[id])
    const step = within(await screen.findByRole('region', { name: 'Do This Now' }))
    expect(await step.findByRole('button', { name: 'Record The Answer' })).toBeTruthy()
    expect(screen.queryByTestId('flow-card')).toBeNull()
    expect(document.querySelectorAll('.bg-v2-accent').length).toBeLessThanOrEqual(1)
  })

  it.each(Object.keys(HEADLINES) as (keyof typeof HEADLINES)[])(
    '%s shows one card and at most one coral button',
    async (id) => {
      const view = STATES[id]
      mount(view)
      await screen.findByTestId('flow-card')
      expect(screen.getAllByTestId('flow-card')).toHaveLength(1)
      expect(document.querySelectorAll('[data-flow-main]').length).toBe(view.actions.some((a) => a.main) ? 1 : 0)
      // The coral Accent variant itself, with or without the test hook: never more than one on the page.
      const coral = [...document.querySelectorAll('button, a')].filter((el) =>
        /(^|\s)bg-v2-accent(\s|$)/.test(el.className)
      )
      expect(coral.length).toBeLessThanOrEqual(1)
      expect(screen.getByText(HEADLINES[id])).toBeTruthy()
      expect(document.querySelectorAll('[aria-current="step"]')).toHaveLength(1)
    }
  )

  it('draws only one coral button even if the server marks two as main', async () => {
    const view = build('offer_ready', {
      step: 'offer',
      offers: [offer()],
      offerIds: ['OF-1'],
      main: M('decide_offer', 'SAMPLE BUYER Says Yes'),
      others: [{ ...Q('wait', 'Wait'), main: true }]
    })
    mount(view)
    await screen.findByTestId('flow-card')
    expect(mains().length).toBe(1)
  })

  it('marks the current step and names all five', async () => {
    mount(STATES.confirm_signed)
    await screen.findByTestId('flow-card')
    const steps = within(screen.getByRole('list', { name: 'Booking Journey' })).getAllByRole('listitem')
    expect(
      steps.map((s) =>
        within(s)
          .getAllByRole('button')[0]!
          .textContent?.replace(/\d+ days?$|Today$/, '')
      )
    ).toEqual(['Booked', 'Documents', 'Loan Submitted', 'Loan Approved', 'SPA Signed'])
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Loan Submitted')
  })

  it('never writes the name of the interview sample anywhere on the page', async () => {
    for (const id of Object.keys(STATES) as Id[]) {
      const { unmount } = mount(STATES[id])
      await screen.findByRole('region', { name: 'Do This Now' })
      expect(document.body.textContent).not.toMatch(/\bGin\b/)
      unmount()
    }
  })

  it('shows the buyer, the unit, what happened and the papers and banks lines, with no second page to open', async () => {
    mount(build('waiting_for_all_offers', { step: 'offer', banks: BANKS }))
    expect(await screen.findByRole('heading', { name: 'SAMPLE BUYER' })).toBeTruthy()
    expect(screen.getByText(/A-12-03/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Open (Full Booking Page|Simple View)/ })).toBeNull()
    expect(screen.getByRole('heading', { name: 'What Happened' })).toBeTruthy()
    const details = within(screen.getByRole('region', { name: 'Details' }))
    for (const line of [/^Papers/, /^Banks/]) expect(details.getByRole('button', { name: line })).toBeTruthy()
    expect(screen.getByText('Sent To Apex Bank')).toBeTruthy()
  })

  it('shows the server sentence, without a status code, when the booking is not found', async () => {
    h.fetchFlowView.mockRejectedValue(new Error('This Booking Is Not Here.'))
    mount(STATES.signed)
    expect(await screen.findByText(/This Booking Is Not Here/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\b40[34]\b/)
  })
})

describe('AC3: papers', () => {
  it('names what is missing, offers Choose Files, and copies a plain message with no IC', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    mount(STATES.papers_missing)
    const c = await card()
    const list = c.getByRole('list', { name: 'Missing papers' })
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((l) => l.textContent)
    ).toEqual(['Payslip', 'Tax Form'])
    expect(c.getByRole('button', { name: /Choose Files/ })).toBeTruthy()
    await user.click(c.getByRole('button', { name: /Copy Message/ }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    const text = String((writeText.mock.calls[0] as unknown[])[0])
    expect(text).toMatch(/payslip/)
    expect(text).toMatch(/tax_form/)
    expect(text).not.toContain('000000-00-XXXX')
    expect(await c.findByRole('button', { name: /Copied/ })).toBeTruthy()
  })

  it('sends the dropped file to the existing upload and reloads the card', async () => {
    mount(STATES.papers_missing)
    await card()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['x'], 'payslip.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(h.uploadDocument).toHaveBeenCalledTimes(1))
    expect((h.uploadDocument.mock.calls[0] as unknown[])[0]).toBe(file)
    await waitFor(() => expect(h.fetchFlowView.mock.calls.length).toBeGreaterThan(1))
  })
})

describe('AC3, AC4: submit and the email screen', () => {
  it('lists a checkbox per bank and counts the ticked ones in the main button', async () => {
    mount(STATES.ready_to_submit)
    const c = await card()
    expect(c.getAllByRole('checkbox')).toHaveLength(3)
    expect(c.getByRole('button', { name: 'Submit To 3 Banks' })).toBeTruthy()
    await user.click(c.getByRole('checkbox', { name: 'Apex Bank' }))
    expect(c.getByRole('button', { name: 'Submit To 2 Banks' })).toBeTruthy()
  })

  it('opens banks left and an email right with To, Subject, body and attachments', async () => {
    mount(STATES.ready_to_submit)
    const c = await card()
    await user.click(c.getByRole('checkbox', { name: 'Apex Bank' }))
    await user.click(c.getByRole('button', { name: 'Submit To 2 Banks' }))
    const box = await emailScreen()
    expect(box.getByRole('heading', { name: 'Check The 2 Emails' })).toBeTruthy()
    expect(box.getByRole('list', { name: 'Banks' }).textContent).toContain('Crestline Bank')
    expect(box.getByRole('list', { name: 'Banks' }).textContent).not.toContain('Apex Bank')
    const mail = box.getByRole('group', { name: /Email preview for Crestline Bank/ })
    expect(mail.textContent).toMatch(/To/)
    expect(mail.textContent).toMatch(/Subject/)
    expect(mail.textContent).toContain('SAMPLE BUYER')
    expect(mail.textContent).not.toContain('000000-00-XXXX')
    expect(within(mail).getByRole('list', { name: 'Attachments' })).toBeTruthy()
    expect(mains()).toHaveLength(1)
    expect(box.getByRole('button', { name: /Copy Email/ })).toBeTruthy()
    const zip = box.getByRole('link', { name: /Download Papers/ })
    expect(zip.getAttribute('href')).toBe('/api/bookings/BK-9001/flow/papers.zip')
    expect((box.getByRole('button', { name: /Download Draft/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(box.getByText(/Mortar saves drafts only/)).toBeTruthy()
  })

  it('saves only the ticked banks, one coral button, and sends nothing by mail', async () => {
    mount(STATES.ready_to_submit)
    const c = await card()
    await user.click(c.getByRole('checkbox', { name: 'Apex Bank' }))
    await user.click(c.getByRole('button', { name: 'Submit To 2 Banks' }))
    expect(mains().length).toBe(1)
    await user.click(await (await emailScreen()).findByRole('button', { name: 'Save All 2 As Drafts' }))
    await waitFor(() => expect(h.saveFlowDrafts).toHaveBeenCalledTimes(1))
    const [id, banks] = h.saveFlowDrafts.mock.calls[0] as [string, { bank: string }[]]
    expect(id).toBe('BK-9001')
    expect(banks.map((b) => b.bank)).toEqual(['Crestline Bank', 'Nusantara Bank'])
    expect(h.markFlowSent).not.toHaveBeenCalled()
  })

  it('records the applications only when Mark As Sent is pressed', async () => {
    mount({ ...STATES.drafts_saved, banks: BANKS.map((b) => ({ ...b, status: 'draft_saved' })) })
    const c = await card()
    expect(c.getByRole('button', { name: 'Open Drafts Again' })).toBeTruthy()
    expect(h.markFlowSent).not.toHaveBeenCalled()
    await user.click(c.getByRole('button', { name: 'Mark As Sent' }))
    await waitFor(() => expect(h.markFlowSent).toHaveBeenCalledTimes(1))
    expect((h.markFlowSent.mock.calls[0] as [string, { bank: string }[]])[1].map((b) => b.bank)).toEqual([
      'Crestline Bank',
      'Nusantara Bank',
      'Apex Bank'
    ])
    expect(h.saveFlowDrafts).not.toHaveBeenCalled()
  })
})

describe('AC4, AC6, AC7: the offer card', () => {
  it('keeps Says Yes disabled until bank and amount are filled, and lets staff type missing terms', async () => {
    const gap = build('offer_ready', {
      step: 'offer',
      offers: [offer({ amountRm: null, ratePct: 4.1, aiRead: ['ratePct'] })],
      offerIds: ['OF-1'],
      main: M('decide_offer', 'SAMPLE BUYER Says Yes'),
      others: [Q('edit_offer', 'Edit')]
    })
    mount(gap)
    const c = await card()
    const yes = c.getByRole('button', { name: 'SAMPLE BUYER Says Yes' }) as HTMLButtonElement
    expect(yes.disabled).toBe(true)
    expect(c.getByText(/Read by AI/)).toBeTruthy()
    const amount = c.getByPlaceholderText('Not found, type it in')
    await user.type(amount, '468000')
    await user.click(c.getByRole('button', { name: 'Save Offer Details' }))
    await waitFor(() => expect(h.editFlowOffer).toHaveBeenCalledTimes(1))
    expect(h.editFlowOffer.mock.calls[0]).toEqual(['BK-9001', 'OF-1', { amountRm: 468000 }])
  })

  it('records the four choices with the offer chosen', async () => {
    mount(STATES.offer_ready)
    const c = await card()
    expect((c.getByRole('button', { name: 'SAMPLE BUYER Says Yes' }) as HTMLButtonElement).disabled).toBe(false)
    for (const [label, choice] of [
      ['SAMPLE BUYER Says Yes', 'says_yes'],
      ['SAMPLE BUYER Wants To Wait For All Offers', 'wait'],
      ['Ask For A Better Rate', 'better_rate'],
      ['SAMPLE BUYER Says No', 'says_no']
    ] as const) {
      h.decideFlow.mockClear()
      await user.click(c.getByRole('button', { name: label }))
      await waitFor(() => expect(h.decideFlow).toHaveBeenCalledTimes(1))
      expect(h.decideFlow.mock.calls[0]).toEqual(['BK-9001', expect.objectContaining({ offerId: 'OF-1', choice })])
    }
  })

  it('compares several offers in a table with one choice per bank', async () => {
    mount(STATES.wait_ask_again)
    const c = await card()
    expect(c.getByRole('table')).toBeTruthy()
    expect(c.getAllByRole('radio')).toHaveLength(2)
  })

  it('asks for a date before Still Wait or the first reminder, and starts disabled', async () => {
    mount(STATES.pick_wait_date)
    const c = await card()
    expect((c.getByRole('button', { name: 'Set The Reminder' }) as HTMLButtonElement).disabled).toBe(true)
    expect(c.getByRole('button', { name: /Check Again On/ })).toBeTruthy()
    expect(document.querySelector('input[type="date"]')).toBeNull()
  })

  it('shows a Manager release card with Keep Trying, and only a waiting sentence for others', async () => {
    mount(STATES.says_no_manager, 'sales-nurul-aina')
    const c = await card()
    expect(c.getByRole('button', { name: 'Release The Unit' })).toBeTruthy()
    await user.click(c.getByRole('button', { name: 'Keep Trying' }))
    await waitFor(() =>
      expect(h.decideFlow.mock.calls[0]).toEqual(['BK-9001', expect.objectContaining({ choice: 'keep_trying' })])
    )
  })

  it('shows no button on the waiting card for the other desks', async () => {
    mount(STATES.says_no_waiting)
    const c = await card()
    expect(c.getAllByRole('button').map((b) => b.textContent)).toEqual(['More'])
    expect(mains().length).toBe(0)
  })
})

describe('AC9, AC10, role rule: the SPA draft, signing and signed', () => {
  it('shows the checks, approves, and needs a note to send back', async () => {
    mount(STATES.spa_review, 'legal-admin')
    const c = await card()
    expect(c.getByRole('list', { name: 'eSPA checks' }).textContent).toContain('match')
    await user.click(c.getByRole('button', { name: 'Send Back' }))
    const note = await c.findByLabelText(/What Should Sales Fix/)
    expect(h.reviewFlowSpa).not.toHaveBeenCalled()
    expect((c.getByRole('button', { name: 'Send Back' }) as HTMLButtonElement).disabled).toBe(true)
    await user.type(note, 'Unit is wrong')
    await user.click(c.getByRole('button', { name: 'Send Back' }))
    await waitFor(() => expect(h.reviewFlowSpa).toHaveBeenCalledTimes(1))
    expect(h.reviewFlowSpa.mock.calls[0]).toEqual(['BK-9001', { decision: 'send_back', note: 'Unit is wrong' }])
  })

  it('approves with one click', async () => {
    mount(STATES.spa_review, 'legal-admin')
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Approve Draft' }))
    await waitFor(() => expect(h.reviewFlowSpa.mock.calls[0]).toEqual(['BK-9001', { decision: 'approve' }]))
  })

  it('flags a mismatch between the booking and the papers', async () => {
    const view = {
      ...STATES.spa_review,
      spaDraft: { ...STATES.spa_review.spaDraft!, problems: ['name_unit', 'amount_over_price'] }
    }
    mount(view, 'legal-admin')
    const c = await card()
    expect(c.getByText(/name or unit differs/i)).toBeTruthy()
    expect(c.getByText(/loan is more than the price/i)).toBeTruthy()
  })

  it('does not show Approve Draft to a desk the server did not give it to', async () => {
    mount(STATES.spa_with_legal, 'sales-nurul-aina')
    const c = await card()
    expect(c.queryByRole('button', { name: 'Approve Draft' })).toBeNull()
    expect(c.queryByRole('button', { name: 'Send Back' })).toBeNull()
  })

  it('shows a refusal as the server sentence, with no status code', async () => {
    h.reviewFlowSpa.mockRejectedValue(new Error('Only Legal Or A Manager Can Review The SPA Draft.'))
    mount(STATES.spa_review, 'legal-admin')
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Approve Draft' }))
    expect(await screen.findByText(/Only Legal Or A Manager Can Review/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\b403\b/)
  })

  it('resends to Legal after a send back', async () => {
    mount(STATES.sent_back, 'sales-nurul-aina')
    await user.click(await screen.findByRole('button', { name: 'Resend To Legal' }))
    await waitFor(() => expect(h.resendFlowSpa).toHaveBeenCalledWith('BK-9001'))
  })

  it('asks for a signing date before confirming it', async () => {
    mount(STATES.pick_signing_date, 'sales-nurul-aina')
    const c = await card()
    expect((c.getByRole('button', { name: 'Confirm Date' }) as HTMLButtonElement).disabled).toBe(true)
    expect(c.getByRole('button', { name: /Signing Date/ })).toBeTruthy()
    expect(h.setFlowSigningDate).not.toHaveBeenCalled()
  })

  it('confirms the signed SPA through the waiting proposal review, never by writing a new event (decision 0042)', async () => {
    mount(STATES.confirm_signed, 'legal-admin')
    await user.click(await screen.findByRole('button', { name: 'Yes, It Is Signed' }))
    await waitFor(() => expect(h.reviewEvent).toHaveBeenCalledTimes(1))
    expect(h.reviewEvent.mock.calls[0]).toEqual(['EV-9001-SIGNED', expect.objectContaining({ decision: 'confirm' })])
    expect(h.postEvent).not.toHaveBeenCalled()
  })

  it('ends with Done and no button once signed', async () => {
    mount(STATES.signed)
    const c = await card()
    expect(c.getByRole('heading', { name: 'Done' })).toBeTruthy()
    expect(c.getAllByRole('button').map((b) => b.textContent)).toEqual(['More'])
  })
})

/** Final review gaps (#632): behaviours the page must keep after the review fixes. */
describe('final review: drafts, notes, drop zone, dates, checks, failed saves, booking change', () => {
  it('enables Download Draft for every saved bank after Save All and Open Drafts Again', async () => {
    mount(STATES.ready_to_submit)
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Submit To 3 Banks' }))
    // Once the drafts are saved the server reports them as saved.
    h.view = { ...STATES.drafts_saved, banks: BANKS.map((b) => ({ ...b, status: 'draft_saved' })) }
    await user.click(await (await emailScreen()).findByRole('button', { name: 'Save All 3 As Drafts' }))
    await waitFor(() => expect(h.saveFlowDrafts).toHaveBeenCalledTimes(1))
    await user.click(await c.findByRole('button', { name: 'Open Drafts Again' }))
    const box = await emailScreen()
    for (const bank of BANKS) {
      await user.click(await box.findByRole('button', { name: new RegExp(`^${bank.bank}`) }))
      const link = await box.findByRole('link', { name: /Download Draft/ })
      expect(link.getAttribute('href')).toBe(`/api/bookings/BK-9001/flow/drafts/${encodeURIComponent(bank.bank)}/eml`)
    }
    expect(box.queryByRole('button', { name: /Download Draft/ })).toBeNull()
  })

  it('enables Download Draft only for the bank the server marks draft_saved', async () => {
    const view = {
      ...STATES.drafts_saved,
      banks: BANKS.map((b, i) => ({ ...b, status: i === 0 ? 'draft_saved' : 'Not submitted' }))
    }
    mount(view)
    const c = await card()
    await user.click(await c.findByRole('button', { name: 'Open Drafts Again' }))
    const box = await emailScreen()
    await user.click(await box.findByRole('button', { name: /^Crestline Bank/ }))
    expect(await box.findByRole('link', { name: /Download Draft/ })).toBeTruthy()
    for (const other of ['Nusantara Bank', 'Apex Bank']) {
      await user.click(box.getByRole('button', { name: new RegExp(`^${other}`) }))
      expect(box.queryByRole('link', { name: /Download Draft/ })).toBeNull()
      expect((box.getByRole('button', { name: /Download Draft/ }) as HTMLButtonElement).disabled).toBe(true)
    }
  })

  it('enables Download Draft after saving one bank, and only for that bank', async () => {
    mount(STATES.ready_to_submit)
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Submit To 3 Banks' }))
    const box = await emailScreen()
    await user.click(await box.findByRole('button', { name: 'Save draft for Crestline Bank' }))
    expect(await box.findByRole('link', { name: /Download Draft/ })).toBeTruthy()
    await user.click(box.getByRole('button', { name: /^Nusantara Bank/ }))
    expect((box.getByRole('button', { name: /Download Draft/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it("shows Legal's note on the sent back card", async () => {
    const view = build('sent_back', { step: 'spa_draft', main: M('resend_to_legal', 'Resend To Legal') })
    ;(view.card as { note?: string }).note = 'The unit number is wrong.'
    mount(view, 'sales-nurul-aina')
    const c = await card()
    expect(c.getByText(/The unit number is wrong\./)).toBeTruthy()
  })

  it('says an offer letter can be dropped on the page while a bank decides', async () => {
    mount(
      build('waiting_for_banks', {
        step: 'banks',
        banks: BANKS,
        sentence: 'Nothing to do.',
        others: [Q('drop_papers', 'Drop Papers')]
      })
    )
    expect(await screen.findByText('Got the offer letter? Drop it anywhere on this page.')).toBeTruthy()
  })

  it('speaks only of papers while a bank asks for more papers', async () => {
    mount(
      build('bank_wants_more', {
        step: 'banks',
        banks: BANKS,
        sentence: 'Apex Bank wants more papers. Send them.',
        others: [Q('drop_papers', 'Drop Papers')]
      })
    )
    const c = await card()
    expect(c.getByText('Or drop the files anywhere on this page.')).toBeTruthy()
    expect(c.getByText('Send What The Bank Asked For')).toBeTruthy()
    expect(c.queryByText(/offer letter/)).toBeNull()
  })

  it('sends the picked date when the wait date is set', async () => {
    const [y, m, d] = REFERENCE_DATE.split('-').map(Number)
    const target = new Date(Date.UTC(y, m - 1, d + 7))
    const iso = target.toISOString().slice(0, 10)
    const day = target.getUTCDate()
    const ordinal =
      day +
      (day % 10 === 1 && day !== 11
        ? 'st'
        : day % 10 === 2 && day !== 12
          ? 'nd'
          : day % 10 === 3 && day !== 13
            ? 'rd'
            : 'th')
    const label = `${target.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}, ${target.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })} ${ordinal}, ${target.getUTCFullYear()}`
    mount(STATES.pick_wait_date)
    const c = await card()
    await user.click(c.getByRole('button', { name: /Check Again On/ }))
    await user.click(await screen.findByLabelText(label))
    const set = c.getByRole('button', { name: 'Set The Reminder' }) as HTMLButtonElement
    await waitFor(() => expect(set.disabled).toBe(false))
    await user.click(set)
    await waitFor(() => expect(h.decideFlow).toHaveBeenCalledTimes(1))
    expect(h.decideFlow.mock.calls[0]).toEqual([
      'BK-9001',
      expect.objectContaining({ until: iso, choice: 'still_wait' })
    ])
  })

  it('shows no "Name and unit match" tick while the offer letter was not checked', async () => {
    const view = {
      ...STATES.spa_review,
      offers: [offer({ nameUnit: 'match' }), offer({ id: 'OF-2', nameUnit: 'unverified', documentId: 'DOC-1' })],
      spaDraft: {
        ...STATES.spa_review.spaDraft!,
        problems: [],
        accepted: { nameUnit: 'unverified' as const, documentId: 'DOC-1' }
      }
    }
    mount(view, 'legal-admin')
    const c = await card()
    expect(c.queryByText('Name and unit match the papers')).toBeNull()
    expect(c.getByText(/not checked/i)).toBeTruthy()
  })

  it('keeps the typed offer values when the save fails, and says why', async () => {
    h.editFlowOffer.mockRejectedValue(new Error('Could Not Save The Offer. Try Again.'))
    mount(
      build('offer_ready', {
        step: 'offer',
        offers: [offer({ amountRm: null })],
        offerIds: ['OF-1'],
        main: M('decide_offer', 'SAMPLE BUYER Says Yes'),
        others: [Q('edit_offer', 'Edit')]
      })
    )
    const c = await card()
    const amount = c.getByPlaceholderText('Not found, type it in') as HTMLInputElement
    await user.type(amount, '468000')
    await user.click(c.getByRole('button', { name: 'Save Offer Details' }))
    expect(await screen.findByText(/Could Not Save The Offer/)).toBeTruthy()
    expect((c.getByPlaceholderText('Not found, type it in') as HTMLInputElement).value).toBe('468000')
  })

  it('clears the old booking card at once when the booking in the address changes', async () => {
    h.view = STATES.papers_missing
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'loan-tan-mei-ling')
    h.fetchFlowView.mockImplementation(async (id: string) => (id === 'BK-9002' ? new Promise(() => {}) : h.view))
    render(
      <MemoryRouter initialEntries={['/bookings/BK-9001/flow']}>
        <ThemeProvider>
          <PersonaProvider>
            <SnapshotProvider>
              <Link to="/bookings/BK-9002/flow">Other booking</Link>
              <Routes>
                <Route path="/bookings/:id/flow" element={<BookingDetailPage />} />
              </Routes>
            </SnapshotProvider>
          </PersonaProvider>
        </ThemeProvider>
      </MemoryRouter>
    )
    expect(await screen.findByText(HEADLINES.papers_missing)).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Other booking' }))
    await waitFor(() => expect(screen.queryByText(HEADLINES.papers_missing)).toBeNull())
    expect(screen.queryByTestId('flow-card')).toBeNull()
  })
})

describe('#634 page findings', () => {
  it('3: Mark As Sent posts only the banks whose drafts are saved', async () => {
    const five = ['Bank One', 'Bank Two', 'Bank Three', 'Bank Four', 'Bank Five'].map((bank, i) => ({
      bank,
      banker: `Banker ${i + 1}`,
      status: i < 2 ? 'draft_saved' : 'candidate'
    }))
    mount(build('drafts_saved', { step: 'banks', banks: five, main: M('mark_sent', 'Mark As Sent') }))
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Mark As Sent' }))
    await waitFor(() => expect(h.markFlowSent).toHaveBeenCalledTimes(1))
    expect((h.markFlowSent.mock.calls[0] as [string, { bank: string }[]])[1].map((b) => b.bank)).toEqual([
      'Bank One',
      'Bank Two'
    ])
  })

  it('4: the offer_unclear main button opens the offer for editing and never records a yes', async () => {
    mount(STATES.offer_unclear)
    const c = await card()
    const pick = c.getByRole('button', { name: 'Pick The Bank' })
    await user.click(pick)
    expect(h.decideFlow).not.toHaveBeenCalled()
    const bankInput = c.getByLabelText(/Bank: Not found/)
    await waitFor(() => expect(document.activeElement).toBe(bankInput))
  })

  it('13: a bank with no banker on record needs a banker name before Submit', async () => {
    const banks = [...BANKS, { bank: 'Added Bank', banker: '', status: 'candidate' }]
    mount(build('ready_to_submit', { banks, main: M('review_drafts', 'Submit To Banks') }))
    const c = await card()
    const submit = c.getByRole('button', { name: 'Submit To 4 Banks' }) as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    await user.type(c.getByLabelText('Banker for Added Bank'), 'Aida Rahman')
    await waitFor(() => expect(submit.disabled).toBe(false))
    await user.click(submit)
    await user.click(await (await emailScreen()).findByRole('button', { name: 'Save All 4 As Drafts' }))
    await waitFor(() => expect(h.saveFlowDrafts).toHaveBeenCalledTimes(1))
    const posted = (h.saveFlowDrafts.mock.calls[0] as [string, { bank: string; banker: string }[]])[1]
    expect(posted.find((b) => b.bank === 'Added Bank')?.banker).toBe('Aida Rahman')
  })

  it('14: the email preview lists only papers with a stored file and names the rest', async () => {
    ;(bankDraft as unknown as { mockClear: () => void }).mockClear()
    mount(
      build('ready_to_submit', {
        banks: BANKS,
        papers: [
          { document: 'payslip', label: 'Payslip', onFile: true, hasFile: true },
          { document: 'tax_form', label: 'Tax Form', onFile: true, hasFile: false },
          { document: 'ic_copy', label: 'IC Copy', onFile: false, hasFile: false }
        ],
        main: M('review_drafts', 'Submit To Banks')
      })
    )
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Submit To 3 Banks' }))
    const box = await emailScreen()
    expect(await box.findByText('Email Preview')).toBeTruthy()
    expect(box.getByText(/Not Attached: Tax Form\. Attach them yourself\./)).toBeTruthy()
    const built = (bankDraft as unknown as { mock: { calls: [{ papers: string[] }] } }).mock.calls.map(
      (call) => call[0].papers
    )
    expect(built[0]).toEqual(['Payslip'])
    const attachments = within(box.getByRole('group', { name: /Email preview for/ })).getByRole('list', {
      name: 'Attachments'
    })
    expect(attachments.textContent).toContain('Payslip')
    expect(attachments.textContent).not.toContain('Tax Form')
  })

  it('15: an offer with no accept-by shows the date picker for Wait and posts until', async () => {
    const [y, m, d] = REFERENCE_DATE.split('-').map(Number)
    const target = new Date(Date.UTC(y, m - 1, d + 7))
    const iso = target.toISOString().slice(0, 10)
    const day = target.getUTCDate()
    const ordinal =
      day +
      (day % 10 === 1 && day !== 11
        ? 'st'
        : day % 10 === 2 && day !== 12
          ? 'nd'
          : day % 10 === 3 && day !== 13
            ? 'rd'
            : 'th')
    const label = `${target.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}, ${target.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })} ${ordinal}, ${target.getUTCFullYear()}`
    mount(
      build('offer_ready', {
        step: 'offer',
        offers: [offer({ acceptBy: null })],
        offerIds: ['OF-1'],
        main: M('decide_offer', 'SAMPLE Says Yes'),
        others: [Q('wait', 'SAMPLE Wants To Wait For All Offers')]
      })
    )
    const c = await card()
    await user.click(c.getByRole('button', { name: 'SAMPLE Wants To Wait For All Offers' }))
    expect(h.decideFlow).not.toHaveBeenCalled()
    await user.click(c.getByRole('button', { name: /Check Again On/ }))
    await user.click(await screen.findByLabelText(label))
    const waitAgain = c.getByRole('button', { name: 'SAMPLE Wants To Wait For All Offers' }) as HTMLButtonElement
    await waitFor(() => expect(waitAgain.disabled).toBe(false))
    await user.click(waitAgain)
    await waitFor(() => expect(h.decideFlow).toHaveBeenCalledTimes(1))
    expect(h.decideFlow.mock.calls[0]).toEqual(['BK-9001', expect.objectContaining({ choice: 'wait', until: iso })])
  })

  it('15: with one offer expiring tomorrow and one far away, Wait opens the picker and posts nothing yet', async () => {
    mount(
      build('offer_ready', {
        step: 'offer',
        offers: [
          offer({ acceptBy: '2026-09-19' }),
          offer({ id: 'OF-2', bank: 'Nusantara Bank', acceptBy: '2026-12-31' })
        ],
        offerIds: ['OF-1', 'OF-2'],
        main: M('decide_offer', 'SAMPLE Says Yes'),
        others: [Q('wait', 'SAMPLE Wants To Wait For All Offers')]
      })
    )
    const c = await card()
    await user.click(c.getByRole('button', { name: 'SAMPLE Wants To Wait For All Offers' }))
    expect(await c.findByRole('button', { name: /Check Again On/ })).toBeTruthy()
    expect(h.decideFlow).not.toHaveBeenCalled()
  })

  it('4: on the ask again card Says Yes records the yes and Keep Waiting picks a date and posts wait', async () => {
    const [y, m, d] = REFERENCE_DATE.split('-').map(Number)
    const target = new Date(Date.UTC(y, m - 1, d + 7))
    const iso = target.toISOString().slice(0, 10)
    const day = target.getUTCDate()
    const ordinal =
      day +
      (day % 10 === 1 && day !== 11
        ? 'st'
        : day % 10 === 2 && day !== 12
          ? 'nd'
          : day % 10 === 3 && day !== 13
            ? 'rd'
            : 'th')
    const label = `${target.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })}, ${target.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })} ${ordinal}, ${target.getUTCFullYear()}`
    mount(
      build('wait_ask_again', {
        step: 'offer',
        sentence: 'Ask SAMPLE whether to take this offer or keep waiting.',
        offers: [offer()],
        offerIds: ['OF-1'],
        main: M('decide_offer', 'SAMPLE Says Yes'),
        others: [Q('wait', 'Keep Waiting')]
      })
    )
    const c = await card()
    await user.click(c.getByRole('button', { name: 'SAMPLE Says Yes' }))
    await waitFor(() => expect(h.decideFlow).toHaveBeenCalledTimes(1))
    expect(h.decideFlow.mock.calls[0]).toEqual(['BK-9001', { offerId: 'OF-1', choice: 'says_yes' }])

    h.decideFlow.mockClear()
    await user.click(c.getByRole('button', { name: 'Keep Waiting' }))
    expect(h.decideFlow).not.toHaveBeenCalled()
    await user.click(c.getByRole('button', { name: /Check Again On/ }))
    await user.click(await screen.findByLabelText(label))
    const keepWaiting = c.getByRole('button', { name: 'Keep Waiting' }) as HTMLButtonElement
    await waitFor(() => expect(keepWaiting.disabled).toBe(false))
    await user.click(keepWaiting)
    await waitFor(() => expect(h.decideFlow).toHaveBeenCalledTimes(1))
    expect(h.decideFlow.mock.calls[0]).toEqual(['BK-9001', { offerId: 'OF-1', choice: 'wait', until: iso }])
  })

  it('16: a cancelled release records nothing; closing the case records release after', async () => {
    mount(STATES.says_no_manager, 'sales-nurul-aina')
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Release The Unit' }))
    expect(await screen.findByRole('dialog')).toBeTruthy()
    expect(h.decideFlow).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Keep Booking' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(h.decideFlow).not.toHaveBeenCalled()
    expect(h.postEvent).not.toHaveBeenCalled()
    await user.click(c.getByRole('button', { name: 'Release The Unit' }))
    await user.click(await screen.findByRole('button', { name: 'Close Case' }))
    await waitFor(() => expect(h.postEvent).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(h.decideFlow.mock.calls[0]).toEqual(['BK-9001', expect.objectContaining({ choice: 'release' })])
    )
  })

  it('17: an unverified accepted offer shows no name and unit tick', async () => {
    const view = {
      ...STATES.spa_review,
      offers: [offer({ nameUnit: 'match' })],
      spaDraft: {
        ...STATES.spa_review.spaDraft!,
        problems: [],
        accepted: { nameUnit: 'unverified' as const, documentId: 'DOC-9' }
      }
    }
    mount(view, 'legal-admin')
    const c = await card()
    expect(c.queryByText('Name and unit match the papers')).toBeNull()
    expect(c.getByText(/not checked/i)).toBeTruthy()
  })

  it('23: the headline is the largest line of the card', async () => {
    mount(STATES.confirm_signed)
    const c = await card()
    expect(c.getByText(HEADLINES.confirm_signed).className).toContain('clamp(21px,2.1vw,30px)')
  })
})

describe('the flow page opened from Check And Send', () => {
  it('opens the email screen, sends nothing, and reads the parameter once', async () => {
    mount(STATES.ready_to_submit, 'loan-tan-mei-ling', '?email=1')
    const box = await emailScreen()
    expect(box.getByRole('heading', { name: 'Check The 3 Emails' })).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('search').textContent).toBe(''))
    expect(h.saveFlowDrafts).not.toHaveBeenCalled()
    expect(h.markFlowSent).not.toHaveBeenCalled()
    fireEvent.click(box.getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect((await card()).getByRole('button', { name: 'Submit To 3 Banks' })).toBeTruthy()
  })

  it('stays on the card while a bank still needs its banker', async () => {
    mount(
      build('ready_to_submit', {
        banks: [{ bank: 'Apex Bank', banker: '', status: 'candidate' }],
        main: M('review_drafts', 'Submit To Banks')
      }),
      'loan-tan-mei-ling',
      '?email=1'
    )
    const c = await card()
    expect(c.getByLabelText('Banker for Apex Bank')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(screen.getByTestId('search').textContent).toBe(''))
  })
})
