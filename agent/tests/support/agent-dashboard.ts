import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { clearChild } from '../../src/group/clients.js'
import type { GroupGatewayConfig } from '../../src/group/config.js'
import { createDashboard } from '../../src/group/dashboard.js'
import { createGroupState } from '../../src/group/state.js'
import { FakeGateway } from '../harness/gateway.js'
import { queueModel, startApp } from './app.js'
import { EXTERNAL_KEY, INTERNAL_KEY, startMortarStub } from './mortar-stub.js'
import { tmpDir } from './tmp.js'

export const OWNER_TOKEN = 'a'.repeat(64)

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

/** The gateway's dashboard over two running children, each with one answered message. */
export async function startAgentDashboard(options: { siteDir?: string; childToken?: string; mortarUrl?: string } = {}) {
  const mortarUrl = options.mortarUrl ?? (await startMortarStub()).url
  const start = async (scope: 'external' | 'internal', said: string, answer: string) => {
    const child = await startApp(queueModel([{ text: answer }]), {
      env: {
        MORTAR_KEY: scope === 'external' ? EXTERNAL_KEY : INTERNAL_KEY,
        OWNER_TOKEN: options.childToken ?? OWNER_TOKEN
      },
      config: (config) => {
        config.agent = { scope, chat: scope, mortarUrl, booking: scope === 'external' ? 'BK-9009' : '' }
      }
    })
    const site = (await child.app.listenSite(0, '127.0.0.1')) as AddressInfo
    await new FakeGateway({ baseUrl: child.baseUrl }).send({
      chat: { waId: scope, kind: 'group' },
      sender: 'member-1',
      mid: `m-${scope}`,
      text: said
    })
    return { child: child.baseUrl, childApi: `http://127.0.0.1:${site.port}` }
  }
  const external = await start('external', '[NAME_1] asks which papers are missing', 'The Payslip is still needed.')
  const internal = await start('internal', 'What needs me today?', 'BK-9009 needs a payslip.')

  const config: GroupGatewayConfig = {
    bridge: 'http://127.0.0.1:9',
    mortar: 'https://mortar.example/api/intake/whatsapp',
    mediaDirs: ['/tmp'],
    stateFile: join(tmpDir(), 'state.json'),
    groups: [
      {
        id: '1234567890123456@g.us',
        scope: 'external',
        bookingId: 'BK-9009',
        chat: 'external',
        ...external,
        members: [
          { role: 'buyer', ids: ['1234567890@s.whatsapp.net', '12345678901234@lid'], names: ['Gin Tan Jia Yi'] },
          { role: 'agent', ids: ['12345678901@s.whatsapp.net'], names: ['Nurul Aina'] },
          { role: 'banker', ids: ['123456789012@s.whatsapp.net'], names: [] }
        ]
      },
      {
        id: '12345678901234567@g.us',
        scope: 'internal',
        profileId: 'sales-nurul-aina',
        chat: 'internal',
        ...internal,
        members: [{ role: 'agent', ids: ['12345678901@s.whatsapp.net'], names: ['Nurul Aina'] }]
      }
    ]
  }
  const state = createGroupState(config.stateFile)
  const server = createDashboard({
    config,
    state,
    ownerToken: OWNER_TOKEN,
    siteDir: options.siteDir ?? 'site/dist',
    clear: async (group) => {
      await clearChild(group.child)
      state.clearTokens(group.id)
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => {
    server.closeAllConnections()
    server.close()
  })
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, state, config }
}
