/**
 * C2 route tests: /api/layouts/* against an in-memory LayoutStore. Uses the committed sample
 * DXFs (server/fixtures/layouts, docs/cad/samples). Settings mapping wins over the site plan.
 */
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Database } from '../../db'
import { createApp, type App } from '../app'

const sample = (f: string) =>
  readFileSync(
    resolve(import.meta.dir, f === 'site-plan.dxf' ? '../../../docs/cad/samples' : '../../fixtures/layouts', f),
    'utf8'
  )

type Store = NonNullable<Database['layouts']>
function fakeStore(): Store {
  let plans: Record<string, { filename: string; plan: Awaited<ReturnType<Store['getPlan']>> }> = {}
  let rules: Awaited<ReturnType<Store['getRules']>> = []
  let site: Awaited<ReturnType<Store['getSiteUnits']>> = []
  return {
    async listPlans() {
      return Object.entries(plans).map(([name, p]) => ({
        name,
        filename: p.filename,
        uploadedAt: '2026-09-18T12:00:00+08:00',
        rooms: p.plan?.rooms.length ?? 0
      }))
    },
    async getPlan(name) {
      return plans[name]?.plan ?? null
    },
    async setPlan(name, filename, plan) {
      plans = { ...plans, [name]: { filename, plan } }
    },
    async getRules() {
      return rules
    },
    async setRules(r) {
      rules = r
    },
    async getSiteUnits() {
      return site
    },
    async setSiteUnits(u) {
      site = u
    }
  }
}

const makeApp = (): App =>
  createApp({
    db: {
      ping: async () => {},
      sessionSecret: async () => 'test-session-secret',
      layouts: fakeStore()
    } as unknown as Database,
    jev: {} as never,
    jevAvailable: false
  })

const sessions = new WeakMap<App, Map<string, string>>()
async function as(app: App, profileId: string, path: string, init?: RequestInit) {
  const jar = sessions.get(app) ?? sessions.set(app, new Map()).get(app)!
  let cookie = jar.get(profileId)
  if (!cookie) {
    const r = await app.fetch(
      new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId }) })
    )
    cookie = r?.headers.get('set-cookie')?.split(';')[0] ?? ''
    jar.set(profileId, cookie)
  }
  const headers = new Headers(init?.headers)
  headers.set('cookie', cookie)
  return app.fetch(new Request(`http://test${path}`, { ...init, headers }))
}
const upload = (name: string, text: string) => {
  const form = new FormData()
  form.set('file', new File([text], name, { type: 'application/octet-stream' }))
  return { method: 'POST', body: form }
}
type Body = {
  layout: string | null
  source: string | null
  plan: { rooms: unknown[] } | null
  plans: unknown[]
  rules: unknown[]
  siteUnits: number
}
const body = async (res: Promise<Response | null>) => (await (await res)!.json()) as Body
const put = (body: unknown) => ({ method: 'PUT', body: JSON.stringify(body) })

describe('layout uploads and mapping: who may change them', () => {
  const NON_MANAGERS = ['sales-nurul-aina', 'loan-tan-mei-ling', 'legal-admin']
  test.each(NON_MANAGERS)('%s gets 403 on every write route and nothing is stored', async (id) => {
    const app = makeApp()
    expect((await as(app, id, '/api/layouts/A/plan', upload('a.dxf', sample('layout-a.dxf'))))?.status).toBe(403)
    expect((await as(app, id, '/api/layouts/site-plan', upload('s.dxf', sample('site-plan.dxf'))))?.status).toBe(403)
    expect(
      (await as(app, id, '/api/layouts/mapping', put({ rules: [{ block: 'A', from: '01', to: '02', layout: 'A' }] })))
        ?.status
    ).toBe(403)
    const list = await body(as(app, 'manager', '/api/layouts'))
    expect(list).toMatchObject({ plans: [], rules: [] })
  })

  test('any signed-in persona can read a unit lookup', async () => {
    const res = await as(makeApp(), 'legal-admin', '/api/layouts/unit/A-05-02')
    expect(res?.status).toBe(200)
    expect(await res?.json()).toEqual({ layout: null, source: null, plan: null })
  })
})

describe('upload errors', () => {
  test('.dwg -> 415 with the Save-as-DXF message', async () => {
    const res = await as(makeApp(), 'manager', '/api/layouts/A/plan', upload('plan.dwg', 'AC1018 binary'))
    expect(res?.status).toBe(415)
    expect(((await res?.json()) as { error: string }).error).toBe(
      'Save as DXF from AutoCAD (File > Save As > DXF) and upload that.'
    )
  })

  test('wrong layers -> 400 listing the layers found and the ones missing', async () => {
    const bad = [
      '0',
      'SECTION',
      '2',
      'ENTITIES',
      '0',
      'LINE',
      '8',
      'A-WALL',
      '10',
      '0',
      '20',
      '0',
      '11',
      '1',
      '21',
      '1',
      '0',
      'ENDSEC',
      '0',
      'EOF'
    ].join('\n')
    const res = await as(makeApp(), 'manager', '/api/layouts/A/plan', upload('bad.dxf', bad))
    expect(res?.status).toBe(400)
    const body = (await res?.json()) as { error: string; found: string[]; missing: string[] }
    expect(body.found).toContain('A-WALL')
    expect(body.missing).toEqual(expect.arrayContaining(['M-WALL', 'M-ROOM']))
    expect(body.error).toMatch(/M-WALL/)
  })

  test('not a drawing, wrong extension, no file: plain 400 (never a 500)', async () => {
    const app = makeApp()
    expect((await as(app, 'manager', '/api/layouts/A/plan', upload('x.dxf', 'hello')))?.status).toBe(400)
    expect((await as(app, 'manager', '/api/layouts/A/plan', upload('x.pdf', '%PDF')))?.status).toBe(400)
    expect((await as(app, 'manager', '/api/layouts/A/plan', { method: 'POST', body: new FormData() }))?.status).toBe(
      400
    )
    expect((await as(app, 'manager', '/api/layouts/site-plan', upload('x.dxf', sample('layout-a.dxf'))))?.status).toBe(
      400
    ) // floor plan has no M-UNIT
  })

  test('bad mapping ranges: 400 with a reason', async () => {
    const app = makeApp()
    for (const rules of [
      [{ block: 'A', from: 'zz', to: '02', layout: 'A' }],
      [{ block: 'A', from: '05', to: '02', layout: 'A' }],
      [{ block: 'A', from: '01', to: '02' }],
      'nope'
    ])
      expect((await as(app, 'manager', '/api/layouts/mapping', put({ rules })))?.status).toBe(400)
  })
})

describe('Settings wins over the site plan', () => {
  test('upload plans, site plan and mapping, then look units up', async () => {
    const app = makeApp()
    expect(
      (await as(app, 'manager', '/api/layouts/A/plan', upload('layout-a.dxf', sample('layout-a.dxf'))))?.status
    ).toBe(200)
    expect(
      (await as(app, 'manager', '/api/layouts/B/plan', upload('layout-b.dxf', sample('layout-b.dxf'))))?.status
    ).toBe(200)
    const site = await as(app, 'manager', '/api/layouts/site-plan', upload('site-plan.dxf', sample('site-plan.dxf')))
    expect(site?.status).toBe(200)
    expect(await site?.json()).toMatchObject({ found: 8 })
    // site plan alone: A-05-02 is layout B
    let unit = await body(as(app, 'sales-nurul-aina', '/api/layouts/unit/A-05-02'))
    expect(unit).toMatchObject({ layout: 'B', source: 'site-plan' })
    expect(unit.plan?.rooms.length).toBeGreaterThan(0)
    // Settings says units 02..02 of block A are layout A: it wins
    const saved = await as(
      app,
      'manager',
      '/api/layouts/mapping',
      put({ rules: [{ block: 'a', from: '02', to: '02', layout: 'A' }] })
    )
    expect(saved?.status).toBe(200)
    unit = await body(as(app, 'sales-nurul-aina', '/api/layouts/unit/A-05-02'))
    expect(unit).toMatchObject({ layout: 'A', source: 'settings' })
    // any other unit still comes from the site plan; same unit number on another floor comes from Settings
    expect(await body(as(app, 'manager', '/api/layouts/unit/A-05-04'))).toMatchObject({
      layout: 'B',
      source: 'site-plan'
    })
    expect(await body(as(app, 'manager', '/api/layouts/unit/A-12-02'))).toMatchObject({
      layout: 'A',
      source: 'settings'
    })
    // a unit in no rule and not on the site plan: card only
    expect(await body(as(app, 'manager', '/api/layouts/unit/C-03-09'))).toMatchObject({
      layout: null,
      source: null,
      plan: null
    })
  })

  test('GET /api/layouts lists plans (name, file, rooms), the ranges and the site-plan unit count', async () => {
    const app = makeApp()
    await as(app, 'manager', '/api/layouts/A/plan', upload('layout-a.dxf', sample('layout-a.dxf')))
    await as(app, 'manager', '/api/layouts/site-plan', upload('site-plan.dxf', sample('site-plan.dxf')))
    await as(
      app,
      'manager',
      '/api/layouts/mapping',
      put({ rules: [{ block: 'A', from: '01', to: '02', layout: 'A' }] })
    )
    const list = await body(as(app, 'sales-nurul-aina', '/api/layouts'))
    expect(list.plans).toEqual([
      expect.objectContaining({ name: 'A', filename: 'layout-a.dxf', rooms: expect.any(Number) })
    ])
    expect(list.rules).toEqual([{ block: 'A', from: '01', to: '02', layout: 'A' }])
    expect(list.siteUnits).toBe(8)
  })

  test('a layout name with odd characters is refused', async () => {
    const res = await as(makeApp(), 'manager', '/api/layouts/..%2Fetc/plan', upload('a.dxf', sample('layout-a.dxf')))
    expect(res?.status).toBe(400)
  })
})
