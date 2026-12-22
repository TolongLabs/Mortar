import { describe, expect, it, vi } from 'vitest'
import { type CommandName, createGroupCommands, REPLIES, type Role } from '../../src/group/commands.js'

function setup(options: { off?: CommandName[]; clear?: () => Promise<void> } = {}) {
  let time = 1_000
  const muted = new Set<string>()
  const clear = vi.fn(options.clear ?? (async () => {}))
  const run = createGroupCommands({
    botIds: ['60000000000', 'bot-lid'],
    enabled: (_chat, command) => !options.off?.includes(command),
    muted: (chat) => muted.has(chat),
    setMuted: (chat, on) => void (on ? muted.add(chat) : muted.delete(chat)),
    clear,
    now: () => time
  })
  const say = (text: string, role: Role | undefined = 'agent', sender: string = role ?? 'x', chat = 'group-one') =>
    run({ chat, sender, role, text })
  return { say, run, clear, muted, pass: (ms: number) => (time += ms) }
}

const command = (reply?: string) => (reply === undefined ? { type: 'command' } : { type: 'command', reply })

describe('group commands', () => {
  it('reads a command only when it opens the message', async () => {
    const { say, clear } = setup()
    for (const text of ['please do not /forget this', 'hello', '/', '@someone /forget', '1/2 paid', '/forget/this']) {
      expect(await say(text)).toEqual({ type: 'text' })
    }
    expect(await say('  /FORGET')).toEqual(command(REPLIES.forgetAsk))
    expect(await say('@60000000000 /mute')).toEqual(command(REPLIES.mute))
    expect(clear).not.toHaveBeenCalled()
  })

  it('reads one command per message', async () => {
    const { say, muted } = setup()
    expect(await say('/forget /mute')).toEqual(command(REPLIES.forgetAsk))
    expect(muted.size).toBe(0)
  })

  it('gives an unknown command, an unknown sender or a switched-off command no reply', async () => {
    const { say, run } = setup({ off: ['mute'] })
    expect(await say('/recall everything')).toEqual(command())
    expect(await say('/constructor')).toEqual(command())
    expect(await say('/mute')).toEqual(command())
    expect(await run({ chat: 'group-one', sender: 'x', role: undefined, text: '/help' })).toEqual(command())
  })

  it('refuses a staff command from anyone else and wipes nothing', async () => {
    const { say, clear, muted } = setup()
    for (const role of ['buyer', 'banker', 'solicitor'] as const) {
      for (const text of ['/forget', '/forget confirm', '/forget confirm', '/mute', '/unmute']) {
        expect(await say(text, role)).toEqual(command(REPLIES.staffOnly))
      }
    }
    expect(clear).not.toHaveBeenCalled()
    expect(muted.size).toBe(0)
  })

  it('clears once, for the staff member who asked, within 60 seconds', async () => {
    const { say, clear, pass } = setup()
    expect(await say('/forget confirm')).toEqual(command(REPLIES.forgetAsk))
    expect(await say('/forget confirm', 'agent', 'other-staff')).toEqual(command(REPLIES.forgetAsk))
    expect(await say('/forget confirm', 'agent', 'agent', 'group-two')).toEqual(command(REPLIES.forgetAsk))
    pass(60_001)
    expect(await say('/forget confirm')).toEqual(command(REPLIES.forgetAsk))
    expect(clear).not.toHaveBeenCalled()
    pass(60_000)
    expect(await say('/forget confirm')).toEqual(command(REPLIES.forgetDone))
    expect(clear.mock.calls).toEqual([['group-one']])
    expect(await say('/forget confirm')).toEqual(command(REPLIES.forgetAsk))
  })

  it('never says cleared when the clear failed', async () => {
    const { say } = setup({ clear: () => Promise.reject(new Error('child is down')) })
    await say('/forget')
    expect(await say('/forget confirm')).toEqual(command(REPLIES.forgetFailed))
  })

  it('lists only the commands the sender may use', async () => {
    const { say } = setup({ off: ['mute'] })
    expect(await say('/help', 'buyer')).toEqual(command('/help: show what you can use here'))
    const staff = await say('/help')
    expect(staff).toMatchObject({ reply: expect.stringContaining('/forget') })
    expect(JSON.stringify(staff)).not.toContain('/mute')
  })

  it('stays quiet in a muted group until staff unmute it', async () => {
    const { say } = setup()
    await say('/mute')
    expect(await say('/help')).toEqual(command())
    expect(await say('/forget', 'buyer')).toEqual(command())
    expect(await say('/unmute')).toEqual(command(REPLIES.unmute))
    expect(await say('/help', 'buyer')).toEqual(command('/help: show what you can use here'))
  })
})
