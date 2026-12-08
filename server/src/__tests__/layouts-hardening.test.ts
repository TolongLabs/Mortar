/** #193 final-review findings for the layout and renovation routes (in-memory stores, synthetic data). */
import { describe, expect, test } from 'bun:test'
import type { Database } from '../../db'
import { createApp, type App } from '../app'

const stored = { plans: [] as string[], packages: 0, rules: 0 }
const app: App = createApp({
  db: {
    ping: async () => {},
    sessionSecret: async () => 'test-session-secret',
    layouts: {
      listPlans: async () => [],
      getPlan: async () => null,
      setPlan: async (name: string) => void stored.plans.push(name),
      getRules: async () => [],
      setRules: async () => void stored.rules++,
      getSiteUnits: async () => [],
      setSiteUnits: async () => {}
    },
    renovation: {
      list: async () => [],
      replace: async () => void stored.packages++,
      setBookingPackage: async () => true
    }
  } as unknown as Database,
  jev: {} as never,
  jevAvailable: false
})

let cookie = ''
async function manager(path: string, init?: RequestInit) {
  if (!cookie) {
    const r = await app.fetch(
      new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId: 'manager' }) })
    )
    cookie = r?.headers.get('set-cookie')?.split(';')[0] ?? ''
  }
  const headers = new Headers(init?.headers)
  headers.set('cookie', cookie)
  return (await app.fetch(new Request(`http://test${path}`, { ...init, headers })))!
}
const upload = (name: string, text: string) => {
  const form = new FormData()
  form.set('file', new File([text], name))
  return { method: 'POST', body: form }
}
const put = (body: unknown) => ({ method: 'PUT', body: JSON.stringify(body) })
const msg = async (r: Response) => ((await r.json()) as { error: string }).error

describe('uploads (findings 9 and 10)', () => {
  test('a binary DWG renamed to .dxf is 415 with the Save-as-DXF message', async () => {
    const r = await manager('/api/layouts/A/plan', upload('plan.dxf', 'AC1018 binary'))
    expect(r.status).toBe(415)
    expect(await msg(r)).toContain('Save as DXF')
  })

  test('an unsupported $INSUNITS keeps its own message instead of the generic one', async () => {
    const dxf = ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '3', '0', 'ENDSEC', '0', 'EOF'].join('\n')
    const r = await manager('/api/layouts/A/plan', upload('plan.dxf', dxf))
    expect(r.status).toBe(400)
    expect(await msg(r)).toContain('$INSUNITS 3')
  })

  test('an upload whose Content-Length is far over the limit is refused before it is read', async () => {
    const r = await manager('/api/layouts/A/plan', {
      method: 'POST',
      headers: {
        'content-type': 'multipart/form-data; boundary=x',
        'content-length': String(11 * 1024 * 1024 + 70_000)
      },
      body: '--x--'
    })
    expect(r.status).toBe(400)
    expect(await msg(r)).toContain('too large')
  })

  test('a NUL byte in the file is refused with a plain message, never stored', async () => {
    const before = stored.plans.length
    const r = await manager('/api/layouts/A/plan', upload('plan.dxf', '0\nSECTION\0\n'))
    expect(r.status).toBe(400)
    expect(stored.plans.length).toBe(before)
  })
})

describe('length bounds and NUL in settings (finding 10)', () => {
  const pkg = { id: 'RP-9', name: 'Plain', priceRm: 1000, packId: 'p', finishId: 'f' }
  test.each([
    ['id', { ...pkg, id: 'x'.repeat(65) }],
    ['packId', { ...pkg, packId: 'x'.repeat(65) }],
    ['finishId', { ...pkg, finishId: 'x'.repeat(65) }],
    ['a NUL character', { ...pkg, name: 'a\0b' }]
  ])('renovation package with a bad %s is 400 and nothing is stored', async (_, p) => {
    const before = stored.packages
    expect((await manager('/api/renovation-packages', put({ packages: [p] }))).status).toBe(400)
    expect(stored.packages).toBe(before)
  })
  test('a layout range with a very long or NUL block is 400', async () => {
    for (const block of ['B'.repeat(65), 'A\0']) {
      const r = await manager('/api/layouts/mapping', put({ rules: [{ block, from: '01', to: '02', layout: 'A' }] }))
      expect(r.status).toBe(400)
    }
    expect(stored.rules).toBe(0)
  })
  test('a normal package still saves', async () => {
    expect((await manager('/api/renovation-packages', put({ packages: [pkg] }))).status).toBe(200)
  })
})
