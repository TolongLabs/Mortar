/** AC-A31: a story-unit clash makes Add Demo Data answer 409 and name the unit; other errors stay errors. */
import { describe, expect, test } from 'bun:test'
import { createApp } from '../app'
import { DemoUnitConflictError } from '../../db/reset'

const appWith = (addDemoData: () => Promise<never>) =>
  createApp({
    db: { forgetSnapshot() {}, sessionSecret: async () => 'test-secret' } as never,
    jev: {} as never,
    addDemoData,
    deleteDemoData: async () => {},
    jevAvailable: false
  })

async function addAs(app: ReturnType<typeof createApp>, profileId: string) {
  const selected = await app.fetch(
    new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId }) })
  )
  const cookie = selected?.headers.get('set-cookie')?.split(';')[0] ?? ''
  return app.fetch(new Request('http://test/api/admin/demo/add', { method: 'POST', headers: { cookie } }))
}

describe('POST /api/admin/demo/add on a unit clash', () => {
  test('answers 409 with the conflicting unit named', async () => {
    const res = await addAs(
      appWith(async () => {
        throw new DemoUnitConflictError('A-12-03')
      }),
      'manager'
    )
    expect(res?.status).toBe(409)
    expect(await res?.text()).toContain('A-12-03')
  })
  test('any other failure is not turned into a 409', async () => {
    const res = await addAs(
      appWith(async () => {
        throw new Error('boom')
      }),
      'manager'
    )
    expect(res?.status).not.toBe(409)
  })
})
