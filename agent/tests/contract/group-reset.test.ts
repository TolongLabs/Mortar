import { execFile } from 'node:child_process'
import { existsSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { lockState } from '../../src/group/reset.js'
import { createGroupState } from '../../src/group/state.js'
import { tmpDir } from '../support/tmp.js'

const EXT = '000000000000000000@g.us'
const INT = '123456789012345678@g.us'

const closers: (() => unknown)[] = []
afterEach(async () => {
  for (const close of closers.splice(0)) await close()
})

async function child() {
  const seen = { status: 200, calls: [] as string[], onClear: () => {} }
  const server = createServer((req, res) => {
    seen.calls.push(`${req.method} ${req.url}`)
    seen.onClear()
    res.writeHead(seen.status).end('{}')
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => server.close())
  return { seen, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }
}

async function setup() {
  const dir = tmpDir()
  const external = await child()
  const internal = await child()
  const stateFile = join(dir, 'state.json')
  const members = [{ role: 'agent', ids: ['000000000000@s.whatsapp.net'] }]
  // JSON is YAML.
  const configFile = join(dir, 'group.yml')
  writeFileSync(
    configFile,
    JSON.stringify({
      bridge: 'http://127.0.0.1:9',
      mortar: 'https://mortar.invalid/api/intake/whatsapp',
      mediaDirs: [dir],
      stateFile,
      groups: [
        {
          id: EXT,
          scope: 'external',
          bookingId: 'BK-9009',
          chat: 'external',
          child: external.url,
          childApi: external.url,
          members
        },
        {
          id: INT,
          scope: 'internal',
          profileId: 'nurul-aina',
          chat: 'internal',
          child: internal.url,
          childApi: internal.url,
          members
        }
      ]
    })
  )
  const state = createGroupState(stateFile)
  for (const id of [EXT, INT]) state.forModel(id, 'Gin Tan Jia Yi', ['Gin Tan Jia Yi'])
  state.setMuted(EXT, true)
  state.setEnabled(INT, 'help', false)
  const chats = () =>
    (JSON.parse(readFileSync(stateFile, 'utf8')) as { chats: Record<string, { tokens: Record<string, string> }> }).chats
  /** The real command, as the operator runs it. */
  const run = (...args: string[]) =>
    new Promise<{ code: number; out: string }>((resolve) => {
      execFile(
        process.execPath,
        ['--import', 'tsx', 'src/group/main.ts', ...args],
        { env: { PATH: process.env['PATH'], GROUP_CONFIG: configFile, WHATSAPP_INTAKE_KEY: 'stub-intake-key' } },
        (error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, out: stdout + stderr })
      )
    })
  return { external, internal, stateFile, chats, run }
}

it('clears both children and both token maps, and keeps mutes and switches', async () => {
  const g = await setup()
  let tokensDuringClear = 0
  g.external.seen.onClear = () => {
    tokensDuringClear = Object.keys(g.chats()[EXT]?.tokens ?? {}).length
  }
  expect(Object.keys(g.chats()[EXT]?.tokens ?? {})).toHaveLength(1)
  expect(await g.run('--reset')).toEqual({ code: 0, out: 'cleared: external, internal\n' })
  expect(g.external.seen.calls).toEqual(['POST /v1/agent/forget'])
  expect(g.internal.seen.calls).toEqual(['POST /v1/agent/forget'])
  expect(tokensDuringClear).toBe(1)
  expect(g.chats()).toEqual({
    [EXT]: { tokens: {}, muted: true, off: [] },
    [INT]: { tokens: {}, muted: false, off: ['help'] }
  })
})

it('keeps the map of a child it could not clear, clears the other and fails', async () => {
  const g = await setup()
  g.external.seen.status = 500
  const { code, out } = await g.run('--reset')
  expect(code).toBe(1)
  expect(out).toContain('not cleared: external.')
  expect(Object.keys(g.chats()[EXT]?.tokens ?? {})).toHaveLength(1)
  expect(g.chats()[INT]?.tokens).toEqual({})
})

it('changes nothing while another process uses the state, and the gateway takes the same lock', async () => {
  const g = await setup()
  const before = g.chats()
  const unlock = await lockState(g.stateFile)
  closers.push(unlock)
  for (const args of [['--reset'], []]) {
    const { code, out } = await g.run(...args)
    expect(code).toBe(1)
    expect(out).toContain('stop it first')
  }
  expect(g.external.seen.calls).toEqual([])
  expect(g.chats()).toEqual(before)
  expect(existsSync(`${g.stateFile}.next`)).toBe(false)
})

it('has one lock for a state file and a link to it', async () => {
  const g = await setup()
  const link = `${g.stateFile}.link`
  symlinkSync(g.stateFile, link)
  closers.push(await lockState(g.stateFile))
  await expect(lockState(link)).rejects.toThrow('stop it first')
})

it.each([`{"chats":{"${EXT}":BAD}}`, `{"chats":{"${EXT}":{"muted":1}}}`])(
  'prints nothing from a broken state file',
  async (text) => {
    const g = await setup()
    writeFileSync(g.stateFile, text)
    expect(await g.run('--reset')).toEqual({ code: 1, out: 'the state file is not valid\n' })
    expect(g.external.seen.calls).toEqual([])
  }
)
