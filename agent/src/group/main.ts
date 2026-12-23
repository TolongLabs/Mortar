import { lookup } from 'node:dns/promises'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parse } from 'yaml'
import { createLogger } from '../records/logger.js'
import { createRedactor } from '../records/redact.js'
import { createBridge } from './clients.js'
import { ensureGroupConfig, loadGroupConfig } from './config.js'
import { createDashboard } from './dashboard.js'
import { createGroupGateway } from './gateway.js'
import { createLoginCode, loginLink } from './login.js'
import { lockState, resetGroups } from './reset.js'
import { createGroupState } from './state.js'

// Starts the gateway (docs/trd/agent.md#gateway).
//   node dist/src/group/main.js            run
//   node dist/src/group/main.js --login    print a one-use sign-in link
//   node dist/src/group/main.js --list     print the ids of whoever writes, to fill in the config
//   node dist/src/group/main.js --reset    clear both children's memory and the token maps, with the gateway stopped

const BRIDGE = 'http://127.0.0.1:3010'
const HEX_64 = /^[0-9a-f]{64}$/

function parsePort(raw: string | undefined, fallback: number, name: string): number {
  const port = raw === undefined || raw === '' ? fallback : Number(raw)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`${name} must be a valid port`)
  return port
}

function readChildToken(name: string, ownerToken: string): string | undefined {
  const value = process.env[name]
  if (!value) return undefined
  if (!HEX_64.test(value)) throw new Error(`${name} must be 64 hex characters: openssl rand -hex 32`)
  if (value === ownerToken) throw new Error(`${name} must differ from OWNER_TOKEN`)
  return value
}

/** Prints ids on this screen only. Nothing is stored, sent or logged. */
async function list(bridgeUrl: string): Promise<void> {
  if (!process.stdout.isTTY) throw new Error('--list prints real ids, so it runs in a terminal only')
  const bridge = createBridge(bridgeUrl)
  const shown = new Set<string>()
  console.log('Send one message from each phone in each group. Ctrl+C stops.')
  for (;;) {
    const { messages } = await bridge.messages()
    for (const message of messages) {
      const line = `group ${message.chatId}   sender ${message.senderId}   bot ${message.botIds.join(', ')}`
      if (message.isGroup && !shown.has(line)) console.log(line)
      shown.add(line)
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000))
  }
}

function login(): void {
  if (!process.stdout.isTTY && process.env['LOGIN_TO_PIPE'] !== '1') {
    throw new Error('--login prints a sign-in link, so run it in a terminal or set LOGIN_TO_PIPE=1')
  }
  const configFile = process.env['GROUP_CONFIG'] ?? 'group.yml'
  const config = loadGroupConfig(configFile)
  const port = parsePort(process.env['PUBLIC_PORT'] || process.env['DASHBOARD_PORT'], 9980, 'PUBLIC_PORT')
  const code = createLoginCode(join(dirname(config.stateFile), 'login.json'))
  console.log(loginLink(port, code))
}

async function reset(): Promise<void> {
  const configFile = process.env['GROUP_CONFIG'] ?? 'group.yml'
  const config = loadGroupConfig(configFile)
  const unlock = await lockState(config.stateFile)
  const failed = await resetGroups(config, createGroupState(config.stateFile), configFile)
  await unlock()
  if (failed.length > 0) {
    throw new Error(`not cleared: ${failed.join(', ')}. Check that each child is running, then run --reset again`)
  }
  if (config.groups.length > 0) console.log(`cleared: ${config.groups.map((group) => group.chat).join(', ')}`)
  if (config.setup?.length) console.log(`no group: ${config.setup.map((entry) => entry.chat).join(', ')}`)
}

async function main(): Promise<void> {
  if (process.argv.includes('--list')) return list(process.env['BRIDGE_URL'] ?? BRIDGE)
  if (process.argv.includes('--login')) return login()
  if (process.argv.includes('--reset')) return reset()

  const intakeKey = process.env['WHATSAPP_INTAKE_KEY']
  if (!intakeKey) throw new Error('WHATSAPP_INTAKE_KEY is not set')
  const configFile = process.env['GROUP_CONFIG'] ?? 'group.yml'
  const config = ensureGroupConfig(configFile, process.env)
  await lockState(config.stateFile)
  const ownerToken = process.env['OWNER_TOKEN'] ?? ''
  if (!HEX_64.test(ownerToken)) throw new Error('OWNER_TOKEN must be 64 hex characters: openssl rand -hex 32')
  const childExternal = readChildToken('CHILD_TOKEN_EXTERNAL', ownerToken)
  const childInternal = readChildToken('CHILD_TOKEN_INTERNAL', ownerToken)
  const childTokens = {
    ...(childExternal ? { external: childExternal } : {}),
    ...(childInternal ? { internal: childInternal } : {})
  }
  const dashboardHost = process.env['DASHBOARD_HOST']?.trim() || '127.0.0.1'
  const dashboardPort = parsePort(process.env['DASHBOARD_PORT'], 9980, 'DASHBOARD_PORT')
  const resolved = await lookup(dashboardHost).catch(() => {
    throw new Error('DASHBOARD_HOST cannot be resolved')
  })
  const logger = createLogger({
    level: 'info',
    module: 'group',
    redactor: createRedactor({
      secrets: [intakeKey, ownerToken, childExternal ?? '', childInternal ?? ''].filter(Boolean)
    })
  })
  const lines = parse(readFileSync('characters/mortar/lines.yml', 'utf8')) as Record<string, string>
  const state = createGroupState(config.stateFile)
  const gateway = createGroupGateway({
    config,
    configFile,
    state,
    intakeKey,
    logger,
    childLines: new Set(Object.values(lines)),
    allowedFile: process.env['ALLOWED_FILE'] ?? join(dirname(config.stateFile), 'allowed-senders.json')
  })
  const dashboard = createDashboard({
    config,
    state,
    clear: gateway.clear,
    strangers: gateway.strangers,
    applyMembers: gateway.applyMembers,
    switchGroup: gateway.switchGroup,
    chooseGroup: gateway.chooseGroup,
    loginFile: join(dirname(config.stateFile), 'login.json'),
    childTokens,
    logger,
    ownerToken,
    siteDir: 'site/dist'
  })
  dashboard.listen(dashboardPort, resolved.address)
  gateway.start()
  logger.info('group.ready', { groups: config.groups.length, setup: config.setup?.length ?? 0 })
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void gateway.stop().then(() => process.exit(0)))
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'the gateway could not start')
  process.exit(1)
})
