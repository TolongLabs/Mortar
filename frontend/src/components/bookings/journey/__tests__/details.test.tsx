import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { REFERENCE_DATE, STORIES, summarizeCases, type CaseEvent } from '@mortar/core'
import { bookingJourney } from '@/components/bookings/bookingJourney'
import { journeyDetails, stopStatus } from '@/components/bookings/journey/details'
import { MilestoneIllustration } from '@/components/bookings/journey/MilestoneIllustrations'

const story = STORIES.find((s) => s.booking.id === 'BK-9002')!
/** The usual papers on file before the bank got the case, as the seeded demo has them (#642). */
const papers: CaseEvent[] = (
  ['payslip', 'epf_statement', 'bank_statement', 'ic_copy', 'employment_letter', 'tax_form'] as const
).map((document, i) => ({
  id: `EV-PAPER-9002-${i}`,
  bookingId: story.booking.id,
  applicationId: null,
  track: 'loan',
  kind: 'documents_received',
  occurredAt: '2026-09-02T10:00:00+08:00',
  recordedAt: '2026-09-02T10:05:00+08:00',
  reportedBy: 'Tan Mei Ling',
  verifiedBy: 'Tan Mei Ling',
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document,
  note: null
}))
const seededEvents = [...story.events, ...papers]
const summary = summarizeCases(
  {
    bookings: [story.booking],
    applications: story.applications,
    events: seededEvents,
    tasks: []
  },
  REFERENCE_DATE
)[0]!
const model = bookingJourney({
  booking: story.booking,
  summary,
  events: seededEvents,
  applications: story.applications,
  referenceDate: REFERENCE_DATE
})
const stop = (id: string) => model.stops.find((s) => s.id === id)!

describe('journeyDetails', () => {
  it('words the awaited approval without claiming it happened', () => {
    const copy = journeyDetails(stop('loan_approved'), model)
    expect(copy.title).toBe('Loan Approved · Awaiting Decision')
    expect(copy.lines).toContain('Approval Date: \u2014')
    expect(copy.lines.some((l) => l.startsWith('Banker: ') && l.includes('Crestline Bank'))).toBe(true)
    expect(copy.lines.some((l) => l.startsWith('Desk: '))).toBe(false)
    expect(copy.lines).toContain(`Follow-Up: ${story.booking.loanOwner}`)
    expect(copy.rule).toBe(
      'No update has been recorded in the 8 calendar days since submission. Approval has not been confirmed.'
    )
  })

  it('lists the rejected first bank under the resubmission', () => {
    const copy = journeyDetails(stop('loan_submitted'), model)
    expect(copy.title).toBe('Loan Submitted · Done')
    expect(copy.lines).toContain('Malayan Trust Bank: 3 Sep → rejected 8 Sep (5 calendar days).')
  })

  it('says how long a settled stop took and quotes its update', () => {
    const copy = journeyDetails(stop('booked'), model)
    expect(copy.lines).toContain('Update: Booking confirmed')
    expect(copy.rule).toBe('2 calendar days to the first bank submission.')
  })

  it('names the desk and the missing receipt for an unproven stop', () => {
    // The story without its papers on file: papers come before the bank (#642).
    const bare = bookingJourney({
      booking: story.booking,
      summary: summarizeCases(
        { bookings: [story.booking], applications: story.applications, events: story.events, tasks: [] },
        REFERENCE_DATE
      )[0]!,
      events: story.events,
      applications: story.applications,
      referenceDate: REFERENCE_DATE
    })
    const docs = bare.stops.find((s) => s.id === 'documents')!
    expect(stopStatus(docs)).toBe('Collecting Documents')
    const copy = journeyDetails(docs, bare)
    expect(copy.lines).toContain(`Desk: ${story.booking.loanOwner}`)
    expect(copy.rule).toBe('Later work is recorded, but no document receipt is on the log.')
  })
})

describe('MilestoneIllustration', () => {
  it.each(['booked', 'documents', 'loan_submitted', 'loan_approved', 'spa_signed'] as const)(
    'draws %s as a decorative, namespaced SVG',
    (id) => {
      const { container } = render(<MilestoneIllustration id={id} />)
      const svg = container.querySelector('svg')!
      expect(svg.getAttribute('aria-hidden')).toBe('true')
      expect(svg.getAttribute('viewBox')).toBe('0 0 96 96')
      expect(container.querySelectorAll('.journey-art-ground')).toHaveLength(1)
      expect(container.querySelector('.outline')).toBeNull()
    }
  )
})
