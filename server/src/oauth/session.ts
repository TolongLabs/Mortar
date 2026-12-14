import { profileFor, type StaffProfile } from '@mortar/core'
import type { OAuthStore } from '../../db/oauth'
import { error } from '../util'
import { callback, capped, hash, media, object, secret } from './public'

type Context = { req: Request; params: Record<string, string>; profile: StaffProfile }
export function sessionRoutes(
  store: OAuthStore | undefined,
  issuer: string | null
): [string, string, (ctx: Context) => Promise<Response>][] {
  const missing = () => error(404, 'not found')
  const owner = (profile: StaffProfile) => (profile.persona === 'manager' ? null : profile.id)
  async function consent({ req, params, profile }: Context) {
    if (!issuer || !store || !(await store.enabled())) return missing()
    const p = await store.pending(params.id)
    if (!p || p.resource !== issuer + '/api/mcp') return missing()
    const client = await store.client(p.clientId)
    if (!client) return missing()
    if (req.method === 'GET') {
      const { id, name, persona } = profile
      return Response.json({
        clientName: client.name,
        redirectHost: new URL(p.redirect).host,
        profile: { id, name, persona },
        expiresAt: p.expiresAt
      })
    }
    if (req.headers.get('origin') !== issuer) return error(403, 'origin not allowed')
    if (media(req) !== 'application/json') return error(415, 'JSON required')
    const decision = object((await capped(req)) ?? '')?.decision
    if (decision !== 'allow' && decision !== 'deny') return error(400, 'invalid decision')
    const code = decision === 'allow' ? secret() : null
    if (!(await store.decide(p.id, profile.id, code && hash(code)))) return missing()
    return Response.json({
      redirectTo: callback(p.redirect, p.state, issuer, code ? { code } : { error: 'access_denied' })
    })
  }
  return [
    ['GET', '/api/oauth/requests/:id', consent],
    ['POST', '/api/oauth/requests/:id/decision', consent],
    [
      'GET',
      '/api/oauth/apps',
      async ({ profile }) => {
        const rows = (await store?.apps(owner(profile))) ?? []
        return Response.json({
          apps: rows.map((row) => ({ ...row, profileName: profileFor(row.profileId)?.name ?? row.profileId }))
        })
      }
    ],
    [
      'DELETE',
      '/api/oauth/apps/:id',
      async ({ params, profile }) =>
        (await store?.remove(params.id, owner(profile))) ? Response.json({ ok: true }) : missing()
    ]
  ]
}
