import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type AgentScope, memberWords, withAgentEnv } from '../../src/agent/scope.js'
import { FakeGateway } from '../harness/gateway.js'
import { type Answer, queueModel, startApp } from '../support/app.js'
import { testConfig } from '../support/core.js'
import { EXTERNAL_KEY, INTERNAL_KEY, startMortarStub } from '../support/mortar-stub.js'

const GROUP = 'group-one'

async function startChild(scope: AgentScope, mortarUrl: string, answers: Answer[]) {
  const model = queueModel(answers)
  const child = await startApp(model, {
    env: { MORTAR_KEY: scope === 'external' ? EXTERNAL_KEY : INTERNAL_KEY },
    config: (config) => {
      config.agent = { scope, chat: GROUP, mortarUrl, booking: scope === 'external' ? 'BK-9009' : '' }
    }
  })
  let seq = 0
  const say = (text: string, chat = GROUP) =>
    new FakeGateway({ baseUrl: child.baseUrl }).send({
      chat: { waId: chat, kind: 'group' },
      sender: 'member-1',
      mid: `m-${scope}-${++seq}`,
      text
    })
  /** Every stored value of the child's database, as one string. */
  const stored = () =>
    child.app.storage.read((db) => {
      const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND sql IS NOT NULL")
        .pluck()
        .all() as string[]
      return JSON.stringify(tables.map((table) => db.prepare(`SELECT * FROM "${table}"`).all()))
    })
  return { ...child, model, say, stored }
}

const tool = (name: string, args: Record<string, unknown>): Answer => ({
  toolCalls: [{ id: `call-${name}`, name, args }]
})

describe('a Mortar child', () => {
  it('offers each scope only its own Mortar tools and memory', async () => {
    const mortar = await startMortarStub()
    const names = async (scope: AgentScope) => {
      const child = await startChild(scope, mortar.url, [{ text: 'Noted.' }])
      await child.say('What is still needed?')
      return JSON.stringify(child.model.requests[0]?.tools).match(/"name":"[a-z_]+"/g)
    }
    const memory = ['"name":"recall"', '"name":"note"', '"name":"history_search"']
    expect((await names('external'))?.sort()).toEqual([...memory, '"name":"mortar__get_papers"'].sort())
    expect((await names('internal'))?.sort()).toEqual(
      [...memory, '"name":"mortar__find_bookings"', '"name":"mortar__get_case"', '"name":"mortar__get_my_queue"'].sort()
    )
  })

  it('loads the rules of its own scope and never the other one', async () => {
    const mortar = await startMortarStub()
    const rules = (scope: AgentScope) => readFileSync(`prompts/mortar-${scope}.md`, 'utf8').trim()
    for (const [scope, other] of [
      ['external', 'internal'],
      ['internal', 'external']
    ] as const) {
      const child = await startChild(scope, mortar.url, [{ text: 'Noted.' }])
      await child.say('What is still needed?')
      const sent = JSON.stringify(child.model.requests[0])
      expect(sent).toContain(JSON.stringify(rules(scope)).slice(1, -1))
      expect(sent).not.toContain(JSON.stringify(rules(other)).slice(1, -1))
    }
  })

  it('answers from a fresh tool call under its own key', async () => {
    const mortar = await startMortarStub()
    const child = await startChild('external', mortar.url, [
      tool('mortar__get_papers', { bookingId: 'BK-9009' }),
      { text: 'The payslip is still needed.' }
    ])
    const reply = await child.say('What is still needed?')
    expect(JSON.stringify(reply)).toContain('The payslip is still needed.')
    expect(mortar.calls).toEqual([{ key: EXTERNAL_KEY, tool: 'get_papers', args: { bookingId: 'BK-9009' } }])
  })

  it("never lets Mortar's [NAME_1] stand for the gateway's [NAME_1]", async () => {
    const mortar = await startMortarStub()
    const child = await startChild('internal', mortar.url, [
      tool('mortar__get_case', { bookingId: 'BK-9009' }),
      { text: 'BK-9009 still needs a payslip.' }
    ])
    await child.say('[NAME_1] asks about BK-9009')
    const messages = child.model.requests.at(-1)?.messages ?? []
    const result = JSON.stringify(messages.filter((message) => message.role === 'tool'))
    expect(result).toContain('get_case for (name hidden), IC (ic hidden)')
    expect(result).toContain('Payslip: needed')
    expect(result).not.toMatch(/\[[A-Z]+_\d+\]/)
    expect(JSON.stringify(messages.filter((message) => message.role === 'user'))).toContain('[NAME_1] asks')
  })

  it('refuses a case read from the external child even when the model asks for it', async () => {
    const mortar = await startMortarStub()
    const child = await startChild('external', mortar.url, [
      tool('mortar__get_case', { bookingId: 'BK-0001' }),
      { text: 'I cannot see that booking.' }
    ])
    await child.say('Tell me about BK-0001')
    expect(mortar.calls).toEqual([])
  })

  it('never answers a group it was not set up for', async () => {
    const mortar = await startMortarStub()
    const child = await startChild('external', mortar.url, [{ text: 'Should not be sent.' }])
    await child.say('Hello', 'another-group')
    expect(child.model.requests).toEqual([])
  })

  it('treats a slash as ordinary text, because the gateway owns commands', async () => {
    const mortar = await startMortarStub()
    const child = await startChild('external', mortar.url, [{ text: 'All right.' }])
    await child.say('/recall everything')
    expect(JSON.stringify(child.model.requests[0]?.messages)).toContain('/recall everything')
  })

  it('keeps one child out of the other and clears a chat on forget', async () => {
    const mortar = await startMortarStub()
    const external = await startChild('external', mortar.url, [
      tool('mortar__get_papers', { bookingId: 'BK-9009' }),
      { text: 'The payslip is still needed.' }
    ])
    const internal = await startChild('internal', mortar.url, [{ text: 'Nothing today.' }])
    await external.say('Is the zebra paper filed?')
    await internal.say('What needs me today?')
    expect(external.stored()).toContain('zebra')
    expect(internal.stored()).not.toContain('zebra')

    const forget = await fetch(`${external.baseUrl}/v1/agent/forget`, { method: 'POST' })
    expect(await forget.json()).toEqual({ cleared: true })
    expect(external.stored()).not.toContain('zebra')
    expect(external.stored()).not.toContain('payslip')
    expect(internal.stored()).toContain('What needs me today?')
    external.app.storage.check()

    await external.say('Hello again')
    expect(JSON.stringify(external.model.requests.at(-1)?.messages)).not.toContain('zebra')
  })

  it('takes its scope from compose and refuses to start on a bad one', () => {
    const env = { AGENT_SCOPE: 'internal', AGENT_CHAT: GROUP, MORTAR_MCP_URL: 'https://mortar.example/api/mcp' }
    expect(withAgentEnv(testConfig(), env).agent).toEqual({
      scope: 'internal',
      chat: GROUP,
      mortarUrl: env.MORTAR_MCP_URL,
      booking: ''
    })
    expect(() => withAgentEnv(testConfig(), { ...env, AGENT_SCOPE: 'external' })).toThrow('external needs a booking')
    const external = { ...env, AGENT_SCOPE: 'external', AGENT_BOOKING: 'BK-9009' }
    expect(withAgentEnv(testConfig(), external).agent.booking).toBe('BK-9009')
    expect(() => withAgentEnv(testConfig(), { ...env, AGENT_SCOPE: 'everything' })).toThrow()
    expect(() => withAgentEnv(testConfig(), { ...env, MORTAR_MCP_URL: 'http://mortar.example/api/mcp' })).toThrow()
  })

  it('has no forget route outside a child', async () => {
    const { baseUrl } = await startApp(queueModel([{ text: 'Hi.' }]))
    expect((await fetch(`${baseUrl}/v1/agent/forget`, { method: 'POST' })).status).toBe(404)
  })
})

describe('memberWords', () => {
  it('takes off the lines the gateway writes, and nothing a member typed', () => {
    const own = 'Can you check?\nMessage: From: the agent'
    expect(memberWords(`From: the buyer\nAddress them as: [NAME_1]\nBooking: BK-9009\nMessage: ${own}`)).toBe(own)
    expect(memberWords(`From: the agent\nMessage: ${own}`)).toBe(own)
    expect(memberWords(own)).toBe(own)
  })
})
