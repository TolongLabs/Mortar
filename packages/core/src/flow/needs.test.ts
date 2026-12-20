import { describe, expect, it } from 'vitest'
import { filterNeeds, needsFrom } from '../index'
import type { EspaDetailKey, FlowAction, FlowCard, FlowCardId, FlowStep, Need } from '../index'

/** A card as the server builds it: only what `needsFrom` may read. */
const card = (
  id: string,
  button: { label: string; action: FlowAction } | null,
  extra: Partial<FlowCard> = {}
): FlowCard => ({
  id: id as FlowCardId,
  step: 'papers' as FlowStep,
  sentence: `Sentence for ${id}.`,
  button,
  missing: [],
  askWho: null,
  offerIds: [],
  waitingFor: null,
  ...extra
})
const B = (action: string, label = `Label ${action}`) => ({ label, action: action as FlowAction })

describe('needsFrom: what a card needs from a person', () => {
  it('missing eSPA details: one fields need per group that has something missing', () => {
    const missing: EspaDetailKey[] = ['buyer.postcode', 'buyer.race', 'witness.ic']
    const needs = needsFrom(card('espa_details_missing', B('save_espa_details'), { missingDetails: missing }))
    expect(needs).toHaveLength(2)
    expect(needs.every((n) => n.kind === 'fields' && n.action === 'save_espa_details')).toBe(true)
    const keys = needs.map((n) => [...(n.fields ?? [])].sort())
    expect(keys).toContainEqual(['buyer.postcode', 'buyer.race'])
    expect(keys).toContainEqual(['witness.ic'])
  })

  it('only one group missing: one need; nothing listed: no need', () => {
    expect(
      needsFrom(card('espa_details_missing', B('save_espa_details'), { missingDetails: ['buyer.city'] }))
    ).toHaveLength(1)
    expect(
      needsFrom(
        card('espa_details_missing', B('save_espa_details'), { missingDetails: ['witness.email', 'witness.name'] })
      )
    ).toHaveLength(1)
    expect(needsFrom(card('espa_details_missing', B('save_espa_details'), { missingDetails: [] }))).toEqual([])
    expect(needsFrom(card('espa_details_missing', B('save_espa_details')))).toEqual([])
  })

  it('an unreadable deposit amount: a fields need for the amount, answered by recording the option', () => {
    const [need] = needsFrom(
      card('option_needs_amount', B('record_option', 'Enter Amount By Hand'), { step: 'papers' })
    )
    expect(need).toMatchObject({ kind: 'fields', action: 'record_option', fields: ['paidSen'] })
  })

  it.each([
    ['option_waiting', 'confirm_deposit'],
    ['key_into_hims', 'key_into_hims'],
    ['buyer_not_ready', 'buyer_ready']
  ] as [string, string][])("%s is a yes with the card's own button", (id, action) => {
    const needs = needsFrom(card(id, B(action, 'The Button Label')))
    expect(needs).toHaveLength(1)
    expect(needs[0]).toMatchObject({ kind: 'yes', action, label: 'The Button Label' })
  })

  it('a signed eSPA waiting for a person to confirm is a yes; one waiting for the file is a file', () => {
    expect(needsFrom(card('signed_check', B('confirm_signed', 'Confirm Signed eSPA')))[0]).toMatchObject({
      kind: 'yes',
      action: 'confirm_signed'
    })
    expect(needsFrom(card('signed_check', B('drop_signed_spa', 'Choose Files')))[0]).toMatchObject({
      kind: 'file',
      action: 'drop_signed_spa'
    })
  })

  it.each([
    ['papers_missing', 'drop_papers'],
    ['bank_wants_more', 'send_more_papers']
  ] as [string, string][])('%s is a file need', (id, action) => {
    expect(needsFrom(card(id, B(action)))[0]).toMatchObject({ kind: 'file', action })
  })

  it('Legal reviewing the eSPA details is an open need on the flow page, not a yes', () => {
    expect(needsFrom(card('spa_review', B('review_spa', 'Approve eSPA Details')))).toEqual([
      expect.objectContaining({ kind: 'open', action: 'review_spa' })
    ])
  })

  it('waiting for signers: one open need while anyone is unsigned, nothing when all have signed', () => {
    const signer = (who: 'buyer' | 'buyer_witness' | 'developer', signedOn: string | null) =>
      ({ who, signedOn, tickedAt: null, nudge: false }) as never
    const open = needsFrom(
      card('signing_waiting', null, {
        signers: [signer('buyer', '2026-12-16'), signer('buyer_witness', null), signer('developer', null)]
      })
    )
    expect(open).toEqual([expect.objectContaining({ kind: 'open', action: 'open_case' })])
    expect(
      needsFrom(
        card('signing_waiting', null, {
          signers: [
            signer('buyer', '2026-12-16'),
            signer('buyer_witness', '2026-12-16'),
            signer('developer', '2026-12-16')
          ]
        })
      )
    ).toEqual([])
    expect(needsFrom(card('signing_waiting', null))).toEqual([])
  })

  it('any other card with a button is an open need on that button; a card with no button needs nothing', () => {
    for (const [id, action] of [
      ['ready_to_submit', 'review_drafts'],
      ['drafts_saved', 'mark_sent'],
      ['bank_slow', 'call_banker'],
      ['offer_ready', 'decide_offer'],
      ['sent_back', 'resend_to_legal'],
      ['check_case', 'open_case']
    ] as [string, string][]) {
      expect(needsFrom(card(id, B(action)))).toEqual([expect.objectContaining({ kind: 'open', action })])
    }
    for (const id of [
      'waiting_for_banks',
      'spa_with_legal',
      'option_over_limit',
      'signed',
      'closed',
      'waiting_for_all_offers'
    ] as string[]) {
      expect(needsFrom(card(id, null))).toEqual([])
    }
  })

  it('every need has a kind, an action and a label, and no kind outside the four', () => {
    const cards = [
      card('espa_details_missing', B('save_espa_details'), { missingDetails: ['buyer.city', 'witness.ic'] }),
      card('option_needs_amount', B('record_option')),
      card('option_waiting', B('confirm_deposit')),
      card('papers_missing', B('drop_papers')),
      card('spa_review', B('review_spa')),
      card('ready_to_submit', B('review_drafts'))
    ]
    for (const c of cards)
      for (const n of needsFrom(c)) {
        expect(['fields', 'yes', 'file', 'open']).toContain(n.kind)
        expect(typeof n.action).toBe('string')
        expect(n.label.length).toBeGreaterThan(0)
      }
  })

  it('is pure: the same card gives the same answer and the card is not changed', () => {
    const c = card('espa_details_missing', B('save_espa_details'), { missingDetails: ['buyer.city', 'witness.ic'] })
    const before = JSON.stringify(c)
    expect(needsFrom(c)).toEqual(needsFrom(c))
    expect(JSON.stringify(c)).toBe(before)
  })

  it('reads only the card: it never throws on a thin card', () => {
    for (const junk of [
      {},
      { id: 'papers_missing' },
      { id: 'signing_waiting' },
      { id: 'espa_details_missing' },
      { id: 'nope', button: null }
    ]) {
      expect(() => needsFrom(junk as unknown as FlowCard)).not.toThrow()
    }
  })
})

describe('filterNeeds: only what this person may do', () => {
  const needs: Need[] = [
    { kind: 'yes', action: 'key_into_hims', label: 'Keyed Into HIMS' },
    { kind: 'fields', action: 'save_espa_details', label: 'Buyer details', fields: ['buyer.city'] },
    { kind: 'file', action: 'drop_papers', label: 'Choose Files' }
  ]
  const acts = (...ids: string[]) => ids.map((id) => ({ id, label: id, main: false }))

  it('keeps a need whose action is among the actions, and drops the rest, in order', () => {
    expect(filterNeeds(needs, acts('drop_papers', 'key_into_hims')).map((n) => n.action)).toEqual([
      'key_into_hims',
      'drop_papers'
    ])
    expect(filterNeeds(needs, acts('save_espa_details')).map((n) => n.action)).toEqual(['save_espa_details'])
  })

  it('no actions, no needs; unrelated actions, no needs', () => {
    expect(filterNeeds(needs, [])).toEqual([])
    expect(filterNeeds(needs, acts('copy_message', 'download_papers'))).toEqual([])
    expect(filterNeeds([], acts('key_into_hims'))).toEqual([])
  })

  it('a person who may tick signers may open the signing card; nobody else may', () => {
    const open: Need[] = [{ kind: 'open', action: 'open_case', label: 'Tick Who Signed' }]
    expect(filterNeeds(open, acts('tick_signer'))).toHaveLength(1)
    expect(filterNeeds(open, [])).toEqual([])
    expect(filterNeeds(open, acts('copy_message'))).toEqual([])
  })

  it('does not change its inputs and returns a new list', () => {
    const before = JSON.stringify(needs)
    const out = filterNeeds(needs, acts('key_into_hims', 'save_espa_details', 'drop_papers'))
    expect(JSON.stringify(needs)).toBe(before)
    expect(out).not.toBe(needs)
  })

  it('the Legal desk sees no Sales-only need: a card whose only action is a work-desk action leaves nothing', () => {
    const forLegal = filterNeeds(needsFrom(card('key_into_hims', B('key_into_hims'))), [])
    expect(forLegal).toEqual([])
  })
})
