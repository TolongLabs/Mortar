/** Practice answers for Mortar AI chat, brief, and proposal approval in the Guided Tour. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FORECAST_CARD_QUESTIONS, analyse, briefRows, shiftDates, startOfYesterday } from '@mortar/core'
import { ApiError, type AssistantAbout, type AssistantStreamEvent } from '@/lib/api'
import { practiceProject, practiceSnapshot, STORY_BOOKING } from './practiceCopy'
import { createPracticeServer, PRACTICE_APPROVE_ID } from './practiceServer'

const project = practiceProject('2026-12-17')

describe('practiceServer chat, brief, and approval', () => {
  afterEach(() => vi.restoreAllMocks())

  it('computes GET /api/brief from the practice snapshot with core briefRows', async () => {
    const snap = practiceSnapshot(project, 'doubt-confirmed')
    const serve = createPracticeServer(() => snap)
    const now = new Date(Date.parse(`${snap.meta.referenceDate}T23:59:59+08:00`))
    const expected = briefRows(snap, startOfYesterday(now), now)
    const brief = (await serve('/api/brief')) as { first: boolean; rows: typeof expected; ready: unknown[] }
    expect(brief.rows).toEqual(expected)
    expect(brief.rows.some((r) => r.bookingId === STORY_BOOKING)).toBe(true)
    expect(brief.ready).toEqual([])
  })

  it('does not include unconfirmed readings as confirmed brief rows', async () => {
    const snap = practiceSnapshot(project, 'bank-asks')
    const serve = createPracticeServer(() => snap)
    const brief = (await serve('/api/brief')) as { rows: { bookingId: string }[] }
    expect(brief.rows.some((r) => r.bookingId === STORY_BOOKING)).toBe(false)
  })

  it('returns a reminder proposal for Lim due tomorrow on step 8', async () => {
    const snap = practiceSnapshot(project, 'doubt-confirmed')
    const serve = createPracticeServer(() => snap)
    const events = (await serve('/api/assistant/stream', {
      method: 'POST',
      body: JSON.stringify({
        question: 'Add a reminder to call Lim tomorrow',
        bookingId: STORY_BOOKING,
        persona: 'sales-admin'
      })
    })) as AssistantStreamEvent[]
    const action = events.find((e) => e.type === 'action')
    expect(action).toBeTruthy()
    if (action?.type === 'action') {
      expect(action.action.id).toBe(PRACTICE_APPROVE_ID)
      expect(action.action.kind).toBe('propose_add_task')
      expect(action.action.bookingId).toBe(STORY_BOOKING)
      expect(action.action.dueOn).toBe(shiftDates(snap.meta.referenceDate, 1))
    }
    expect(events.some((e) => e.type === 'answer')).toBe(true)
  })

  it('approves only the practice proposal id and notifies the stage callback', async () => {
    const onApprove = vi.fn()
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const serve = createPracticeServer(() => practiceSnapshot(project, 'doubt-confirmed'), onApprove)
    const res = await serve(`/api/assistant/actions/${PRACTICE_APPROVE_ID}/approve`, { method: 'POST' })
    expect(res).toEqual({ ok: true })
    expect(onApprove).toHaveBeenCalledTimes(1)
    expect(errors).not.toHaveBeenCalled()

    await expect(serve('/api/assistant/actions/unknown-id/approve', { method: 'POST' })).rejects.toBeInstanceOf(
      ApiError
    )
    expect(errors).toHaveBeenCalledWith(
      'The Guided Tour has no practice answer for POST /api/assistant/actions/unknown-id/approve'
    )
  })

  it('builds the missing payslip message block in EN and MS from core on step 13', async () => {
    const snap = practiceSnapshot(project, 'ask-confirmed')
    const serve = createPracticeServer(() => snap)
    const events = (await serve('/api/assistant/stream', {
      method: 'POST',
      body: JSON.stringify({
        question: 'Write a message to the buyer for the missing paper',
        bookingId: STORY_BOOKING,
        persona: 'loan-admin'
      })
    })) as AssistantStreamEvent[]
    const block = events.find((e) => e.type === 'block')
    if (block?.type !== 'block' || block.block.kind !== 'buyer_message') throw new Error('no buyer_message block')
    expect(block.block.bookingId).toBe(STORY_BOOKING)
    expect(block.block.en).toContain('Payslip')
    expect(block.block.ms).toContain('slip gaji')
  })

  it('builds the signed booking progress block from core on step 20', async () => {
    const snap = practiceSnapshot(project, 'signed')
    const serve = createPracticeServer(() => snap)
    const events = (await serve('/api/assistant/stream', {
      method: 'POST',
      body: JSON.stringify({
        question: 'Where does Lim stand now?',
        bookingId: STORY_BOOKING,
        persona: 'sales-admin'
      })
    })) as AssistantStreamEvent[]
    const block = events.find((e) => e.type === 'block')
    if (block?.type !== 'block' || block.block.kind !== 'booking_progress') throw new Error('no booking_progress block')
    expect(block.block.bookingId).toBe(STORY_BOOKING)
    expect(block.block.steps.every((s) => s.state === 'done')).toBe(true)
  })

  it('builds the nearby projects analysis block from core on step 24', async () => {
    const snap = practiceSnapshot(project, 'next-morning')
    const serve = createPracticeServer(() => snap)
    const events = (await serve('/api/assistant/stream', {
      method: 'POST',
      body: JSON.stringify({
        question: FORECAST_CARD_QUESTIONS.nearby_projects,
        persona: 'manager'
      })
    })) as AssistantStreamEvent[]
    const block = events.find((e) => e.type === 'block')
    const expected = analyse('nearby_projects', snap).analysis
    if (block?.type !== 'block' || block.block.kind !== 'analysis') throw new Error('no analysis block')
    expect(block.block.takeaway).toBe(expected.takeaway)
    expect(block.block.table).toEqual(expected.table)
    expect(block.block.bars).toEqual(expected.bars)
  })

  it('draws the reading a row or a step asks about, by its ids alone', async () => {
    const serve = createPracticeServer(() => practiceSnapshot(project, 'bank-asks'))
    const ask = (about: AssistantAbout) =>
      serve('/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({ question: 'What did Kelvin Teo send us?', bookingId: STORY_BOOKING, about })
      }) as Promise<AssistantStreamEvent[]>
    const [first, second] = await ask({ kind: 'reading', bookingId: STORY_BOOKING, eventId: 'EV-9004-asked' })
    expect(first).toEqual({
      type: 'block',
      block: {
        kind: 'reading',
        bookingId: STORY_BOOKING,
        messageId: 'MSG-9004-5',
        eventId: 'EV-9004-asked',
        drawnAt: expect.any(String)
      }
    })
    expect(second?.type).toBe('answer')
    await expect(ask({ kind: 'reading', bookingId: STORY_BOOKING, eventId: 'EV-none' })).rejects.toMatchObject({
      status: 503
    })
  })

  it('refuses unknown stream questions with 503 so scripted answers fall back cleanly', async () => {
    const serve = createPracticeServer(() => practiceSnapshot(project, 'quiet'))
    await expect(
      serve('/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({ question: 'Which documents are we still chasing?', persona: 'sales-admin' })
      })
    ).rejects.toMatchObject({ status: 503 })
  })

  it('refuses routes removed with the old tour steps', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const serve = createPracticeServer(() => practiceSnapshot(project, 'quiet'))
    for (const path of ['/api/connections', '/api/connections/email', '/api/oauth/apps', '/api/layouts']) {
      await expect(serve(path), path).rejects.toBeInstanceOf(ApiError)
    }
    expect(errors).toHaveBeenCalledTimes(4)
  })
})
