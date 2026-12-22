#!/usr/bin/env node
/**
 * The WhatsApp bridge (docs/trd/agent.md#bridge), from Hermes Agent: see NOTICE. The only file that imports Baileys.
 *
 *   node bridge.js --port 3010 --session <folder> --allowed <file>
 */
import path from 'node:path'
import {
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  makeWASocket,
  useMultiFileAuthState
} from '@whiskeysockets/baileys'
import pino from 'pino'
import { createAllowed } from './allowed.js'
import { createInbox } from './inbox.js'
import { createLink } from './link.js'
import { createBridgeServer } from './server.js'

const args = process.argv.slice(2)
function getArg(name, defaultVal) {
  const idx = args.indexOf(`--${name}`)
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : defaultVal
}

const PORT = parseInt(getArg('port', '3000'), 10)
const HOME = path.join(process.env.HOME || '~', '.hermes')
const SESSION_DIR = getArg('session', path.join(HOME, 'whatsapp', 'session'))

const log = (line) => process.stdout.write(`[bridge] ${line}\n`)
// Baileys and libsignal print ids, names and session keys on their own.
for (const method of ['log', 'info', 'warn', 'error', 'debug', 'trace']) console[method] = () => {}
const logger = pino({ level: 'silent' })
// Node would print the error itself, and it can name a chat. A rejection nobody handles arrives here too.
process.on('uncaughtException', (error) => {
  log(`crashed: ${error.name}`)
  process.exit(1)
})

async function makeSocket(sessionDir) {
  const { state, saveCreds } = await useMultiFileAuthState(sessionDir)
  const { version } = await fetchLatestBaileysVersion()
  return () => {
    const sock = makeWASocket({
      version,
      auth: state,
      logger,
      printQRInTerminal: false,
      browser: ['Hermes Agent', 'Chrome', '120.0'],
      syncFullHistory: false,
      markOnlineOnConnect: false,
      // Required for Baileys 7.x: without this, incoming messages that need
      // E2EE session re-establishment are silently dropped (msg.message === null)
      getMessage: async () => {
        // We don't maintain a message store, so return a placeholder.
        // This is enough for Baileys to complete the retry handshake.
        return { conversation: '' }
      }
    })
    sock.ev.on('creds.update', saveCreds)
    return sock
  }
}

const inbox = createInbox({
  allowed: createAllowed(getArg('allowed', '')),
  sessionDir: SESSION_DIR,
  home: HOME,
  download: (msg, sock) =>
    downloadMediaMessage(msg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage }),
  log
})
const link = createLink({
  makeSocket,
  clock: { now: Date.now, setTimeout, clearTimeout },
  sessionDir: SESSION_DIR,
  onUpsert: (sock, upsert) => inbox.receive(sock, upsert).catch(() => log('a message could not be read')),
  log
})

// The port is taken first, so that a second bridge on the same session never connects.
createBridgeServer({ link, inbox, sessionDir: SESSION_DIR }).listen(PORT, '127.0.0.1', () => {
  log(`listening on port ${PORT}`)
  link.boot()
})
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    link.close()
    process.exit(0)
  })
}
