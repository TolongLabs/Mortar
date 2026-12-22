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
  group: { handle: string; name: string | null }
  people: RosterPerson[]
  members: RosterMember[]
  exact: boolean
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

/**
 * Puts the owner's edits on a list that changed since they began. What the owner did not touch follows the new list:
 * someone added elsewhere joins, someone removed elsewhere goes. What the owner did touch stays as they left it.
 */
export function mergeDraft(
  draft: DraftRow[],
  base: RosterData,
  fresh: RosterData,
  build: (roster: RosterData) => DraftRow[]
): DraftRow[] {
  const before = new Map(build(base).map((row) => [row.key, row]))
  const now = new Map(build(fresh).map((row) => [row.key, row]))
  const merged: DraftRow[] = []
  for (const row of draft) {
    // Someone the owner was adding may have been added elsewhere, and has a key by now.
    const person = row.key === undefined ? fresh.people.find((entry) => entry.handle === row.handle) : undefined
    const theirs = now.get(row.key ?? person?.memberKey ?? undefined)
    const first = row.key === undefined ? undefined : before.get(row.key)
    const touched = FIELDS.filter((field) => !first || row[field] !== first[field])
    if (theirs) {
      now.delete(theirs.key)
      const mine = Object.fromEntries(touched.map((field) => [field, row[field]]))
      merged.push({ ...theirs, ...mine, localId: row.localId, removed: row.removed })
    } else if (row.key === undefined) {
      if (!row.removed) merged.push(row)
    } else if (!row.removed && touched.length > 0) {
      // Removed elsewhere, edited here. In the group still, they can be added again; the old key is never used twice.
      const handle = base.people.find((entry) => entry.memberKey === row.key)?.handle
      if (fresh.people.some((entry) => entry.handle === handle)) merged.push({ ...row, key: undefined, handle })
    }
  }
  for (const [key, row] of now) if (!before.has(key)) merged.push(row)
  return merged
}
