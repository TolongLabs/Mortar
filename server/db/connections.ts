import type { SQL } from 'bun'

export type ConnectionKind = 'channel' | 'mcp' | 'slack'
type SaveAction = 'saved' | 'key_created' | 'key_replaced'

interface ConnectionInput {
  secret: string
  hint: string
  profileId: string | null
  updatedBy: string
}

export interface ConnectionRow extends ConnectionInput {
  updatedAt: string
}

export interface ConnectionStore {
  get(kind: ConnectionKind): Promise<ConnectionRow | null>
  put(kind: ConnectionKind, input: ConnectionInput): Promise<{ row: ConnectionRow; action: SaveAction }>
  clear(kind: ConnectionKind, by: string): Promise<void>
}

const CONNECTIONS_LOCK = 20_260_923

function toConnection(row: Record<string, unknown>): ConnectionRow {
  return {
    secret: row.secret as string,
    hint: row.hint as string,
    profileId: row.profile_id as string | null,
    updatedBy: row.updated_by as string,
    updatedAt: new Date(row.updated_at as string).toISOString()
  }
}

export function createConnectionStore(sql: SQL): ConnectionStore {
  return {
    async get(kind) {
      const rows = await sql`select * from connections where kind = ${kind}`
      return rows.length ? toConnection(rows[0]!) : null
    },

    async put(kind, { secret, hint, profileId, updatedBy }) {
      return sql.begin(async (tx) => {
        // Serialize the audit action with other writes, including the first
        // write for a kind, which has no row to lock yet.
        await tx`select pg_advisory_xact_lock(${CONNECTIONS_LOCK}::int, hashtext(${kind}))`
        let action: SaveAction = 'saved'
        if (kind === 'mcp') {
          const rows = await tx`select 1 from connections where kind = ${kind}`
          action = rows.length ? 'key_replaced' : 'key_created'
        }
        const rows = await tx`insert into connections (kind, secret, hint, profile_id, updated_by)
          values (${kind}, ${secret}, ${hint}, ${profileId}, ${updatedBy})
          on conflict (kind) do update set secret = excluded.secret, hint = excluded.hint,
            profile_id = excluded.profile_id, updated_at = now(), updated_by = excluded.updated_by
          returning *`
        await tx`insert into connection_events (kind, action, profile_id) values (${kind}, ${action}, ${updatedBy})`
        return { row: toConnection(rows[0]!), action }
      })
    },

    async clear(kind, by) {
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(${CONNECTIONS_LOCK}::int, hashtext(${kind}))`
        await tx`delete from connections where kind = ${kind}`
        await tx`insert into connection_events (kind, action, profile_id) values (${kind}, 'turned_off', ${by})`
      })
    }
  }
}
