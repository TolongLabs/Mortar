import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parse } from 'yaml'
import { createLogger } from '../records/logger.js'
import { createRedactor } from '../records/redact.js'
import { createBridge } from './clients.js'
import { loadGroupConfig } from './config.js'
import { createDashboard } from './dashboard.js'
import { createGroupGateway } from './gateway.js'
import { lockState, resetGroups } from './reset.js'
import { createGroupState } from './state.js'

// Starts the gateway (docs/trd/agent.md#gateway).
//   node dist/src/group/main.js            run
//   node dist/src/group/main.js --list     print the ids of whoever writes, to fill in the config
//   node dist/src/group/main.js --reset    clear both children's memory and the token maps, with the gateway stopped

const BRIDGE = 'http://127.0.0.1:3010'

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

async function reset(): Promise<void> {
  const configFile = process.env['GROUP_CONFIG'] ?? 'group.yml'
  const config = loadGroupConfig(configFile)
  const unlock = await lockState(config.stateFile)
  const failed = await resetGroups(config, createGroupState(config.stateFile), configFile)
  await unlock()
  if (failed.length > 0) {
    throw new Error(`not cleared: ${failed.join(', ')}. Check that each child is running, then run --reset again`)
  }
  console.log(`cleared: ${config.groups.map((group) => group.chat).join(', ')}`)
}

async function main(): Promise<void> {
  if (process.argv.includes('--list')) return list(process.env['BRIDGE_URL'] ?? BRIDGE)
  if (process.argv.includes('--reset')) return reset()

  const intakeKey = process.env['WHATSAPP_INTAKE_KEY']
  if (!intakeKey) throw new Error('WHATSAPP_INTAKE_KEY is not set')
  const configFile = process.env['GROUP_CONFIG'] ?? 'group.yml'
  const config = loadGroupConfig(configFile)
  await lockState(config.stateFile)
  const logger = createLogger({
    level: 'info',
    module: 'group',
    redactor: createRedactor({ secrets: [intakeKey, process.env['OWNER_TOKEN'] ?? ''].filter(Boolean) })
  })
  const lines = parse(readFileSync('characters/mortar/lines.yml', 'utf8')) as Record<string, string>
  const ownerToken = process.env['OWNER_TOKEN'] ?? ''
  if (!/^[0-9a-f]{64}$/.test(ownerToken)) throw new Error('OWNER_TOKEN must be 64 hex characters: openssl rand -hex 32')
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
    logger,
    ownerToken,
    siteDir: 'site/dist'
  })
  dashboard.listen(Number(process.env['DASHBOARD_PORT'] ?? 9980), '127.0.0.1')
  gateway.start()
  logger.info('group.ready', { groups: config.groups.length })
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => void gateway.stop().then(() => process.exit(0)))
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'the gateway could not start')
  process.exit(1)
})
