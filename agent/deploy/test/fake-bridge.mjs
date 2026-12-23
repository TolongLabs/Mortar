// Test-only bridge entrypoint: uses the real allowed.js, inbox.js, link.js and server.js with a fake WhatsApp socket.
// Never imports Baileys and never contacts WhatsApp.
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import path from 'node:path'
import { createAllowed } from '/app/allowed.js'
import { createInbox } from '/app/inbox.js'
import { createLink } from '/app/link.js'
import { createBridgeServer } from '/app/server.js'

const PORT = 3010
const CONTROL_PORT = 3011
const SESSION_DIR = '/session'
const ALLOWED_FILE = '/allowed/allowed-senders.json'
const HOME = path.join(process.env.HOME || '/media', '.hermes')

const BOT_ID = '000000000@s.whatsapp.net'
const BUYER_ID = '1234567890@s.whatsapp.net'
const AGENT_ID = '12345678901@s.whatsapp.net'
const EXT_GROUP = '1234567890123456@g.us'
const INT_GROUP = '12345678901234567@g.us'

const GROUPS = [
  {
    id: EXT_GROUP,
    subject: 'Buyer Demo Group',
    participants: [
      { id: BUYER_ID, phoneNumber: '1234567890' },
      { id: AGENT_ID, phoneNumber: '12345678901' },
      { id: BOT_ID, phoneNumber: '000000000' }
    ]
  },
  {
    id: INT_GROUP,
    subject: 'Staff Demo Group',
    participants: [
      { id: AGENT_ID, phoneNumber: '12345678901' },
      { id: BOT_ID, phoneNumber: '000000000' }
    ]
  }
]

const log = (line) => process.stdout.write(`[bridge] ${line}\n`)
let socketCalls = 0
let currentSock = null
const sent = []

async function makeSocket() {
  return () => {
    socketCalls += 1
    const ev = new EventEmitter()
    const sock = {
      ev,
      user: { id: '000000000:1@s.whatsapp.net' },
      async groupFetchAllParticipating() {
        return Object.fromEntries(GROUPS.map((g) => [g.id, g]))
      },
      async groupMetadata(chatId) {
        const g = GROUPS.find((item) => item.id === chatId)
        if (!g) throw new Error('not_found')
        return g
      },
      async sendMessage(chatId, payload) {
        const id = `fake-${sent.length + 1}`
        sent.push({ chatId, text: payload.text, messageId: id })
        return { key: { id } }
      },
      end() {}
    }
    currentSock = sock
    setTimeout(() => {
      if (currentSock !== sock) return
      // Like WhatsApp: a saved login opens, and only a new one asks for a scan.
      const saved = existsSync(path.join(SESSION_DIR, 'creds.json'))
      ev.emit('connection.update', saved ? { connection: 'open' } : { qr: 'TEST-QR-VALUE-DO-NOT-LOG' })
    }, 50)
    return sock
  }
}

const inbox = createInbox({
  allowed: createAllowed(ALLOWED_FILE),
  sessionDir: SESSION_DIR,
  home: HOME,
  download: async () => Buffer.from('fake-file'),
  log
})

const link = createLink({
  makeSocket,
  clock: { now: Date.now, setTimeout, clearTimeout },
  sessionDir: SESSION_DIR,
  onUpsert: (sock, upsert) => inbox.receive(sock, upsert).catch(() => log('a message could not be read')),
  log
})

function readJson(req) {
  return new Promise((resolve) => {
    const chunks = []
    req.on('data', (chunk) => chunks.push(chunk))
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        resolve({})
      }
    })
  })
}

const control = createServer(async (req, res) => {
  const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
  if (req.method === 'GET' && req.url === '/_test/state') {
    return send(200, { socketCalls, sent, link: link.status() })
  }
  if (req.method === 'POST' && req.url === '/_test/scan') {
    mkdirSync(SESSION_DIR, { recursive: true })
    writeFileSync(path.join(SESSION_DIR, 'creds.json'), JSON.stringify({ me: { id: '000000000:1@s.whatsapp.net' } }))
    currentSock?.ev.emit('connection.update', { connection: 'open' })
    return send(200, { ok: true, link: link.status() })
  }
  if (req.method === 'POST' && req.url === '/_test/refuse') {
    currentSock?.ev.emit('connection.update', {
      connection: 'close',
      lastDisconnect: { error: { output: { statusCode: 401 } } }
    })
    return send(200, { ok: true, link: link.status() })
  }
  if (req.method === 'POST' && req.url === '/_test/message') {
    const body = await readJson(req)
    if (!currentSock) return send(503, { error: 'not_connected' })
    const msg = {
      key: {
        id: body.messageId || `msg-${Date.now()}`,
        fromMe: false,
        remoteJid: body.chatId || EXT_GROUP,
        participant: body.senderId || BUYER_ID
      },
      pushName: body.pushName || 'Demo Buyer',
      messageTimestamp: Math.floor(Date.now() / 1000),
      message: {
        extendedTextMessage: {
          text: body.text || 'What papers are still needed?',
          contextInfo: { mentionedJid: [BOT_ID] }
        }
      }
    }
    currentSock.ev.emit('messages.upsert', { type: 'notify', messages: [msg] })
    return send(200, { ok: true })
  }
  return send(404, { error: 'not_found' })
})

createBridgeServer({ link, inbox, sessionDir: SESSION_DIR }).listen(PORT, '127.0.0.1', () => {
  log(`listening on port ${PORT}`)
  link.boot()
})
control.listen(CONTROL_PORT, '127.0.0.1')

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    link.close()
    process.exit(0)
  })
}
