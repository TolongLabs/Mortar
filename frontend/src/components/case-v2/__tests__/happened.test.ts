import { describe, expect, it } from 'vitest'
import type { CaseEvent, LoanApplication, Message } from '@mortar/core'
import { happened } from '../happened'

const event = (id: string, kind: CaseEvent['kind'], at: string, more: Partial<CaseEvent> = {}): CaseEvent => ({
  id,
  bookingId: 'BK-1',
  applicationId: null,
  track: 'sales',
  kind,
  occurredAt: at,
  recordedAt: at,
  reportedBy: 'Nurul Aina',
  verifiedBy: 'Nurul Aina',
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document: null,
  note: null,
  ...more
})
const email: Message = {
  id: 'MSG-1',
  bookingId: 'BK-1',
  channel: 'email',
  senderRole: 'banker',
  senderName: 'Kelvin Teo',
  language: 'en',
  sentAt: '2026-12-26T01:31:00+08:00',
  body: 'Still need the payslip.',
  origin: 'live'
}
const applications = [{ id: 'APP-1', bookingId: 'BK-1', bank: 'Apex Bank', banker: 'Kelvin Teo' }] as LoanApplication[]
const events = [
  event('b', 'booked', '2026-12-10T10:15:00+08:00'),
  event('p1', 'documents_received', '2026-12-12T08:05:00+08:00', { document: 'payslip' }),
  event('p2', 'documents_received', '2026-12-12T08:06:00+08:00', { document: 'ic_copy' }),
  event('p3', 'documents_received', '2026-12-14T09:00:00+08:00', { document: 'tax_form' }),
  event('s', 'loan_submitted', '2026-12-12T14:30:00+08:00', { applicationId: 'APP-1' })
]
const base = {
  events,
  messages: [email],
  applications,
  waiting: new Set<string>(),
  since: '2026-12-25T10:00:00+08:00',
  viewer: 'Tan Mei Ling'
}

describe('happened', () => {
  it('lists the steps newest first, papers of one day together, and names the bank', () => {
    expect(happened(base).map((i) => i.title)).toEqual([
      'Email From Kelvin Teo',
      'Tax Form Received',
      'Sent To Apex Bank',
      '2 Papers Received',
      'Booked'
    ])
  })
  it('lights only what arrived since the last look', () => {
    expect(
      happened(base)
        .filter((i) => i.isNew)
        .map((i) => i.id)
    ).toEqual(['MSG-1'])
    expect(happened({ ...base, since: email.sentAt }).some((i) => i.isNew)).toBe(false)
  })
  it('lights only the latest step on a first look, however much arrived that day', () => {
    const lit = (firstLook: boolean) =>
      happened({ ...base, since: '2026-12-01T00:00:00+08:00', firstLook })
        .filter((i) => i.isNew)
        .map((i) => i.id)
    expect(lit(false)).toHaveLength(5)
    expect(lit(true)).toEqual(['MSG-1'])
  })
  it('puts the booking last, even when another step carries the same time', () => {
    const same = event('s2', 'loan_submitted', '2026-12-10T10:15:00+08:00', { applicationId: 'APP-1' })
    const titles = happened({ ...base, events: [events[0]!, same], messages: [] }).map((i) => i.title)
    expect(titles).toEqual(['Sent To Apex Bank', 'Booked'])
  })
  it('keeps a seen message only while its reading waits for a check', () => {
    const seen = { ...base, since: '2026-12-26T09:00:00+08:00' }
    expect(happened(seen).some((i) => i.id === 'MSG-1')).toBe(false)
    expect(happened({ ...seen, waiting: new Set(['MSG-1']) })[0]).toMatchObject({ id: 'MSG-1', isNew: false })
  })
  it('lets the confirmed step stand for the message it came from, and carries the message', () => {
    const asked = event('r', 'documents_requested', '2026-12-26T01:31:00+08:00', {
      document: 'payslip',
      applicationId: 'APP-1',
      messageId: 'MSG-1'
    })
    const [first] = happened({ ...base, events: [...events, asked] })
    expect(first).toMatchObject({ title: 'Payslip Requested', detail: 'Apex Bank', message: email, isNew: true })
    expect(happened({ ...base, events: [...events, asked], viewer: 'Nurul Aina' })[0]!.isNew).toBe(false)
  })
  it('never lists a step nobody confirmed, or what our own side wrote', () => {
    const guess = event('g', 'loan_approved', '2026-12-26T02:00:00+08:00', { status: 'provisional' })
    const ours: Message = { ...email, id: 'MSG-2', senderRole: 'sales_agent', senderName: 'Nurul Aina' }
    const ids = happened({ ...base, events: [...events, guess], messages: [ours] }).map((i) => i.id)
    expect(ids).not.toContain('g')
    expect(ids).not.toContain('MSG-2')
  })
})
