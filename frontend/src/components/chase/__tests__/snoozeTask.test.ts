/** #652: a snoozed case's task follows the move Today showed, never a Mortar AI suggestion. Made-up data only. */
import { describe, expect, it } from 'vitest'
import type { TellAction } from '@mortar/core'
import { booking, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { snoozeTask, taskActionFor } from '../snoozeTask'

const act = (kind: TellAction['kind'], whyKind: string = 'other'): TellAction =>
  ({
    kind,
    channel: null,
    sentence: 'x',
    why: 'y',
    whyKind,
    say: null,
    valueRm: 0,
    urgency: 0
  }) as unknown as TellAction

describe('taskActionFor', () => {
  const summary = stalledCase('BK-0001')
  it.each([
    ['call', 'other', 'call_buyer'],
    ['whatsapp', 'other', 'call_buyer'],
    ['documents', 'papers_missing', 'request_document'],
    ['documents', 'other', 'send_documents'],
    ['bank', 'bank_silent', 'chase_banker'],
    ['signing', 'signing_not_set', 'schedule_spa'],
    ['decide', 'other', 'review_financing']
  ] as const)('%s (%s) saves %s', (kind, whyKind, expected) => {
    expect(taskActionFor(act(kind, whyKind), summary)).toBe(expected)
  })
})

describe('snoozeTask', () => {
  it('is titled "Snoozed: <reason>", due on the chosen day, owned by the rules default step', () => {
    const b = booking('BK-0001')
    const task = snoozeTask(
      act('call'),
      b,
      stalledCase('BK-0001'),
      { action: 'chase_banker', label: 'Call The Banker', ownerRole: 'loan_admin' } as never,
      'Tried, no answer',
      '2026-09-20'
    )
    expect(task).toMatchObject({
      bookingId: 'BK-0001',
      action: 'call_buyer',
      title: 'Snoozed: Tried, no answer',
      ownerRole: 'loan_admin',
      dueOn: '2026-09-20',
      origin: 'staff'
    })
    expect(task.ownerName).toBeTruthy()
  })
})
