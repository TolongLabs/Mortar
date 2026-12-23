/** The list of a group's members as it is edited, and what happens to it when the saved list has moved on. */

export type Scope = 'external' | 'internal'
export type Role = 'buyer' | 'banker' | 'solicitor' | 'agent'

export interface RosterPerson {
  handle: string
  lastFour: string
  name: string | null
  bot: boolean
  memberKey: string | null
}

export interface RosterMember {
  key: string
  role: Role
  name: string | null
  otherNames: string[]
  address: string | null
  present: boolean
}

export interface RosterData {
  revision: string
  group: { handle: string | null; name: string | null }
  people: RosterPerson[]
  members: RosterMember[]
  exact: boolean
  needsGroup?: boolean
}

export interface DraftRow {
  localId: string
  key?: string
  handle?: string
  lastFour?: string
  waName?: string | null
  present?: boolean
  /** Empty until the owner chooses: a buyer's words and files go to the booking, so nobody becomes one by default. */
  role: Role | ''
  name: string
  otherNames: string
  address: string
  removed: boolean
}

export interface MemberPayloadRow {
  key?: string
  handle?: string
  role: Role
  names: string[]
  address?: string
}

export const splitOtherNames = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

export function rowToDraft(member: RosterMember, people: RosterPerson[]): DraftRow {
  const person = people.find((entry) => entry.memberKey === member.key)
  return {
    localId: `m-${member.key}`,
    key: member.key,
    lastFour: person?.lastFour,
    waName: person?.name ?? null,
    present: member.present,
    role: member.role,
    name: member.name ?? '',
    otherNames: member.otherNames.join('\n'),
    address: member.address ?? '',
    removed: false
  }
}

export const buildEditDraft = (roster: RosterData): DraftRow[] =>
  roster.members.map((member) => rowToDraft(member, roster.people))

/** Only those of today's members who are in the other group too. */
export const buildSwitchDraft = (target: RosterData): DraftRow[] => {
  const here = new Set(target.people.filter((person) => !person.bot).map((person) => person.memberKey))
  return target.members.filter((member) => here.has(member.key)).map((member) => rowToDraft(member, target.people))
}

export function serializeDraft(rows: DraftRow[], scope: Scope): MemberPayloadRow[] {
  return rows
    .filter((row) => !row.removed)
    .map((row) => {
      const address = row.address.trim()
      return {
        ...(row.key !== undefined ? { key: row.key } : { handle: row.handle }),
        role: scope === 'internal' ? 'agent' : (row.role as Role),
        names: [row.name.trim(), ...splitOtherNames(row.otherNames)],
        ...(address ? { address } : {})
      }
    })
}

const FIELDS = ['role', 'name', 'otherNames', 'address'] as const

export interface ListState {
  rows: DraftRow[]
  people: RosterPerson[]
}

/**
 * Puts the owner's edits on a list that changed since they began. What the owner did not touch follows the new list:
 * someone added elsewhere joins, someone removed elsewhere goes. What the owner did touch stays as they left it.
 * `lost` counts the people whose edits have nobody left to go to.
 */
export function mergeDraft(draft: DraftRow[], base: ListState, fresh: ListState): { rows: DraftRow[]; lost: number } {
  const before = new Map(base.rows.map((row) => [row.key, row]))
  const now = new Map(fresh.rows.map((row) => [row.key, row]))
  const rows: DraftRow[] = []
  let lost = 0
  for (const row of draft) {
    // Added here and dropped again: nothing of the owner's is left in it.
    if (row.key === undefined && row.removed) continue
    const first = row.key === undefined ? undefined : before.get(row.key)
    const touched = FIELDS.filter((field) => !first || row[field] !== first[field])
    // Added elsewhere, or removed there and added again: the same person, under a key this draft does not know.
    const handle = row.handle ?? base.people.find((entry) => entry.memberKey === row.key)?.handle
    const person = fresh.people.find((entry) => entry.handle === handle)
    const theirs = now.get(row.key) ?? (person?.memberKey ? now.get(person.memberKey) : undefined)
    if (theirs) {
      now.delete(theirs.key)
      const mine = Object.fromEntries(touched.map((field) => [field, row[field]]))
      rows.push({ ...theirs, ...mine, localId: row.localId, removed: row.removed })
    } else if (row.key !== undefined && (row.removed || touched.length === 0)) {
      // Gone elsewhere, and nothing of the owner's to keep.
    } else if (person) {
      // An old key is never used twice, so they join as someone new.
      rows.push({ ...row, key: undefined, handle })
    } else lost++
  }
  for (const [key, row] of now) if (!before.has(key)) rows.push(row)
  return { rows, lost }
}
