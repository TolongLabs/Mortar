import type { SQL } from 'bun'
import { jsonb } from './mappers'

export interface Client {
  id: string
  name: string
  redirects: string[]
  refresh: boolean
}
export interface Pending {
  id: string
  clientId: string
  redirect: string
  challenge: string
  resource: string
  scope: string
  state: string | null
  expiresAt: string
}
export interface Exchange {
  hash: string
  clientId: string
  resource: string
  code?: { redirect: string; challenge: string }
  access: string
  /** Absent for a client registered without the refresh grant. */
  refresh?: string
}
export interface OAuthStore {
  enabled(): Promise<boolean>
  switch(on: boolean, by: string): Promise<void>
  register(client: Client): Promise<boolean>
  client(id: string): Promise<Client | null>
  save(request: Pending): Promise<void>
  pending(id: string): Promise<Pending | null>
  decide(id: string, profileId: string, codeHash: string | null): Promise<boolean>
  exchange(input: Exchange): Promise<boolean>
  verify(hash: string): Promise<{
    id: string
    profileId: string
    clientId: string
    resource: string
    scope: string
    expiresAt: number
  } | null>
  touch(id: string): Promise<void>
  revoke(hash: string): Promise<void>
  apps(
    owner: string | null
  ): Promise<{ id: string; clientName: string; profileId: string; connectedAt: Date; lastUsedAt: Date | null }[]>
  remove(id: string, owner: string | null): Promise<boolean>
}

export function createOAuthStore(sql: SQL): OAuthStore {
  return {
    async enabled() {
      return (await sql`select 1 from meta where key='mcp_sign_in' and value='true'::jsonb`).length > 0
    },
    async switch(on, by) {
      await sql.begin(async (tx) => {
        await tx`insert into meta(key,value) values ('mcp_sign_in',to_jsonb(${on}::boolean))
          on conflict(key) do update set value=excluded.value`
        await tx`insert into connection_events(kind,action,profile_id)
          values ('mcp_sign_in',${on ? 'turned_on' : 'turned_off'},${by})`
      })
    },
    async register(c) {
      return sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(20261214)`
        await tx`delete from oauth_requests where expires_at<=now()`
        await tx`delete from oauth_codes where expires_at<=now()`
        await tx`delete from oauth_tokens where expires_at<=now()`
        const full = (await tx`select count(*)::int as n from oauth_clients`)[0].n >= 1000
        if (full) {
          // A dead grant (revoked, or nothing left to use) stops holding its client's place.
          const dead = tx`select id from oauth_grants g where revoked_at is not null
            or (not exists(select from oauth_tokens where grant_id=g.id)
              and not exists(select from oauth_codes where grant_id=g.id))`
          await tx`delete from oauth_codes where grant_id in (${dead})`
          await tx`delete from oauth_tokens where grant_id in (select id from oauth_grants where revoked_at is not null)`
          await tx`delete from oauth_grants g where not exists(select from oauth_tokens where grant_id=g.id)
            and not exists(select from oauth_codes where grant_id=g.id)`
        }
        await tx`delete from oauth_clients c where created_at<=now()-interval '24 hours'
          and not exists(select from oauth_grants where client_id=c.id)`
        const rows = await tx`insert into oauth_clients(id,name,redirects,refresh)
          select ${c.id},${c.name},${JSON.stringify(c.redirects)}::jsonb,${c.refresh}
          where (select count(*) from oauth_clients)<1000 returning id`
        return rows.length > 0
      })
    },
    async client(id) {
      const rows = await sql`select id,name,redirects,refresh from oauth_clients c where id=${id}
        and (created_at>now()-interval '24 hours' or exists(select from oauth_grants where client_id=c.id))`
      return rows.length ? { ...rows[0], redirects: jsonb<string[]>(rows[0].redirects) } : null
    },
    async save(p) {
      await sql`delete from oauth_requests where expires_at<=now()`
      await sql`insert into oauth_requests(id,client_id,params,expires_at)
        values(${p.id},${p.clientId},${JSON.stringify(p)}::jsonb,${p.expiresAt})`
    },
    async pending(id) {
      const rows =
        await sql`select params from oauth_requests where id=${id} and decided_at is null and expires_at>now()`
      return rows.length ? jsonb<Pending>(rows[0].params) : null
    },
    async decide(id, profileId, codeHash) {
      return sql.begin(async (tx) => {
        const rows = await tx`update oauth_requests set decided_at=now() where id=${id}
          and decided_at is null and expires_at>now() returning params`
        const p = rows.length ? jsonb<Pending>(rows[0].params) : null
        if (!p) return false
        if (codeHash) {
          const grant = crypto.randomUUID()
          await tx`insert into oauth_grants(id,client_id,profile_id,resource,scope)
            values(${grant},${p.clientId},${profileId},${p.resource},${p.scope})`
          await tx`insert into oauth_codes(hash,grant_id,redirect_uri,challenge,expires_at)
            values(${codeHash},${grant},${p.redirect},${p.challenge},now()+interval '60 seconds')`
        }
        return true
      })
    },
    async exchange({ hash, clientId, resource, code, access, refresh }) {
      return sql.begin(async (tx) => {
        const rows = code
          ? await tx`update oauth_codes t set used_at=now() from oauth_grants g
            where t.hash=${hash} and t.grant_id=g.id and g.client_id=${clientId} and g.resource=${resource}
            and g.revoked_at is null and t.used_at is null and t.expires_at>now()
            and t.redirect_uri=${code.redirect} and t.challenge=${code.challenge} returning g.id`
          : await tx`update oauth_tokens t set used_at=now() from oauth_grants g
            where t.hash=${hash} and t.kind='refresh' and t.grant_id=g.id and g.client_id=${clientId}
            and g.resource=${resource} and g.revoked_at is null and t.used_at is null and t.expires_at>now() returning g.id`
        const grant = rows[0]?.id
        if (!grant) {
          // A concurrent loser sees the winner's committed use in this new statement.
          await tx`update oauth_grants set revoked_at=now() where revoked_at is null and id in
            (select grant_id from ${tx(code ? 'oauth_codes' : 'oauth_tokens')} where hash=${hash} and used_at is not null)`
          return false
        }
        await tx`insert into oauth_tokens(hash,grant_id,kind,expires_at)
          values (${access},${grant},'access',now()+interval '1 hour')`
        if (refresh)
          await tx`insert into oauth_tokens(hash,grant_id,kind,expires_at)
            values (${refresh},${grant},'refresh',now()+interval '30 days')`
        return true
      })
    },
    async verify(hash) {
      const rows = await sql`select g.id,g.profile_id as "profileId",g.client_id as "clientId",g.resource,g.scope,
        floor(extract(epoch from t.expires_at))::int as "expiresAt" from oauth_tokens t join oauth_grants g on g.id=t.grant_id
        where t.hash=${hash} and t.kind='access' and t.expires_at>now() and g.revoked_at is null`
      return rows[0] ?? null
    },
    async touch(id) {
      await sql`update oauth_grants set last_used_at=now() where id=${id}
        and (last_used_at is null or last_used_at<=now()-interval '1 minute')`
    },
    async revoke(hash) {
      await sql`update oauth_grants set revoked_at=now() where id=(select grant_id from oauth_tokens where hash=${hash})`
    },
    async apps(owner) {
      return sql`select g.id,c.name as "clientName",g.profile_id as "profileId",g.connected_at as "connectedAt",
        g.last_used_at as "lastUsedAt" from oauth_grants g join oauth_clients c on g.client_id=c.id
        where g.revoked_at is null and (${owner}::text is null or profile_id=${owner}) order by g.connected_at desc`
    },
    async remove(id, owner) {
      const rows = await sql`update oauth_grants set revoked_at=now() where id=${id} and revoked_at is null
        and (${owner}::text is null or profile_id=${owner}) returning id`
      return rows.length > 0
    }
  }
}
