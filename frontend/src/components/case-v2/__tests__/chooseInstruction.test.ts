/** #653: the case page shows ONE instruction, the more confident one wins. Pins the table builder-4 gave. */
import { describe, expect, it } from 'vitest'
import type { NextAction } from '@mortar/core'
import { booking, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { aiInstruction, chooseInstruction, instructionFor, ruleConfidence, sameMove } from '../chooseInstruction'

describe('how sure the rule is, by its reason', () => {
  it.each([
    ['offer_expiring', 'call', 0.9],
    ['buyer_doubt', 'call', 0.9],
    ['papers_missing', 'documents', 0.9],
    ['bank_silent', 'bank', 0.6],
    ['signing_not_set', 'signing', 0.6],
    ['value', 'call', 0.3],
    ['other', 'decide', 0.3]
  ])('%s on a %s action is %s', (why, kind, confidence) => {
    expect(ruleConfidence(why, kind)).toBe(confidence)
  })

  it('an action of kind none is low whatever the reason says, and an unknown reason is low', () => {
    expect(ruleConfidence('offer_expiring', 'none')).toBe(0.3)
    expect(ruleConfidence('something_new', 'call')).toBe(0.3)
  })
})

describe('which moves count as the same as the rule', () => {
  it.each([
    ['call', 'call_buyer'],
    ['whatsapp', 'call_buyer'],
    ['documents', 'request_document'],
    ['documents', 'send_documents'],
    ['bank', 'chase_banker'],
    ['bank', 'submit_another_bank'],
    ['signing', 'schedule_spa'],
    ['signing', 'escalate_legal'],
    ['decide', 'review_financing'],
    ['decide', 'review_release'],
    ['none', 'wait']
  ] as [string, NextAction][])('%s covers %s', (kind, move) => {
    expect(sameMove(kind, move)).toBe(true)
  })

  it('a move from another kind is a different move', () => {
    expect(sameMove('call', 'chase_banker')).toBe(false)
    expect(sameMove('documents', 'call_buyer')).toBe(false)
    expect(sameMove('none', 'call_buyer')).toBe(false)
  })
})

describe('chooseInstruction: the more confident one wins', () => {
  const doubt = { kind: 'call', whyKind: 'buyer_doubt' } // rule 0.9
  const silent = { kind: 'bank', whyKind: 'bank_silent' } // rule 0.6
  const quiet = { kind: 'none', whyKind: 'other' } // rule 0.3

  it('keeps the rule when there is no AI answer', () => {
    expect(chooseInstruction(doubt, undefined)).toBe('rule')
    expect(chooseInstruction(quiet, undefined)).toBe('rule')
  })

  it('keeps the rule when the AI names the same move, however sure it is', () => {
    expect(chooseInstruction(silent, { action: 'chase_banker', confidence: 1 })).toBe('rule')
    expect(chooseInstruction(doubt, { action: 'call_buyer', confidence: 1 })).toBe('rule')
  })

  it('the AI wins with a different move and a higher confidence', () => {
    expect(chooseInstruction(silent, { action: 'request_document', confidence: 0.61 })).toBe('ai')
    expect(chooseInstruction(quiet, { action: 'call_buyer', confidence: 0.4 })).toBe('ai')
  })

  it('a tie keeps the rule, and so does a lower confidence', () => {
    expect(chooseInstruction(doubt, { action: 'request_document', confidence: 0.9 })).toBe('rule')
    expect(chooseInstruction(silent, { action: 'request_document', confidence: 0.6 })).toBe('rule')
    expect(chooseInstruction(silent, { action: 'request_document', confidence: 0.2 })).toBe('rule')
  })

  it('a high rule is beaten only by a near-certain AI', () => {
    expect(chooseInstruction(doubt, { action: 'request_document', confidence: 0.95 })).toBe('ai')
    expect(chooseInstruction(doubt, { action: 'request_document', confidence: 0.89 })).toBe('rule')
  })
})

describe('the AI instruction reads as a full sentence naming the buyer, with one chip', () => {
  const b = booking('BK-0001', { buyer: { ...booking('BK-0001').buyer, name: 'SAMPLE BUYER ONE' } })
  const sub = stalledCase('BK-0001', { applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'submitted' }] })
  const none = stalledCase('BK-0001', { applications: [] })
  const step = (action: NextAction) => ({ action, label: 'Do The Thing', ownerRole: 'sales_admin' }) as never
  const of = (action: NextAction, summary = sub, confidence = 0.95) =>
    aiInstruction(step(action), confidence, b, summary, null)

  it.each([
    ['call_buyer', 'Call SAMPLE BUYER ONE.'],
    ['chase_banker', "Chase Crestline Bank for a decision on SAMPLE BUYER ONE's loan."],
    ['request_document', 'Ask SAMPLE BUYER ONE for the documents the bank asked for.'],
    ['send_documents', "Send SAMPLE BUYER ONE's documents to a bank."]
  ] as [NextAction, string][])('%s reads "%s"', (action, sentence) => {
    expect(of(action).sentence).toBe(sentence)
  })

  it('names the documents when Mortar knows which ones', () => {
    const asked = stalledCase('BK-0001', {
      applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'submitted' }],
      outstandingDocuments: ['payslip', 'epf_statement'],
      papersToSend: [{ applicationId: 'APP-1', bank: 'Crestline Bank', document: 'tax_form' }]
    })
    expect(of('request_document', asked).sentence).toContain('Payslip')
    expect(of('request_document', asked).sentence).toContain('EPF Statement')
    expect(of('send_documents', asked).sentence).toContain('Tax Form')
    expect(of('send_documents', asked).sentence).toContain('Crestline Bank')
  })

  it('chase with no live application names "the bank"', () => {
    expect(of('chase_banker', none).sentence).toBe("Chase the bank for a decision on SAMPLE BUYER ONE's loan.")
  })

  it('any other move reads "<label> for <name>."', () => {
    expect(of('schedule_spa').sentence).toBe('Do The Thing for SAMPLE BUYER ONE.')
  })

  it('names the buyer by callName: a patronymic is dropped, a family-name-first name is kept whole', () => {
    const named = (name: string) =>
      aiInstruction(step('call_buyer'), 0.95, { ...b, buyer: { ...b.buyer, name } }, sub, null).sentence
    expect(named('Ahmad Faisal bin Abdullah')).toBe('Call Ahmad Faisal.')
    expect(named('Kavitha a/p Subramaniam')).toBe('Call Kavitha.')
    expect(named('Tan Wei Ming')).toBe('Call Tan Wei Ming.')
    expect(named('   ')).toBe('Call the buyer.')
  })

  it('sending papers is a documents instruction, so the Send Papers To Banks button can show', () => {
    expect(of('send_documents').kind).toBe('documents')
    expect(of('send_documents').whyKind).toBe('ai')
    expect(of('call_buyer').kind).not.toBe('documents')
  })

  it('the one chip says how sure Mortar AI is, rounded, and nothing else is claimed', () => {
    expect(of('call_buyer', sub, 0.954).why).toBe('Mortar AI is 95% sure of this')
    expect(of('call_buyer', sub, 0.6).why).toBe('Mortar AI is 60% sure of this')
    expect(of('call_buyer').say).toBeNull()
  })
})

describe('instructionFor: the one instruction both the card and the update panel read', () => {
  const b = booking('BK-0001', { buyer: { ...booking('BK-0001').buyer, name: 'Encik Ahmad bin Ali' } })
  const summary = stalledCase('BK-0001', { applications: [{ id: 'A1', bank: 'Crestline Bank', status: 'submitted' }] })
  const rule = { kind: 'call', whyKind: 'buyer_doubt', sentence: 'Call Ahmad: a concern is waiting for an answer.' }
  const alt = { action: 'chase_banker', label: 'Call The Banker', ownerRole: 'loan_admin' } as never

  it('is the AI sentence when the AI wins, never the losing rule sentence', () => {
    const { todo, aiWins } = instructionFor(rule, alt, 0.95, b, summary)
    expect(aiWins).toBe(true)
    expect(todo!.sentence).toBe("Chase Crestline Bank for a decision on Ahmad's loan.")
    expect(todo!.sentence).not.toContain('a concern is waiting')
  })

  it('is the rule when the AI is less sure, has no suggestion, or no confidence', () => {
    expect(instructionFor(rule, alt, 0.5, b, summary)).toEqual({ todo: rule, aiWins: false })
    expect(instructionFor(rule, undefined, 0.95, b, summary).todo).toBe(rule)
    expect(instructionFor(rule, alt, undefined, b, summary).todo).toBe(rule)
  })

  it('is nothing when there is no rule action (the case waits on nobody)', () => {
    expect(instructionFor(null, alt, 0.95, b, summary)).toEqual({ todo: null, aiWins: false })
  })

  it('names the buyer by callName with a title and a patronymic dropped', () => {
    expect(aiInstruction({ action: 'call_buyer', label: 'x' } as never, 0.95, b, summary, null).sentence).toBe(
      'Call Ahmad.'
    )
  })
})
