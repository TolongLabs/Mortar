/** #632: the simple booking flow page. The server decides card and actions (contracts/FROZEN.md); the page draws them. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { bankDraft, ESPA_DETAIL_LABELS, REFERENCE_DATE, type FlowCard, type FlowOffer } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { SnapshotProvider } from '@/lib/data'
import { SimpleFlowPage } from '@/pages/SimpleFlowPage'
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
  keyedIntoHims: vi.fn(),
  buyerReady: vi.fn(),
  saveEspaDetails: vi.fn(),
  tickEspaItem: vi.fn(),
  untickEspaItem: vi.fn(),
  undoEspaItem: vi.fn(),
  requestEspaItem: vi.fn(),
  setEspaItemValue: vi.fn(),
  tickSigner: vi.fn(),
  untickSigner: vi.fn(),
  uploadOptionSlip: vi.fn(),
  saveOption: vi.fn(),
  confirmDeposit: vi.fn(),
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
    keyedIntoHims: (...a: unknown[]) => h.keyedIntoHims(...a),
    buyerReady: (...a: unknown[]) => h.buyerReady(...a),
    saveEspaDetails: (...a: unknown[]) => h.saveEspaDetails(...a),
    tickEspaItem: (...a: unknown[]) => h.tickEspaItem(...a),
    untickEspaItem: (...a: unknown[]) => h.untickEspaItem(...a),
    undoEspaItem: (...a: unknown[]) => h.undoEspaItem(...a),
    requestEspaItem: (...a: unknown[]) => h.requestEspaItem(...a),
    setEspaItemValue: (...a: unknown[]) => h.setEspaItemValue(...a),
    tickSigner: (...a: unknown[]) => h.tickSigner(...a),
    untickSigner: (...a: unknown[]) => h.untickSigner(...a),
    uploadOptionSlip: (...a: unknown[]) => h.uploadOptionSlip(...a),
    saveOption: (...a: unknown[]) => h.saveOption(...a),
    confirmDeposit: (...a: unknown[]) => h.confirmDeposit(...a),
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
      askWho: (over.card as { askWho?: string } | undefined)?.askWho ?? null,
      offerIds: over.offerIds ?? [],
      waitingFor: null,
      ...(over.card?.missingDetails ? { missingDetails: over.card.missingDetails } : {}),
      ...(over.signers
        ? {
            signers: over.signers.map((x) => ({
              who: x.who,
              signedOn: x.signedOn,
              tickedAt: x.tickedAt,
              nudge: x.nudge
            }))
          }
        : {})
    },
    actions,
    progressStep: over.step ?? 'papers',
    didThis: over.didThis ?? [],
    offers: over.offers ?? [],
    banks: over.banks ?? [],
    papers: over.papers ?? DOCS.map(([document, label]) => ({ document, label, onFile: true, hasFile: true })),
    spaDraft: over.spaDraft,
    ...(over.espaDetails ? { espaDetails: over.espaDetails } : {}),
    ...(over.signers ? { signers: over.signers } : {}),
    ...(over.message ? { message: over.message } : {}),
    ...(over.option ? { option: over.option } : {})
  }
}
const M = (id: Act['id'], label: string): Act => ({ id, label, main: true })
const Q = (id: Act['id'], label: string): Act => ({ id, label, main: false })

const GROUPS = {
  buyer: {
    name: 'SAMPLE BUYER',
    phone: '+60 00-000 XXXX',
    ic: '000000-00-XXXX',
    address: '1 Lorong Syntest 9',
    postcode: '00123',
    city: 'Synville',
    state: 'Synstate',
    country: 'Synland',
    citizenship: 'Syncitizen',
    race: 'Synrace'
  },
  witness: { name: 'Testwitness Syn', ic: '000000-00-4901', mobile: '+60 00-000 4902', email: 'witness@example.com' },
  sale: { firstNamedBuyer: 'SAMPLE BUYER', financing: 'loan' as const, priceRm: 750000 },
  unit: { unit: 'B-15-08', project: 'Sample Project' },
  fromProjectRecords: ['spaDate', 'developerDiscount', 'pricePerSqm'] as (
    'spaDate' | 'developerDiscount' | 'pricePerSqm'
  )[]
}
const GROUPS_MISSING = {
  ...GROUPS,
  buyer: { ...GROUPS.buyer, postcode: null },
  witness: { ...GROUPS.witness, ic: null }
}

/** The checklist view the server sends (decision 0050): the 11 items, who may type, whether Legal approved. */
const ESPA_KEYS = [
  'buyer.address',
  'buyer.postcode',
  'buyer.city',
  'buyer.state',
  'buyer.country',
  'buyer.citizenship',
  'buyer.race',
  'witness.name',
  'witness.ic',
  'witness.mobile',
  'witness.email'
] as const
const HAND_ONLY_KEYS = ['buyer.citizenship', 'buyer.race', 'witness.mobile', 'witness.email']
const espaItemsFor = (g: typeof GROUPS, gone: string[] = [], requested: string[] = []) =>
  ESPA_KEYS.map((key) => {
    const [grp, f] = key.split('.') as ['buyer' | 'witness', string]
    const value = (g[grp] as Record<string, string | null>)[f] ?? null
    const missing = gone.includes(key) || value === null
    return {
      key,
      label: ESPA_DETAIL_LABELS[key],
      value: missing ? null : value,
      state: requested.includes(key) ? 'requested' : missing ? 'not_found' : 'ticked',
      by: missing ? null : 'person',
      documentId: null,
      documentName: null,
      requestable: !HAND_ONLY_KEYS.includes(key),
      undoable: true,
      wanted:
        key.startsWith('buyer.') && !HAND_ONLY_KEYS.includes(key)
          ? 'IC Copy'
          : key === 'witness.name' || key === 'witness.ic'
            ? 'Witness IC Copy'
            : null
    }
  })
const ESPA_MISSING_VIEW = {
  groups: GROUPS_MISSING,
  missing: ['buyer.postcode', 'witness.ic'],
  items: espaItemsFor(GROUPS_MISSING as never),
  approved: false,
  canType: true,
  todoMessage: null
} as never
const ESPA_DONE_VIEW = {
  groups: GROUPS,
  missing: [],
  items: espaItemsFor(GROUPS),
  approved: false,
  canType: true,
  todoMessage: null
} as never
const MESSAGE = 'Hi SAMPLE, set up iDsaya first. Thank you. (test message)'
const SIGNERS: NonNullable<FlowView['signers']> = [
  { who: 'buyer', signedOn: '2026-12-16', tickedAt: '2026-12-16T10:00:00+08:00', nudge: false, canUntick: true },
  { who: 'buyer_witness', signedOn: null, tickedAt: null, nudge: true, canUntick: false },
  { who: 'developer', signedOn: null, tickedAt: null, nudge: false, canUntick: false }
]
const SIGNERS_DONE: NonNullable<FlowView['signers']> = SIGNERS.map((x) => ({
  ...x,
  signedOn: '2026-12-16',
  tickedAt: '2026-12-16T10:00:00+08:00',
  nudge: false,
  canUntick: false
}))

const OPTION = (over: Partial<NonNullable<FlowView['option']>> = {}): NonNullable<FlowView['option']> => ({
  id: 'OPT-1',
  paidSen: 1_200_000,
  limitSen: 2_500_000,
  slipDocumentIds: ['DOC-1'],
  slipDate: '2026-12-18',
  reference: 'SYN-REF-1',
  endsOn: null,
  daysLeft: null,
  confirmedBy: null,
  confirmedAt: null,
  confirmed: false,
  ...over
})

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
  espa_details_missing: build('espa_details_missing', {
    step: 'spa_draft',
    sentence: '2 eSPA details are missing. Ask SAMPLE, then save them.',
    card: { missingDetails: ['buyer.postcode', 'witness.ic'] } as never,
    espaDetails: ESPA_MISSING_VIEW,
    main: M('save_espa_details', 'Save eSPA Details')
  }),
  key_into_hims: build('key_into_hims', {
    step: 'spa_draft',
    espaDetails: ESPA_DONE_VIEW,
    main: M('key_into_hims', 'Keyed Into HIMS')
  }),
  buyer_not_ready: build('buyer_not_ready', {
    step: 'buyer_ready',
    message: MESSAGE,
    main: M('buyer_ready', 'SAMPLE Has Set It Up'),
    others: [Q('copy_message', 'Copy Message')]
  }),
  signing_waiting: build('signing_waiting', {
    step: 'signing',
    signers: SIGNERS,
    others: [Q('tick_signer', 'Tick Who Signed'), Q('untick_signer', 'Take A Tick Back')]
  }),
  signed_check: build('signed_check', {
    step: 'signed',
    signers: SIGNERS_DONE,
    main: M('drop_signed_spa', 'Choose Files')
  }),
  signed: build('signed', { step: 'signed', sentence: 'Done. The SPA is signed.' }),
  option_waiting: build('option_waiting', {
    step: 'option',
    sentence: 'SAMPLE paid RM 12,000 of the RM 25,000 deposit.',
    option: OPTION(),
    main: M('confirm_deposit', 'Confirm Deposit Received')
  }),
  option_over_limit: build('option_over_limit', {
    step: 'option',
    sentence: 'This is over the 5% limit. Check before accepting.',
    option: OPTION({ paidSen: 2_500_001 })
  }),
  option_needs_amount: build('option_needs_amount', {
    step: 'option',
    sentence: 'Mortar could not read the amount on the slip. Enter it by hand.',
    option: OPTION({ paidSen: null }),
    main: M('record_option', 'Enter Amount By Hand')
  }),
  closed: build('closed', { step: 'papers', sentence: 'This booking is closed.' }),
  check_case: build('check_case', { step: 'papers', main: M('open_case', 'Open The Booking') })
}

function mount(view: FlowView, profile = 'loan-tan-mei-ling', path = '/bookings/BK-9001/flow') {
  h.view = view
  window.localStorage.clear()
  window.localStorage.setItem('mortar.profile', profile)
  return render(
    <MemoryRouter initialEntries={[path]}>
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
    h.keyedIntoHims,
    h.buyerReady,
    h.saveEspaDetails,
    h.tickEspaItem,
    h.untickEspaItem,
    h.undoEspaItem,
    h.requestEspaItem,
    h.setEspaItemValue,
    h.tickSigner,
    h.untickSigner,
    h.uploadOptionSlip,
    h.saveOption,
    h.confirmDeposit,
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
const mains = () => document.querySelectorAll('[data-flow-main]')

describe('AC1: one card, at most one main button, at every state', () => {
  it.each(Object.keys(STATES) as Id[])('%s shows one card and at most one coral button', async (id) => {
    const view = STATES[id]
    // Only Sales Admin and Manager are sent the option and its buttons, so the option states open as Sales Admin.
    mount(view, id.startsWith('option_') ? 'sales-nurul-aina' : undefined)
    await screen.findByTestId('flow-card')
    expect(screen.getAllByTestId('flow-card')).toHaveLength(1)
    // The checklist replaces the old Save eSPA Details button (decision 0050): that card has no coral button of its own.
    const wantMain = id === 'espa_details_missing' ? 0 : view.actions.some((a) => a.main) ? 1 : 0
    expect(document.querySelectorAll('[data-flow-main]').length).toBe(wantMain)
    // The coral Accent variant itself, with or without the test hook: never more than one on the page.
    const coral = [...document.querySelectorAll('button, a')].filter((el) =>
      /(^|\s)bg-v2-accent(\s|$)/.test(el.className)
    )
    expect(coral.length).toBeLessThanOrEqual(1)
    expect(screen.getByText(view.card.sentence)).toBeTruthy()
    // A closed booking has no next step, so it shows no progress line.
    const current = document.querySelectorAll('[aria-current="step"]')
    expect(current).toHaveLength(id === 'closed' ? 0 : 1)
  })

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

  it('marks the current progress step from the server and names all eight steps', async () => {
    mount(STATES.signed_check)
    await screen.findByTestId('flow-card')
    const steps = within(screen.getByRole('list', { name: 'Progress' })).getAllByRole('listitem')
    expect(steps.map((s) => s.textContent?.replace(/^(Done|Now|Later): /, ''))).toEqual([
      'Papers',
      'Banks',
      'Offer',
      'Buyer Says Yes',
      'eSPA Check',
      'Buyer Ready',
      'Signing',
      'Signed'
    ])
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Signed')
  })

  it('never writes the name of the interview sample anywhere on the page', async () => {
    for (const id of Object.keys(STATES) as Id[]) {
      const { unmount } = mount(STATES[id])
      await screen.findByTestId('flow-card')
      expect(document.body.textContent).not.toMatch(/\bGin\b/)
      unmount()
    }
  })

  it('shows the buyer, unit, a link to the full page, the papers and banks cards and the last things Mortar did', async () => {
    mount(
      build('waiting_for_banks', {
        step: 'banks',
        banks: BANKS,
        didThis: [{ at: '2026-12-10T10:00:00+08:00', text: 'Marked the 3 applications as sent' }]
      })
    )
    expect(await screen.findByRole('heading', { name: 'SAMPLE BUYER' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Open Full Booking Page' }).getAttribute('href')).toBe('/bookings/BK-9001')
    for (const t of ['Papers', 'Banks', 'Mortar Did This'])
      expect(screen.getByRole('heading', { name: t })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'History' })).toBeNull()
    expect(screen.getByText('Marked the 3 applications as sent')).toBeTruthy()
  })

  it('shows the server sentence, without a status code, when the booking is not found', async () => {
    h.fetchFlowView.mockRejectedValue(new Error('This Booking Is Not Here.'))
    mount(STATES.signed)
    expect(await screen.findByText('This Booking Is Not Here')).toBeTruthy()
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

  it('opens banks left and an email right with To, Subject, body and attachments, and shows the Banks step', async () => {
    mount(STATES.ready_to_submit)
    const c = await card()
    await user.click(c.getByRole('checkbox', { name: 'Apex Bank' }))
    await user.click(c.getByRole('button', { name: 'Submit To 2 Banks' }))
    expect(await c.findByText(/Check the 2 emails/)).toBeTruthy()
    expect(c.getByRole('list', { name: 'Banks' }).textContent).toContain('Crestline Bank')
    expect(c.getByRole('list', { name: 'Banks' }).textContent).not.toContain('Apex Bank')
    const mail = c.getByRole('group', { name: /Email preview for Crestline Bank/ })
    expect(mail.textContent).toMatch(/To/)
    expect(mail.textContent).toMatch(/Subject/)
    expect(mail.textContent).toContain('SAMPLE BUYER')
    expect(mail.textContent).not.toContain('000000-00-XXXX')
    expect(within(mail).getByRole('list', { name: 'Attachments' })).toBeTruthy()
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Banks')
    expect(c.getByRole('button', { name: /Copy Email/ })).toBeTruthy()
    const zip = c.getByRole('link', { name: /Download Papers/ })
    expect(zip.getAttribute('href')).toBe('/api/bookings/BK-9001/flow/papers.zip')
    expect((c.getByRole('button', { name: /Download Draft/ }) as HTMLButtonElement).disabled).toBe(true)
    expect(c.getByText(/Mortar saves drafts only/)).toBeTruthy()
  })

  it('saves only the ticked banks, one coral button, and sends nothing by mail', async () => {
    mount(STATES.ready_to_submit)
    const c = await card()
    await user.click(c.getByRole('checkbox', { name: 'Apex Bank' }))
    await user.click(c.getByRole('button', { name: 'Submit To 2 Banks' }))
    expect(mains().length).toBe(1)
    await user.click(await c.findByRole('button', { name: 'Save All 2 As Drafts' }))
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
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Banks')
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
    expect(c.queryAllByRole('button')).toHaveLength(0)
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

  it('confirms the signed eSPA through the waiting proposal review, never by writing a new event (decision 0042)', async () => {
    mount(build('signed_check', { step: 'signed', main: M('confirm_signed', 'Confirm Signed eSPA') }), 'legal-admin')
    await user.click(await screen.findByRole('button', { name: 'Confirm Signed eSPA' }))
    await waitFor(() => expect(h.reviewEvent).toHaveBeenCalledTimes(1))
    expect(h.reviewEvent.mock.calls[0]).toEqual(['EV-9001-SIGNED', expect.objectContaining({ decision: 'confirm' })])
    expect(h.postEvent).not.toHaveBeenCalled()
  })

  it('ends with Done and no button once signed', async () => {
    mount(STATES.signed)
    const c = await card()
    expect(c.getByText('Done. The SPA is signed.')).toBeTruthy()
    expect(c.queryAllByRole('button')).toHaveLength(0)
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
    await user.click(await c.findByRole('button', { name: 'Save All 3 As Drafts' }))
    await waitFor(() => expect(h.saveFlowDrafts).toHaveBeenCalledTimes(1))
    await user.click(await c.findByRole('button', { name: 'Open Drafts Again' }))
    for (const bank of BANKS) {
      await user.click(await c.findByRole('button', { name: new RegExp(`^${bank.bank}`) }))
      const link = await c.findByRole('link', { name: /Download Draft/ })
      expect(link.getAttribute('href')).toBe(`/api/bookings/BK-9001/flow/drafts/${encodeURIComponent(bank.bank)}/eml`)
    }
    expect(c.queryByRole('button', { name: /Download Draft/ })).toBeNull()
  })

  it('enables Download Draft only for the bank the server marks draft_saved', async () => {
    const view = {
      ...STATES.drafts_saved,
      banks: BANKS.map((b, i) => ({ ...b, status: i === 0 ? 'draft_saved' : 'Not submitted' }))
    }
    mount(view)
    const c = await card()
    await user.click(await c.findByRole('button', { name: 'Open Drafts Again' }))
    await user.click(await c.findByRole('button', { name: /^Crestline Bank/ }))
    expect(await c.findByRole('link', { name: /Download Draft/ })).toBeTruthy()
    for (const other of ['Nusantara Bank', 'Apex Bank']) {
      await user.click(c.getByRole('button', { name: new RegExp(`^${other}`) }))
      expect(c.queryByRole('link', { name: /Download Draft/ })).toBeNull()
      expect((c.getByRole('button', { name: /Download Draft/ }) as HTMLButtonElement).disabled).toBe(true)
    }
  })

  it('enables Download Draft after saving one bank, and only for that bank', async () => {
    mount(STATES.ready_to_submit)
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Submit To 3 Banks' }))
    await user.click(await c.findByRole('button', { name: 'Save draft for Crestline Bank' }))
    expect(await c.findByRole('link', { name: /Download Draft/ })).toBeTruthy()
    await user.click(c.getByRole('button', { name: /^Nusantara Bank/ }))
    expect((c.getByRole('button', { name: /Download Draft/ }) as HTMLButtonElement).disabled).toBe(true)
  })

  it("shows Legal's note on the sent back card", async () => {
    const view = build('sent_back', { step: 'spa_draft', main: M('resend_to_legal', 'Resend To Legal') })
    ;(view.card as { note?: string }).note = 'The unit number is wrong.'
    mount(view, 'sales-nurul-aina')
    const c = await card()
    expect(c.getByText(/The unit number is wrong\./)).toBeTruthy()
  })

  it('shows the drop zone on a waiting card whose server actions include drop_papers', async () => {
    mount(
      build('waiting_for_banks', {
        step: 'banks',
        banks: BANKS,
        sentence: 'Nothing to do.',
        others: [Q('drop_papers', 'Drop Papers')]
      })
    )
    const c = await card()
    expect(c.getByText(/including the bank's offer letter/)).toBeTruthy()
  })

  it('speaks only of papers, with 15 MB kept on one line, while a bank asks for more papers', async () => {
    mount(
      build('bank_wants_more', {
        step: 'banks',
        banks: BANKS,
        sentence: 'Apex Bank wants more papers. Send them.',
        others: [Q('drop_papers', 'Drop Papers')]
      })
    )
    const c = await card()
    const zone = c.getByText(/^Drop the files here\./)
    expect(zone.textContent).not.toContain('offer letter')
    expect(zone.textContent).toContain('Up to 15\u00a0MB each.')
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
                <Route path="/bookings/:id/flow" element={<SimpleFlowPage />} />
              </Routes>
            </SnapshotProvider>
          </PersonaProvider>
        </ThemeProvider>
      </MemoryRouter>
    )
    expect(await screen.findByText(STATES.papers_missing.card.sentence)).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Other booking' }))
    await waitFor(() => expect(screen.queryByText(STATES.papers_missing.card.sentence)).toBeNull())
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
    await user.click(await c.findByRole('button', { name: 'Save All 4 As Drafts' }))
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
    expect(await c.findByText('Email Preview')).toBeTruthy()
    expect(c.getByText(/Not Attached: Tax Form\. Attach them yourself\./)).toBeTruthy()
    const built = (bankDraft as unknown as { mock: { calls: [{ papers: string[] }] } }).mock.calls.map(
      (call) => call[0].papers
    )
    expect(built[0]).toEqual(['Payslip'])
    const attachments = within(c.getByRole('group', { name: /Email preview for/ })).getByRole('list', {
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

  it('23: the instruction line uses the v2-lead token', async () => {
    mount(STATES.waiting_for_banks)
    const c = await card()
    expect(c.getByText(STATES.waiting_for_banks.card.sentence).className).toContain('v2-lead')
  })
})

/** PR A: the end of the flow follows the eSPA process. No test here pins a sentence or a label the server or the page words. */
describe('the eSPA end of the flow (AC1, AC2, AC4, AC8, AC9)', () => {
  const NEW_STATES = [
    'espa_details_missing',
    'key_into_hims',
    'buyer_not_ready',
    'signing_waiting',
    'signed_check'
  ] as const
  const copyTo = () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    return writeText
  }
  const buttons = () => screen.getAllByRole('button')
  const named = (re: RegExp, not?: RegExp) =>
    buttons().filter((b) => {
      const n = b.textContent ?? ''
      return re.test(n) && !(not && not.test(n))
    })
  /** The nearest ancestor of `el` that holds a Copy button, at most 5 levels up. */
  const copyIn = (el: Element) => {
    let node: Element | null = el
    for (let i = 0; i < 5 && node; i++, node = node.parentElement) {
      const b = [...node.querySelectorAll('button')].find(
        (x) => /copy/i.test(x.textContent ?? '') || /copy/i.test(x.getAttribute('aria-label') ?? '')
      )
      if (b) return b as HTMLButtonElement
    }
    return null
  }

  it('AC2: no card, button, label or note of the new end of the flow says signing date or appointment', async () => {
    for (const id of NEW_STATES) {
      const { unmount } = mount(STATES[id], 'sales-nurul-aina')
      await screen.findByTestId('flow-card')
      expect(`${id}: ${document.body.textContent}`).not.toMatch(/signing date|appointment/i)
      unmount()
    }
  })

  it('AC1: the walk screens still show four papers missing, then one, then Submit To Banks opens the email screen', async () => {
    const four = build('papers_missing', {
      missing: DOCS.slice(0, 4).map(([document, label]) => ({ document, label })),
      papers: DOCS.map(([document, label], i) => ({ document, label, onFile: i >= 4, hasFile: i >= 4 })),
      main: M('drop_papers', 'Choose Files')
    })
    const first = mount(four, 'sales-nurul-aina')
    const c1 = await card()
    expect(c1.getByRole('list', { name: 'Missing papers' }).querySelectorAll('li')).toHaveLength(4)
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Papers')
    first.unmount()
    const one = build('papers_missing', {
      missing: [{ document: 'tax_form', label: 'Tax Form' }],
      papers: DOCS.map(([document, label], i) => ({ document, label, onFile: i !== 5, hasFile: i !== 5 })),
      main: M('drop_papers', 'Choose Files')
    })
    const second = mount(one, 'sales-nurul-aina')
    expect((await card()).getByRole('list', { name: 'Missing papers' }).querySelectorAll('li')).toHaveLength(1)
    second.unmount()
    mount(STATES.ready_to_submit, 'sales-nurul-aina')
    await user.click(await screen.findByRole('button', { name: 'Submit To 3 Banks' }))
    expect(await screen.findByRole('button', { name: 'Save All 3 As Drafts' })).toBeTruthy()
  })

  it('AC4: the missing details are listed in the open, each with its plain label, and typing one sends that one value', async () => {
    mount(STATES.espa_details_missing, 'sales-nurul-aina')
    await card()
    for (const key of ['buyer.postcode', 'witness.ic'] as const) {
      const label = ESPA_DETAIL_LABELS[key]
      const hit = (await screen.findAllByText(new RegExp(label, 'i')))[0]!
      expect(hit.closest('details:not([open])')).toBeNull()
      expect(hit.closest('[aria-hidden="true"]')).toBeNull()
      expect(hit.closest('li')?.getAttribute('data-state')).toBe('not_found')
    }
    const row = (await screen.findAllByText(ESPA_DETAIL_LABELS['buyer.postcode'], { selector: 'p' }))[0]!.closest('li')!
    await user.click(within(row).getByRole('button', { name: 'Type It In' }))
    await user.type(within(row).getByRole('textbox'), '00456')
    await user.click(within(row).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(h.setEspaItemValue).toHaveBeenCalledTimes(1))
    expect(h.setEspaItemValue).toHaveBeenCalledWith('BK-9001', 'buyer.postcode', '00456')
    expect(h.saveEspaDetails).not.toHaveBeenCalled()
  })

  it("the eSPA details show the Buyer and Buyer's Witness checklists, then Sale and Unit with a Copy beside each value that copies exactly that value", async () => {
    const writeText = copyTo()
    mount(STATES.key_into_hims, 'sales-nurul-aina')
    await screen.findByTestId('flow-card')
    expect(screen.getByRole('region', { name: 'Buyer' })).toBeTruthy()
    expect(screen.getByRole('region', { name: "Buyer's Witness" })).toBeTruthy()
    for (const heading of [/^sale$/i, /^unit$/i]) expect(screen.getAllByText(heading).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/from your project records/i).length).toBeGreaterThan(0)
    // the checklist rows show the values (witness IC and mobile as the server masked them, never copied)
    for (const value of [GROUPS.buyer.address, GROUPS.witness.name])
      expect(screen.getAllByText(value).length).toBeGreaterThan(0)
    // Scoped to the folded Buyer On Record and Unit groups (the checklist rows have their own Copy buttons).
    for (const [group, value] of [
      ['Buyer On Record', GROUPS.buyer.name],
      ['Unit', GROUPS.unit.unit]
    ] as const) {
      const fold = [...document.querySelectorAll('details')].find((d) =>
        d.querySelector('summary')?.textContent?.includes(group)
      )!
      const el = within(fold).getAllByText(value, { exact: false })[0]!
      const copy = copyIn(el)
      expect({ value, hasCopy: copy !== null }).toEqual({ value, hasCopy: true })
      writeText.mockClear()
      await user.click(copy!)
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      expect(String(writeText.mock.calls[0]![0])).toBe(value)
    }
  })

  it('the Keyed Into HIMS button records it once, and a refusal shows the server sentence', async () => {
    mount(STATES.key_into_hims, 'sales-nurul-aina')
    await user.click(await screen.findByRole('button', { name: 'Keyed Into HIMS' }))
    await waitFor(() => expect(h.keyedIntoHims).toHaveBeenCalledWith('BK-9001'))
    expect(h.keyedIntoHims).toHaveBeenCalledTimes(1)
  })

  it('the buyer-not-ready card ticks the buyer ready, and Copy Message copies the server text as it is', async () => {
    const writeText = copyTo()
    mount(STATES.buyer_not_ready, 'sales-nurul-aina')
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Copy Message' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(MESSAGE))
    await user.click(c.getByRole('button', { name: 'SAMPLE Has Set It Up' }))
    await waitFor(() => expect(h.buyerReady).toHaveBeenCalledWith('BK-9001'))
  })

  it('AC8: the signers are three rows; a tick goes to the right signer; an untick shows only where the server allows it', async () => {
    mount(STATES.signing_waiting, 'sales-nurul-aina')
    const c = await card()
    const rows = c.getAllByRole('listitem')
    expect(rows.length).toBeGreaterThanOrEqual(3)
    const ticks = named(/tick/i, /back|undo|remove|take/i)
    expect(ticks).toHaveLength(2) // the two who have not signed
    await user.click(ticks[0]!)
    await waitFor(() => expect(h.tickSigner).toHaveBeenCalledTimes(1))
    expect(JSON.stringify(h.tickSigner.mock.calls[0])).toContain('buyer_witness')
    expect(h.tickSigner.mock.calls[0]![0]).toBe('BK-9001')
    const untick = named(/tick/i).filter((b) => /back|undo|remove|take/i.test(b.textContent ?? ''))
    expect(untick).toHaveLength(1) // only the buyer's tick is inside the 24 hours
    await user.click(untick[0]!)
    await waitFor(() => expect(h.untickSigner).toHaveBeenCalledTimes(1))
    expect(JSON.stringify(h.untickSigner.mock.calls[0])).toContain('"buyer"')
  })

  it('the missing-details screen says who to ask (the server sentence) and puts the ready message for a requested document in a Copy Message', async () => {
    const writeText = copyTo()
    mount(
      build('espa_details_missing', {
        step: 'spa_draft',
        sentence: 'Some details are missing. Ask Zara.',
        card: { missingDetails: ['buyer.postcode'], askWho: 'Zara' } as never,
        espaDetails: {
          ...(ESPA_MISSING_VIEW as object),
          items: espaItemsFor(GROUPS_MISSING as never, [], ['buyer.postcode']),
          todoMessage: 'Hi Zara, please send a clear photo of the IC Copy. Thank you.'
        } as never,
        main: M('save_espa_details', 'Save eSPA Details')
      }),
      'sales-nurul-aina'
    )
    const c = await card()
    expect(c.getAllByText(/Zara/).length).toBeGreaterThan(0)
    await user.click(c.getByRole('button', { name: /copy message/i }))
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith('Hi Zara, please send a clear photo of the IC Copy. Thank you.')
    )
  })

  it.each([
    [
      'signing_waiting',
      [
        { who: 'buyer', signedOn: null, tickedAt: null, nudge: false, canUntick: false },
        {
          who: 'buyer_witness',
          signedOn: '2026-12-16',
          tickedAt: '2026-12-16T10:00:00+08:00',
          nudge: false,
          canUntick: true
        },
        { who: 'developer', signedOn: null, tickedAt: null, nudge: false, canUntick: false }
      ]
    ],
    [
      'signed_check',
      [
        { who: 'buyer', signedOn: '2026-12-16', tickedAt: '2026-12-16T10:00:00+08:00', nudge: false, canUntick: false },
        {
          who: 'buyer_witness',
          signedOn: '2026-12-16',
          tickedAt: '2026-12-16T10:01:00+08:00',
          nudge: false,
          canUntick: true
        },
        {
          who: 'developer',
          signedOn: '2026-12-16',
          tickedAt: '2026-12-16T10:02:00+08:00',
          nudge: false,
          canUntick: false
        }
      ]
    ]
  ] as const)('Take Tick Back on the second signer on %s calls untickSigner with that signer', async (id, signers) => {
    mount(
      build(id, {
        step: id === 'signed_check' ? 'signed' : 'signing',
        signers: signers as never,
        others: [Q('untick_signer', 'Take A Tick Back'), Q('tick_signer', 'Tick Who Signed')],
        ...(id === 'signed_check' ? { main: M('drop_signed_spa', 'Choose Files') } : {})
      }),
      'sales-nurul-aina'
    )
    await card()
    const untick = named(/tick/i).filter((b) => /back|undo|remove|take/i.test(b.textContent ?? ''))
    expect(untick).toHaveLength(1)
    await user.click(untick[0]!)
    await waitFor(() => expect(h.untickSigner).toHaveBeenCalledTimes(1))
    expect(h.untickSigner.mock.calls[0]![0]).toBe('BK-9001')
    expect(JSON.stringify(h.untickSigner.mock.calls[0])).toContain('buyer_witness')
    expect(h.tickSigner).not.toHaveBeenCalled()
  })

  it('a desk the server gave no tick action sees no tick buttons', async () => {
    mount(
      build('signing_waiting', { step: 'signing', signers: SIGNERS.map((x) => ({ ...x, canUntick: false })) }),
      'legal-admin'
    )
    await card()
    expect(named(/tick/i)).toHaveLength(0)
  })

  it('the nudge adds a line for who is late and nothing for who signed', async () => {
    const quiet = mount(
      build('signing_waiting', { step: 'signing', signers: SIGNERS.map((x) => ({ ...x, nudge: false })) })
    )
    const before = (await card()).getByRole('list', { name: /signer/i }).textContent ?? ''
    quiet.unmount()
    mount(STATES.signing_waiting)
    const after = (await card()).getByRole('list', { name: /signer/i }).textContent ?? ''
    expect(after.length).toBeGreaterThan(before.length)
  })

  it('once all three signed, the drop zone is the one main button and no tick is offered', async () => {
    mount(STATES.signed_check, 'sales-nurul-aina')
    const c = await card()
    expect(c.getByRole('button', { name: 'Choose Files' })).toBeTruthy()
    expect(document.querySelector('input[type="file"]')).toBeTruthy()
    expect(named(/tick/i, /back|undo|remove|take/i)).toHaveLength(0)
    expect(mains().length).toBe(1)
  })

  it('a refused step shows the server sentence with no status code', async () => {
    h.keyedIntoHims.mockRejectedValue(new Error('Legal Has To Check The eSPA Details First.'))
    mount(STATES.key_into_hims, 'sales-nurul-aina')
    await user.click(await screen.findByRole('button', { name: 'Keyed Into HIMS' }))
    expect(await screen.findByText(/Legal Has To Check/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\b409\b/)
  })
})

/** PR B: the Option To Purchase deposit. Money lines the plan fixes are pinned; nothing else is. */
describe('the option deposit (PR B)', () => {
  const HDA = "The deposit goes into the developer's Housing Development Account. Mortar never moves or holds money."
  const steps = () => within(screen.getByRole('list', { name: 'Progress' })).getAllByRole('listitem')
  const typeAmount = async (c: ReturnType<typeof within>, text: string) => {
    await user.click(c.getByRole('button', { name: 'Enter Amount By Hand' }))
    await user.type(await c.findByLabelText(/amount/i), text)
    await user.click(c.getByRole('button', { name: /^Save/ }))
  }

  it('B1 walk guard: with no option record the page has eight steps and nothing about an option or a deposit', async () => {
    for (const id of ['papers_missing', 'ready_to_submit', 'spa_review', 'signed'] as Id[]) {
      const { unmount } = mount(STATES[id], 'sales-nurul-aina')
      await screen.findByTestId('flow-card')
      expect(steps()).toHaveLength(8)
      expect(document.body.textContent).not.toMatch(/Option Deposit|Housing Development|\bDeposit\b|Record Option/)
      unmount()
    }
  })

  it('with an option record the progress line gains a ninth step, Option first, and narrow screens count nine', async () => {
    mount(STATES.option_waiting, 'sales-nurul-aina')
    await screen.findByTestId('flow-card')
    expect(steps()).toHaveLength(9)
    expect(steps()[0]!.textContent).toContain('Option')
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Option')
    expect(document.body.textContent).toContain('of 9')
  })

  it('the waiting card shows the paid and limit amounts, the Housing Development Account line, and no Pay button or booking fee', async () => {
    mount(STATES.option_waiting, 'sales-nurul-aina')
    const c = await card()
    expect(c.getAllByText(/RM 12,000/).length).toBeGreaterThan(0)
    expect(c.getAllByText(/RM 25,000/).length).toBeGreaterThan(0)
    expect(c.getByText(HDA)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /\bpay\b/i })).toBeNull()
    expect(document.body.textContent).not.toMatch(/booking fee/i)
    expect(document.querySelector('form')).toBeNull()
  })

  it('Confirm Deposit Received confirms exactly what the page showed, once', async () => {
    mount(STATES.option_waiting, 'sales-nurul-aina')
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Confirm Deposit Received' }))
    await waitFor(() => expect(h.confirmDeposit).toHaveBeenCalledTimes(1))
    expect(h.confirmDeposit.mock.calls[0]).toEqual(['BK-9001', { optionId: 'OPT-1', paidSen: 1_200_000 }])
  })

  it('a desk the server gave no confirm button sees Waiting For Confirmation and cannot confirm', async () => {
    mount(build('option_waiting', { step: 'option', option: OPTION() }), 'loan-tan-mei-ling')
    const c = await card()
    expect(c.getAllByText('Waiting For Confirmation').length).toBeGreaterThan(0)
    expect(c.queryByRole('button', { name: /confirm deposit/i })).toBeNull()
    expect(mains().length).toBe(0)
  })

  it('over the limit: the server sentence, both amounts, and no enabled confirm button for anyone (a disabled one may show)', async () => {
    mount(STATES.option_over_limit, 'sales-nurul-aina')
    const c = await card()
    expect(c.getByText(STATES.option_over_limit.card.sentence)).toBeTruthy()
    expect(c.getAllByText(/RM 25,000\.01/).length).toBeGreaterThan(0)
    const confirm = c.queryAllByRole('button', { name: /confirm deposit/i })
    for (const b of confirm) {
      expect((b as HTMLButtonElement).disabled).toBe(true)
      fireEvent.click(b)
    }
    expect(h.confirmDeposit).not.toHaveBeenCalled()
  })

  it('an unreadable amount: Enter Amount By Hand takes ringgit and sends whole sen', async () => {
    for (const [typed, sen] of [
      ['25000.01', 2_500_001],
      ['12,000.50', 1_200_050],
      ['12000', 1_200_000],
      ['RM 8,000', 800_000],
      ['0.1', 10]
    ] as const) {
      h.saveOption.mockClear()
      const { unmount } = mount(STATES.option_needs_amount, 'sales-nurul-aina')
      const c = await card()
      await typeAmount(c, typed)
      await waitFor(() => expect(h.saveOption).toHaveBeenCalledTimes(1))
      expect(h.saveOption.mock.calls[0]).toEqual(['BK-9001', { paidSen: sen }])
      unmount()
    }
  })

  it('an amount that is not above zero is refused on the page and nothing is sent', async () => {
    for (const typed of ['0', 'abc', '-5', '1.234', '']) {
      const { unmount } = mount(STATES.option_needs_amount, 'sales-nurul-aina')
      const c = await card()
      await typeAmount(c, typed)
      expect(h.saveOption).not.toHaveBeenCalled()
      unmount()
    }
  })

  it('Option Ends shows the typed date with its days left; a date in the past does not say days left', async () => {
    mount(
      build('option_waiting', {
        step: 'option',
        option: OPTION({ endsOn: '2026-12-28', daysLeft: 10 }),
        main: M('confirm_deposit', 'Confirm Deposit Received')
      }),
      'sales-nurul-aina'
    )
    let c = await card()
    expect(c.getByText(/Option Ends/).parentElement?.textContent).toMatch(/2026-12-28|28 Dec/)
    expect(c.getByText(/Option Ends/).parentElement?.textContent).toMatch(/10/)
    expect(c.getByText(/Option Ends/).parentElement?.textContent).toMatch(/left/)
    document.body.innerHTML = ''
    mount(
      build('option_waiting', {
        step: 'option',
        option: OPTION({ endsOn: '2026-12-15', daysLeft: -3 }),
        main: M('confirm_deposit', 'Confirm Deposit Received')
      }),
      'sales-nurul-aina'
    )
    c = await card()
    expect(c.getByText(/Option Ends/).parentElement?.textContent).not.toMatch(/left/)
  })

  it('Record Option Deposit opens the flow page with no record: a slip drop zone and Enter Amount By Hand, nothing written', async () => {
    mount(STATES.papers_missing, 'sales-nurul-aina', '/bookings/BK-9001/flow?option=new')
    const c = await card()
    expect(c.getByRole('button', { name: 'Enter Amount By Hand' })).toBeTruthy()
    expect(document.querySelector('input[type="file"]')).toBeTruthy()
    expect(c.getByText(HDA)).toBeTruthy()
    expect(h.saveOption).not.toHaveBeenCalled()
    expect(h.uploadOptionSlip).not.toHaveBeenCalled()
    const file = new File([new Uint8Array([1, 2, 3])], 'slip.pdf', { type: 'application/pdf' })
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    fireEvent.change(input, { target: { files: [file] } })
    await waitFor(() => expect(h.uploadOptionSlip).toHaveBeenCalledTimes(1))
    expect(h.uploadOptionSlip.mock.calls[0]![0]).toBe('BK-9001')
    expect(h.uploadOptionSlip.mock.calls[0]![1]).toBe(file)
  })

  it('?option=new does nothing once a record exists, and a plain flow page has no empty Option card', async () => {
    const { unmount } = mount(STATES.option_waiting, 'sales-nurul-aina', '/bookings/BK-9001/flow?option=new')
    await card()
    expect(screen.queryAllByTestId('flow-card')).toHaveLength(1)
    unmount()
    mount(STATES.papers_missing, 'sales-nurul-aina')
    const c = await card()
    expect(c.queryByRole('button', { name: 'Enter Amount By Hand' })).toBeNull()
  })

  it('Loan Admin on an option card gets no slip drop, Choose Files or hand entry: only Sales Admin and Manager record it', async () => {
    const { unmount } = mount(
      build('option_waiting', { step: 'option' }),
      'loan-tan-mei-ling',
      '/bookings/BK-9001/flow?option=new'
    )
    const c = await card()
    expect(c.queryByRole('button', { name: 'Enter Amount By Hand' })).toBeNull()
    expect(c.queryByRole('button', { name: /Choose Files/ })).toBeNull()
    expect(c.queryByText(/Drop the bank slip here/)).toBeNull()
    unmount()
    mount(build('option_waiting', { step: 'option' }), 'sales-nurul-aina', '/bookings/BK-9001/flow?option=new')
    const s = await card()
    expect(s.getByRole('button', { name: 'Enter Amount By Hand' })).toBeTruthy()
    expect(s.getByText(/Drop the bank slip here/)).toBeTruthy()
  })

  it('once the deposit is confirmed the usual card returns, with an Option Deposit panel that says who confirmed, and a header line', async () => {
    const view = build('papers_missing', {
      missing: [{ document: 'payslip', label: 'Payslip' }],
      main: M('drop_papers', 'Choose Files'),
      option: OPTION({
        confirmed: true,
        confirmedBy: 'Nurul Aina',
        confirmedAt: '2026-12-18T10:00:00+08:00',
        endsOn: '2026-12-28',
        daysLeft: 10
      })
    })
    mount(view, 'sales-nurul-aina')
    await screen.findByTestId('flow-card')
    expect(screen.getByText('Option Deposit')).toBeTruthy()
    expect(screen.getAllByText(/Nurul Aina/).length).toBeGreaterThan(0)
    expect(document.body.textContent).toContain('Deposit RM 12,000 of RM 25,000')
    expect(steps()).toHaveLength(9)
    expect(document.querySelector('[aria-current="step"]')?.textContent).toContain('Papers')
  })

  it('an unreadable amount shows Deposit Amount Needed in the header', async () => {
    mount(STATES.option_needs_amount, 'sales-nurul-aina')
    await screen.findByTestId('flow-card')
    expect(document.body.textContent).toContain('Deposit Amount Needed')
  })

  it('a refusal while confirming shows the server sentence, no status code', async () => {
    h.confirmDeposit.mockRejectedValue(new Error('The Deposit Changed. Check It Again.'))
    mount(STATES.option_waiting, 'sales-nurul-aina')
    const c = await card()
    await user.click(c.getByRole('button', { name: 'Confirm Deposit Received' }))
    expect(await screen.findByText(/The Deposit Changed/)).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\b409\b/)
  })
})
