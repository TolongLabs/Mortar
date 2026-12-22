import type { SQL } from 'bun'

/** Where a profile's brief starts: `first` while it is still their first visit. */
export interface BriefVisit {
  since: Date
  first: boolean
}

export interface BriefVisitStore {
  /** Counts an opening of Today. Openings less than 30 minutes apart are one visit. */
  open(profileId: string, at: Date, firstSince: Date): Promise<BriefVisit>
  /** The visit under way, without counting an opening. */
  read(profileId: string): Promise<BriefVisit | null>
}

const toVisit = (row: Record<string, unknown>): BriefVisit => ({
  since: new Date(row.since as string),
  first: row.first_visit as boolean
})

export function createBriefVisitStore(sql: SQL): BriefVisitStore {
  return {
    async open(profileId, at, firstSince) {
      // One statement, so of two tabs opening at once the second sees the visit the first began.
      const rows = await sql`insert into brief_visits as v (profile_id, since, seen_at, first_visit)
        values (${profileId}, ${firstSince.toISOString()}, ${at.toISOString()}, true)
        on conflict (profile_id) do update set
          since = case when v.seen_at > excluded.seen_at - interval '30 minutes' then v.since else v.seen_at end,
          first_visit = v.first_visit and v.seen_at > excluded.seen_at - interval '30 minutes',
          seen_at = greatest(v.seen_at, excluded.seen_at)
        returning since, first_visit`
      return toVisit(rows[0]!)
    },
    async read(profileId) {
      const rows = await sql`select since, first_visit from brief_visits where profile_id = ${profileId}`
      return rows.length ? toVisit(rows[0]!) : null
    }
  }
}
