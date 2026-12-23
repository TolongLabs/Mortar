/** What a row of the first view answers with: the reading with its decision, and the next step. */
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { profileFor, type CaseEvent, type Snapshot, type Task } from '@mortar/core'
import { MessagesPanel } from '@/components/bookings/MessagesPanel'
import { ApiError, type NextStepBlock as NextStepBlockData } from '@/lib/api'
import { PersonaProvider } from '@/lib/persona'
import { practiceProject, practiceSnapshotFor, STORY_BOOKING, type Beat } from '@/tour/story/practiceCopy'
import { NextStepBlock } from '../NextStepBlock'
import { ReadingBlock } from '../ReadingBlock'

const mocks = vi.hoisted(() => ({
  snapshot: null as unknown,
  refresh: vi.fn(),
  review: vi.fn(),
  success: vi.fn(),
  error: vi.fn()
}))

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: mocks.snapshot, loading: false, error: null, refresh: mocks.refresh })
}))
vi.mock('@/lib/api', async (actual) => ({
  ...(await actual<typeof import('@/lib/api')>()),
  reviewEvent: mocks.review
}))
vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: mocks.success, error: mocks.error, info: vi.fn() }
}))

const project = practiceProject('2026-12-17')
const MEI_LING = profileFor('loan-tan-mei-ling')!
const at = (beat: Beat) => practiceSnapshotFor(project, beat, MEI_LING)
const ASKED = 'EV-9004-asked'
const withEvent = (snapshot: Snapshot, change: Partial<CaseEvent>): Snapshot => ({
  ...snapshot,
  events: snapshot.events.map((e) => (e.id === ASKED ? { ...e, ...change } : e))
})

const page = (children: React.ReactNode) => (
  <MemoryRouter>
    <PersonaProvider initialPersona="loan-admin">{children}</PersonaProvider>
  </MemoryRouter>
)
/** Made anew each time, so drawing it again reads the records again. */
const reading = () =>
  page(
    <ReadingBlock
      block={{
        kind: 'reading',
        bookingId: STORY_BOOKING,
        messageId: 'MSG-9004-5',
        eventId: ASKED,
        drawnAt: '2026-12-17T10:00:00+08:00'
      }}
    />
  )
const card = () => screen.getByRole('region', { name: `Reading For ${STORY_BOOKING}` })
const choices = (el: HTMLElement) =>
  within(el)
    .getAllByRole('button')
    .map((b) => b.textContent)
const press = (name: string) => act(async () => void fireEvent.click(within(card()).getByRole('button', { name })))

beforeEach(() => {
  mocks.snapshot = at('bank-asks')
  mocks.refresh.mockReset().mockResolvedValue(undefined)
  mocks.review.mockReset().mockResolvedValue({})
  mocks.success.mockReset()
  mocks.error.mockReset()
})

describe('ReadingBlock', () => {
  it('shows the message as sent, marks only the bank it named, and what a Confirm would change', () => {
    render(reading())
    expect(card().textContent).toContain('Kelvin TeoBanker · Email')
    const sent = card().querySelector('blockquote')!
    const message = (mocks.snapshot as Snapshot).messages.find((m) => m.id === 'MSG-9004-5')!
    expect(sent.textContent).toBe(message.body)
    expect([...sent.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual(['Apex Bank'])
    expect(card().textContent).toContain('Documents Requested · Payslip')
    const change = within(card()).getByLabelText('What This Booking Waits For')
    expect(change.textContent).toBe(
      'Waits Now ForApex Bank To Decide On The LoanIf You ConfirmPayslip To Be Sent To Apex Bank'
    )
    expect(mocks.review).not.toHaveBeenCalled()
  })

  it('offers the choices of the booking page and names the same bank', () => {
    const snapshot = at('bank-asks')
    const view = render(reading())
    const here = choices(card())
    expect(within(card()).getByText('Updates').parentElement!.textContent).toBe('Updates Apex Bank')
    view.unmount()
    const about = <T extends { bookingId: string }>(rows: T[]) => rows.filter((row) => row.bookingId === STORY_BOOKING)
    render(
      page(
        <MessagesPanel
          messages={snapshot.messages.filter((m) => m.id === 'MSG-9004-5')}
          extractions={new Map(snapshot.extractions.map((e) => [e.messageId, e]))}
          events={about(snapshot.events)}
          applications={about(snapshot.applications)}
          reviewer={MEI_LING.name}
          onChanged={async () => {}}
        />
      )
    )
    expect(screen.getByText('Updates').parentElement!.textContent).toBe('Updates Apex Bank')
    expect(here).toContain('Confirm')
    expect([...here].sort()).toEqual(choices(document.body).sort())
  })

  it('confirms only on a press, as that person, then shows the outcome with the focus on it', async () => {
    const view = render(reading())
    mocks.refresh.mockImplementation(async () => {
      // As the server writes it: the reading's status and who decided, and nothing else.
      mocks.snapshot = withEvent(at('bank-asks'), { status: 'confirmed', verifiedBy: MEI_LING.name })
    })
    await press('Confirm')
    expect(mocks.review.mock.calls).toEqual([
      [ASKED, { decision: 'confirm', reviewer: MEI_LING.name, appointmentOn: undefined }]
    ])
    view.rerender(reading())
    expect(within(card()).getByText('Confirmed')).toBeTruthy()
    expect(document.activeElement?.textContent).toBe(`ConfirmedBy ${MEI_LING.name}`)
    expect(within(card()).queryByRole('button', { name: 'Confirm' })).toBeNull()
    // What the card said a Confirm would change is what changed.
    expect(card().textContent).toContain('Waits Now For: Payslip To Be Sent To Apex Bank')
  })

  it('says the server’s own words for a refusal and reads the records again', async () => {
    mocks.review.mockRejectedValue(new ApiError('This update was already reviewed.', 409))
    render(reading())
    await press('Dismiss')
    expect(mocks.review.mock.calls[0]![1]).toMatchObject({ decision: 'dismiss' })
    expect(mocks.error).toHaveBeenCalledWith('This update was already reviewed.')
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
    expect(within(card()).getByRole('button', { name: 'Confirm' })).toBeTruthy()
  })

  it.each([
    ['Dismissed', { status: 'superseded' as const, verifiedBy: 'Tan Mei Ling' }],
    ['Replaced', { status: 'superseded' as const, verifiedBy: null, kind: 'loan_rejected' as const }]
  ])('reads %s back from the records, with nothing left to press', (outcome, change) => {
    mocks.snapshot = withEvent(at('bank-asks'), change)
    render(reading())
    expect(within(card()).getByText(outcome)).toBeTruthy()
    expect(within(card()).queryAllByRole('button')).toEqual([])
    // Read back, so the keyboard stays where the person has it.
    expect(document.activeElement).toBe(document.body)
  })

  it('says so when the message left the booking', () => {
    const snapshot = at('bank-asks')
    mocks.snapshot = { ...snapshot, messages: snapshot.messages.filter((m) => m.id !== 'MSG-9004-5') }
    render(reading())
    expect(card().textContent).toContain('This message is no longer on the booking.')
    expect(card().querySelector('blockquote')).toBeNull()
  })
})

describe('NextStepBlock', () => {
  const block: NextStepBlockData = {
    kind: 'next_step',
    bookingId: STORY_BOOKING,
    why: 'Buyer is doubting',
    whyKind: 'buyer_doubting',
    channel: 'call',
    sentence: 'Call Lim Wei Keat: a concern is waiting for an answer.',
    say: 'Hi Lim, can we speak today?',
    waited: { days: 12, limit: 7 },
    steps: [
      { label: 'Booked', state: 'done' },
      { label: 'Documents', state: 'current' },
      { label: 'SPA Signed', state: 'to_come' }
    ],
    closed: null,
    drawnAt: '2026-12-17T10:00:00+08:00'
  }
  const draw = (change: Partial<NextStepBlockData> = {}) => {
    render(page(<NextStepBlock block={{ ...block, ...change }} />))
    return screen.getByRole('region', { name: `Next Step For ${STORY_BOOKING}` })
  }

  it('says who, why first, where the booking stands and how far over the limit it is', () => {
    const el = draw()
    expect(el.textContent).toContain('Why first: Buyer is doubting')
    expect(within(el).getByText(block.sentence)).toBeTruthy()
    const steps = within(el).getByRole('list', { name: 'Booking Journey' })
    expect(steps.querySelector('[aria-current="step"]')!.textContent).toBe('Documents: In Progress')
    expect(el.textContent).toContain('No update for 12 days. The limit is 7 days.')
    expect(
      within(el)
        .getByRole('link', { name: /^Call Lim/ })
        .getAttribute('href')
    ).toBe(`/api/bookings/${STORY_BOOKING}/call`)
  })

  it('turns red on the day the rule calls it stalled, not the day after', () => {
    const red = () => document.querySelector('.stroke-v2-danger-fg')
    const { rerender } = render(page(<NextStepBlock block={{ ...block, waited: { days: 6, limit: 7 } }} />))
    expect(red()).toBeNull()
    rerender(page(<NextStepBlock block={{ ...block, waited: { days: 7, limit: 7 } }} />))
    expect(red()).toBeTruthy()
  })

  it('copies what to say', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    const el = draw()
    await act(async () => void fireEvent.click(within(el).getByRole('button', { name: 'Copy What To Say' })))
    expect(writeText).toHaveBeenCalledWith(block.say)
  })

  it('leaves out the wait with no rule running, the words with none written, and buttons with nobody to reach', () => {
    const el = draw({ waited: null, say: null, channel: null, closed: 'cancelled' })
    expect(el.textContent).not.toContain('limit')
    expect(within(el).queryByText('What To Say')).toBeNull()
    expect(within(el).queryByRole('link', { name: /^(Call|WhatsApp)/ })).toBeNull()
    expect(within(el).getByText('Cancelled')).toBeTruthy()
    expect(el.textContent).not.toContain('Why first')
  })

  it('offers no call to the buyer when it is the bank that is silent', () => {
    const el = draw({ whyKind: 'bank_silent', why: 'Bank is silent' })
    expect(within(el).queryByRole('link', { name: /^(Call|WhatsApp)/ })).toBeNull()
  })

  it('lists the person’s own open tasks on the booking as they are now', () => {
    const snapshot = at('bank-asks')
    const task = (id: string, change: Partial<Task>): Task => ({
      id,
      bookingId: STORY_BOOKING,
      action: 'call_buyer',
      title: id,
      ownerRole: 'loan_admin',
      ownerName: MEI_LING.name,
      dueOn: '2026-12-20',
      status: 'open',
      origin: 'staff',
      createdAt: '2026-12-01T00:00:00.000Z',
      completedAt: null,
      ...change
    })
    mocks.snapshot = {
      ...snapshot,
      tasks: [task('Mine', {}), task('Closed', { status: 'done' }), task('Elsewhere', { bookingId: 'BK-9001' })]
    }
    const rows = within(within(draw()).getByRole('list', { name: 'Your Open Tasks' })).getAllByRole('listitem')
    expect(rows.map((row) => row.textContent)).toEqual(['MineDue 20 Dec 2026'])
  })
})
