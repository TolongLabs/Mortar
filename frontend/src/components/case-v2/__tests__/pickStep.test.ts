import { describe, expect, it } from 'vitest'
import { pickStep } from '../pickStep'

const call = { kind: 'call' }
const base = { waiting: null, concern: false, todo: null }

describe('pickStep', () => {
  it('puts a reading or paper to check before everything, a finished case included', () => {
    expect(pickStep({ ...base, waiting: 'other' as const, card: 'offer_ready', concern: true, todo: call })).toBe(
      'check'
    )
    expect(pickStep({ ...base, waiting: 'other' as const, card: 'signed' })).toBe('check')
    expect(pickStep({ ...base, waiting: 'other' as const, card: 'confirm_signed' })).toBe('check')
  })
  it('asks the buyer about an offer rather than asking for a check of the same approval', () => {
    expect(pickStep({ ...base, waiting: 'approval', card: 'offer_ready' })).toBe('flow')
    expect(pickStep({ ...base, waiting: 'approval', card: 'waiting_for_banks' })).toBe('check')
  })
  it('calls a buyer with a concern instead of waiting for the bank, as on BK-9004', () => {
    expect(pickStep({ ...base, card: 'waiting_for_banks', concern: true, todo: call })).toBe('tell')
    expect(pickStep({ ...base, card: 'papers_missing', concern: true, todo: call })).toBe('tell')
  })
  it.each([
    'spa_review',
    'sent_back',
    'pick_signing_date',
    'says_no_manager',
    'offer_ready',
    'ready_to_submit',
    'drafts_saved',
    'signed'
  ] as const)('keeps the decision on %s within reach while a buyer has a concern', (card) => {
    expect(pickStep({ ...base, card, concern: true, todo: call })).toBe('flow')
  })
  it('names the call when a bank is slow, and leaves a card that acts alone', () => {
    expect(pickStep({ ...base, card: 'bank_slow', todo: { kind: 'bank' } })).toBe('tell')
    expect(pickStep({ ...base, card: 'papers_missing', todo: { kind: 'documents' } })).toBe('flow')
    expect(pickStep({ ...base, card: 'offer_ready', todo: call })).toBe('flow')
  })
  it('keeps the flow card when the rule has nothing to add', () => {
    expect(pickStep({ ...base, card: 'waiting_for_banks', todo: { kind: 'none' } })).toBe('flow')
    expect(pickStep({ ...base, card: 'waiting_for_banks' })).toBe('flow')
  })
})
