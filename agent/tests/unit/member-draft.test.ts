import { describe, expect, it } from 'vitest'
import {
  buildEditDraft,
  buildSwitchDraft,
  type DraftRow,
  mergeDraft,
  type RosterData,
  serializeDraft
} from '../../site/src/dashboard/member-draft.js'

type Seed = [key: string | null, handle: string, name: string, role?: 'buyer' | 'agent' | 'banker']
const roster = (revision: string, seeds: Seed[], present = seeds.map(([, handle]) => handle)): RosterData => ({
  revision,
  group: { handle: 'g', name: 'Group' },
  people: seeds
    .filter(([, handle]) => present.includes(handle))
    .map(([memberKey, handle]) => ({ handle, lastFour: '…0000', name: null, bot: false, memberKey })),
  members: seeds.flatMap(([key, handle, name, role = 'agent']) =>
    key ? [{ key, role, name, otherNames: [], address: null, present: present.includes(handle) }] : []
  ),
  exact: true
})
const base = roster('1', [
  ['buyer-1', 'h1', 'Gin Tan', 'buyer'],
  ['agent-2', 'h2', 'Nurul Aina'],
  [null, 'h3', '']
])
const edit = (key: string, patch: Partial<DraftRow>, from = base) =>
  buildEditDraft(from).map((row) => (row.key === key ? { ...row, ...patch } : row))
const state = (from: RosterData) => ({ rows: buildEditDraft(from), people: from.people })
const merge = (draft: DraftRow[], fresh: RosterData) =>
  serializeDraft(mergeDraft(draft, state(base), state(fresh)).rows, 'external')
const added = (handle: string): DraftRow => ({
  localId: 'p',
  handle,
  role: 'banker',
  name: 'Ben Lim',
  otherNames: '',
  address: '',
  removed: false
})

describe('mergeDraft', () => {
  it('keeps someone added elsewhere, and the edit made here', () => {
    const fresh = roster('2', [
      ['buyer-1', 'h1', 'Gin Tan', 'buyer'],
      ['agent-2', 'h2', 'Nurul Aina'],
      ['member-3', 'h3', 'Mei Wong', 'banker']
    ])
    expect(merge(edit('buyer-1', { name: 'Gin T' }), fresh)).toEqual([
      { key: 'buyer-1', role: 'buyer', names: ['Gin T'] },
      { key: 'agent-2', role: 'agent', names: ['Nurul Aina'] },
      { key: 'member-3', role: 'banker', names: ['Mei Wong'] }
    ])
  })

  it('takes each field changed elsewhere unless it was changed here', () => {
    const fresh = roster('2', [
      ['buyer-1', 'h1', 'Elsewhere', 'banker'],
      ['agent-2', 'h2', 'Aina Elsewhere']
    ])
    expect(merge(edit('buyer-1', { name: 'Mine' }), fresh)).toEqual([
      { key: 'buyer-1', role: 'banker', names: ['Mine'] },
      { key: 'agent-2', role: 'agent', names: ['Aina Elsewhere'] }
    ])
  })

  it('does not bring back someone removed elsewhere, or somebody removed here', () => {
    const fresh = roster('2', [
      ['buyer-1', 'h1', 'Gin Tan', 'buyer'],
      [null, 'h2', '']
    ])
    expect(merge(buildEditDraft(base), fresh)).toEqual([{ key: 'buyer-1', role: 'buyer', names: ['Gin Tan'] }])
    expect(merge(edit('buyer-1', { removed: true }), fresh)).toEqual([])
  })

  it('offers an edited person removed elsewhere as a new member, never under the old key', () => {
    const still = roster('2', [
      ['buyer-1', 'h1', 'Gin Tan', 'buyer'],
      [null, 'h2', '']
    ])
    expect(merge(edit('agent-2', { name: 'Aina B' }), still)[1]).toEqual({
      handle: 'h2',
      role: 'agent',
      names: ['Aina B']
    })
    const gone = roster('2', [['buyer-1', 'h1', 'Gin Tan', 'buyer']])
    const left = mergeDraft(edit('agent-2', { name: 'Aina B' }), state(base), state(gone))
    expect([left.rows.length, left.lost]).toEqual([1, 1])
  })

  it('knows someone removed and added again elsewhere under their new key, once', () => {
    const fresh = roster('2', [
      ['buyer-1', 'h1', 'Gin Tan', 'buyer'],
      ['member-3', 'h2', 'Nurul Aina']
    ])
    expect(merge(edit('agent-2', { name: 'Aina B' }), fresh)).toEqual([
      { key: 'buyer-1', role: 'buyer', names: ['Gin Tan'] },
      { key: 'member-3', role: 'agent', names: ['Aina B'] }
    ])
  })

  it('does not remove someone added elsewhere whom the owner only added and dropped again here', () => {
    const fresh = roster('2', [
      ['buyer-1', 'h1', 'Gin Tan', 'buyer'],
      ['agent-2', 'h2', 'Nurul Aina'],
      ['member-3', 'h3', 'Ben Lim', 'banker']
    ])
    expect(merge([...buildEditDraft(base), { ...added('h3'), removed: true }], fresh)).toHaveLength(3)
  })

  it('gives someone added both here and elsewhere the key they have, once', () => {
    const fresh = roster('2', [
      ['buyer-1', 'h1', 'Gin Tan', 'buyer'],
      ['agent-2', 'h2', 'Nurul Aina'],
      ['member-3', 'h3', 'Ben Lim', 'banker']
    ])
    const rows = merge([...buildEditDraft(base), added('h3')], fresh)
    expect(rows).toEqual(serializeDraft(buildEditDraft(fresh), 'external'))
  })

  it('begins a change of group with only those who are in the other group', () => {
    const target = roster(
      '1',
      [
        ['buyer-1', 'h1', 'Gin Tan', 'buyer'],
        ['agent-2', 'h2', 'Nurul Aina']
      ],
      ['h2']
    )
    expect(buildSwitchDraft(target).map((row) => row.key)).toEqual(['agent-2'])
  })
})
