/**
 * The tour's words, held to what Mortar's own rules make of the practice copy.
 * Each claim a step makes about Lim's booking is checked against the case as
 * the app derives it at that step, so a change to a rule that makes a step
 * untrue fails here, not in front of a newcomer.
 */
import { describe, expect, it } from 'vitest'
import {
  analyse,
  ballInCourt,
  bookingJourney,
  bookingOpening,
  buildAskContext,
  compareNearby,
  currentCaseAssignee,
  DEFAULT_PROJECT_SETTINGS,
  forecastInsights,
  journeySteps,
  papersRequestDraft,
  profileFor,
  shiftDates,
  summarizeCases,
  usualPapers,
  type Snapshot
} from '@mortar/core'
import {
  dayOf,
  practiceProject,
  practiceSnapshot,
  practiceSnapshotFor,
  STORY_BOOKING,
  type Beat
} from '../story/practiceCopy'
import { TOUR_STEPS } from '../story/script'

const project = practiceProject('2026-12-17')
const at = (beat: Beat) => practiceSnapshot(project, beat)
const lim = (snapshot: Snapshot) =>
  summarizeCases(snapshot, snapshot.meta.referenceDate).find((entry) => entry.bookingId === STORY_BOOKING)!
const booking = project.storyBookings.find((entry) => entry.id === STORY_BOOKING)!
const sees = (beat: Beat, profileId: string) =>
  practiceSnapshotFor(project, beat, profileFor(profileId)!).bookings.some((entry) => entry.id === STORY_BOOKING)
const step = (title: string) => TOUR_STEPS.find((entry) => entry.title === title)!

describe('the tour tells the truth about the practice copy', () => {
  it('opens on a quiet booking whose reading Nurul has not confirmed yet', () => {
    const quiet = lim(at('quiet'))
    expect(quiet.daysSinceEvidence).toBeGreaterThanOrEqual(10)
    expect(quiet.buyerConcern).toBe(false)
    expect(step('It Has Already Looked').who.name).toBe('Nurul Aina')
  })

  it('opens Lim’s thread with his stage and shows a reminder proposal due tomorrow after confirmation', () => {
    const nurulQuiet = practiceSnapshotFor(project, 'quiet', profileFor('sales-nurul-aina')!)
    const opening = bookingOpening(buildAskContext(nurulQuiet), STORY_BOOKING)
    expect(opening.stands).toMatch(/^With The Bank/)
    const afterConfirm = practiceSnapshotFor(project, 'doubt-confirmed', profileFor('sales-nurul-aina')!)
    expect(shiftDates(afterConfirm.meta.referenceDate, 1)).toBe('2026-12-14')
  })

  it('matches the banker email to Lim’s booking as a waiting reading on Mei Ling’s Today', () => {
    const meiLing = practiceSnapshotFor(project, 'bank-asks', profileFor('loan-tan-mei-ling')!)
    const email = meiLing.messages.find((m) => m.bookingId === STORY_BOOKING && m.channel === 'email')
    expect(email?.senderRole).toBe('banker')
    const event = meiLing.events.find((e) => e.messageId === email?.id)
    expect(event?.status).toBe('provisional')
    expect(event?.document).toBe('payslip')
  })

  it('drafts the missing payslip message in English and Bahasa Malaysia from the booking', () => {
    const meiLing = practiceSnapshotFor(project, 'ask-confirmed', profileFor('loan-tan-mei-ling')!)
    const limBooking = meiLing.bookings.find((b) => b.id === STORY_BOOKING)!
    const limSummary = lim(meiLing)
    const needed = usualPapers(
      limBooking,
      limSummary,
      meiLing.events.filter((e) => e.bookingId === STORY_BOOKING)
    )
      .filter((p) => p.state === 'needed')
      .map((p) => p.document)
    expect(needed).toEqual(['payslip'])
    expect(papersRequestDraft(limBooking, needed, 'en')?.text).toContain('Payslip')
    expect(papersRequestDraft(limBooking, needed, 'ms')?.text).toContain('slip gaji')
  })

  it('draws every stage as done after signing, and computes the nearby comparison from records', () => {
    const signed = practiceSnapshotFor(project, 'signed', profileFor('sales-nurul-aina')!)
    const limBooking = signed.bookings.find((b) => b.id === STORY_BOOKING)!
    const journey = bookingJourney({
      booking: limBooking,
      summary: lim(signed),
      events: signed.events.filter((e) => e.bookingId === STORY_BOOKING),
      applications: signed.applications,
      referenceDate: signed.meta.referenceDate
    })
    expect(journeySteps(journey).every((s) => s.state === 'done')).toBe(true)
    const manager = practiceSnapshotFor(project, 'next-morning', profileFor('manager')!)
    const { analysis } = analyse('nearby_projects', manager)
    expect(analysis.table.rows.length).toBeGreaterThan(1)
    expect(analysis.bars.rows.length).toBe(analysis.table.rows.length)
  })

  it('changes the plan to calling Lim, named to Nurul, once she confirms', () => {
    const before = ballInCourt(lim(at('quiet')))
    const after = ballInCourt(lim(at('doubt-confirmed')))
    expect(before.nextMove).toBe('chase_banker')
    expect(after.nextMove).toBe('call_buyer')
    expect(currentCaseAssignee(booking, lim(at('doubt-confirmed')))?.name).toBe('Nurul Aina')
  })

  it('compares honestly: the nearest home is cheaper and ready later, and the sentence says so', () => {
    const { sentence, rows } = compareNearby(booking, DEFAULT_PROJECT_SETTINGS)
    const [own, nearest] = rows
    expect(nearest.perSqftRm).toBeLessThan(own.perSqftRm!)
    const months = (on: string) => Number(on.slice(0, 4)) * 12 + Number(on.slice(5, 7))
    // Both captions say two years.
    expect(months(nearest.readyOn) - months(own.readyOn)).toBe(24)
    expect(sentence).toContain('less per sq ft')
  })

  it('moves the wait from the bank to Lim’s payslips once Mei Ling confirms the email', () => {
    expect(ballInCourt(lim(at('bank-asks'))).holder).toBe('bank')
    const asked = lim(at('ask-confirmed'))
    expect(ballInCourt(asked).holder).toBe('buyer')
    expect(asked.outstandingDocuments).toContain('payslip')
  })

  it('files the payslip by itself, and holds the approval until a person confirms it', () => {
    expect(lim(at('payslip-in')).outstandingDocuments).not.toContain('payslip')
    expect(lim(at('bank-approves')).stage).toBe('loan_applied')
    expect(lim(at('approval-confirmed')).stage).toBe('lo_issued')
  })

  it('hands the case to Arvind by itself, with no one telling him', () => {
    expect(sees('bank-asks', 'legal-admin')).toBe(false)
    expect(sees('at-legal', 'legal-admin')).toBe(true)
    expect(sees('at-legal', 'loan-tan-mei-ling')).toBe(false)
  })

  it('counts the signing only after Arvind confirms the signed SPA', () => {
    // Read off the steps themselves, so moving a caption to another moment fails here.
    expect(lim(at(step('The Signature').beat)).spaSigned).toBe(false)
    expect(lim(at(step('Now It Is Sold').beat)).spaSigned).toBe(true)
    expect(sees('signed', 'sales-nurul-aina')).toBe(true)
  })

  it('shows Robert a forecast in which Lim now counts as signed', () => {
    const now = at('next-morning')
    const day = now.meta.referenceDate
    const unsigned = {
      ...now,
      events: now.events.filter((event) => !(event.bookingId === STORY_BOOKING && event.kind === 'spa_signed'))
    }
    const signed = forecastInsights(now, day)
    expect(signed.forecast.expectedSignings).toBeGreaterThan(0)
    expect(signed.forecast.liveBookings).toBe(forecastInsights(unsigned, day).forecast.liveBookings - 1)
  })

  it('keeps every other booking exactly as the demo seeds it, moved only to the story’s day', () => {
    const others = (snapshot: Snapshot) => snapshot.events.filter((event) => event.bookingId !== STORY_BOOKING)
    // Lim's own papers belong to his story (the practice copy writes them, #642), so only the others are compared.
    const seeded = [
      ...project.dataset.events,
      ...project.papers,
      ...project.others.flatMap((story) => story.events)
    ].filter((event) => event.bookingId !== STORY_BOOKING)
    expect(others(at('payslip-in'))).toEqual(seeded)
    expect(others(at('next-morning'))).toEqual(shiftDates(seeded, dayOf('next-morning') - dayOf('payslip-in')))
    expect(at('quiet').bookings).toHaveLength(at('next-morning').bookings.length)
  })

  it('keeps every seeded receipt for Lim before his first submission, at two different todays', () => {
    for (const today of ['2026-12-17', '2026-10-19']) {
      for (const beat of ['bank-asks', 'next-morning'] as const) {
        const snapshot = practiceSnapshot(practiceProject(today), beat)
        const limEvents = snapshot.events.filter((event) => event.bookingId === STORY_BOOKING)
        const sent = limEvents
          .filter((event) => event.kind === 'loan_submitted' && event.status === 'confirmed')
          .map((event) => event.occurredAt)
          .sort()[0]!
        expect(sent, `${today} ${beat}`).toBeDefined()
        // The seeded papers only: the payslip the story files on day 5 is newer by design.
        const receipts = limEvents.filter((event) => event.kind === 'documents_received' && event.id.startsWith('EV-P'))
        expect(receipts, `${today} ${beat}`).toHaveLength(6)
        for (const receipt of receipts) expect(receipt.occurredAt < sent, `${today} ${beat} ${receipt.id}`).toBe(true)
      }
    }
  })
})
