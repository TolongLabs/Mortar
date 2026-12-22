import { describe, expect, test } from 'vitest'
import { briefRows, startOfYesterday, STORIES } from './index'
import type { CaseEvent, Snapshot } from './types'

const booking = { ...STORIES[0]!.booking, id: 'BK-1', financing: undefined }
const other = { ...booking, id: 'BK-2', unit: 'A-99-10' }
const since = new Date('2026-09-18T09:00:00+08:00')
const now = new Date('2026-09-18T12:00:00+08:00')

let n = 0
const event = (over: Partial<CaseEvent>): CaseEvent => ({
  id: `EV-${n++}`,
  bookingId: 'BK-1',
  applicationId: null,
  track: 'sales',
  kind: 'buyer_contacted',
  occurredAt: '2026-09-18T10:00:00+08:00',
  recordedAt: '2026-09-18T10:00:00+08:00',
  reportedBy: 'Nurul Aina',
  verifiedBy: 'Nurul Aina',
  status: 'confirmed',
  source: 'staff',
  messageId: null,
  document: null,
  note: null,
  ...over
})

const rows = (events: CaseEvent[]) =>
  briefRows(
    {
      meta: { seed: 1, referenceDate: '2026-09-18', resetAt: null },
      bookings: [booking, other],
      applications: [],
      events,
      messages: [],
      playbooks: [],
      tasks: [],
      extractions: [],
      signals: [],
      nextActions: []
    } satisfies Snapshot,
    since,
    now
  )

const paper = (document: CaseEvent['document'], over: Partial<CaseEvent> = {}) =>
  event({ kind: 'documents_received', track: 'loan', document, ...over })

describe('briefRows', () => {
  test('keeps only confirmed events recorded after since and nothing still ahead of now', () => {
    const ahead = '2026-09-18T15:00:00+08:00'
    expect(
      rows([
        event({ recordedAt: '2026-09-18T09:00:00+08:00' }),
        event({ status: 'provisional' }),
        event({ status: 'disputed' }),
        event({ status: 'superseded' }),
        event({ recordedAt: ahead }),
        event({ occurredAt: ahead })
      ])
    ).toEqual([])
    expect(rows([event({ recordedAt: '2026-09-18T12:00:00+08:00' })])).toHaveLength(1)
  })

  test('groups the papers of one booking and names what is still missing', () => {
    expect(
      rows([
        paper('payslip'),
        paper('epf_statement'),
        paper('employment_letter'),
        paper('bank_statement', { recordedAt: '2026-09-01T10:00:00+08:00' }),
        paper('ic_copy', { recordedAt: '2026-09-01T10:00:00+08:00' })
      ])
    ).toEqual([
      {
        bookingId: 'BK-1',
        line: 'Payslip, EPF Statement and Employment Letter received. Tax Form still missing.',
        at: '2026-09-18T10:00:00+08:00'
      }
    ])
  })

  test('says one thing about each paper: the last one', () => {
    const request = (document: CaseEvent['document'], occurredAt: string) =>
      event({ kind: 'documents_requested', track: 'loan', document, occurredAt })
    const line = (events: CaseEvent[]) => rows(events)[0]!.line
    expect(line([paper('payslip'), request('payslip', '2026-09-18T11:00:00+08:00')])).toBe('Payslip requested.')
    expect(line([request('payslip', '2026-09-18T09:30:00+08:00'), paper('payslip')])).toBe(
      'Payslip received. EPF Statement, Bank Statement, IC Copy, Employment Letter and Tax Form still missing.'
    )
    expect(line([paper(null), paper('payslip'), request('tax_form', '2026-09-18T11:00:00+08:00')])).toBe(
      'Payslip received; Tax Form requested. EPF Statement, Bank Statement, IC Copy and Employment Letter still missing.'
    )
    expect(line([paper(null)])).toBe('Documents Received.')
  })

  test('uses the app labels for other events, one row each booking, newest first', () => {
    expect(
      rows([
        event({ kind: 'loan_approved' }),
        event({ kind: 'spa_appointment_set', recordedAt: '2026-09-18T10:30:00+08:00' }),
        event({ kind: 'loan_approved' }),
        event({ bookingId: 'BK-2', kind: 'passed_to', targetDesk: 'legal', recordedAt: '2026-09-18T11:00:00+08:00' })
      ])
    ).toEqual([
      { bookingId: 'BK-2', line: 'Passed To Legal Admin.', at: '2026-09-18T11:00:00+08:00' },
      { bookingId: 'BK-1', line: 'Loan Approved; SPA Appointment Set.', at: '2026-09-18T10:30:00+08:00' }
    ])
  })
})

test('a first brief starts at the start of yesterday in Malaysia', () => {
  expect(startOfYesterday(new Date('2026-09-17T16:30:00Z')).toISOString()).toBe('2026-09-16T16:00:00.000Z')
})
