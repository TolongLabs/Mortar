import { createServer } from 'node:http'
import { normalizeWhatsAppIdentifier } from './allowlist.js'
import { expandFullIds } from './ids.js'

// The bridge's routes. It listens on 127.0.0.1 only.

const MAX_BODY = 100 * 1024
const MAX_MESSAGE_LENGTH = 4096
const CHUNK_DELAY_MS = 300
const SEND_TIMEOUT_MS = 60_000
const GROUPS_FRESH_MS = 15_000
const HOSTS = new Set(['localhost', '127.0.0.1', '::1'])

function splitLongMessage(message, maxLength = MAX_MESSAGE_LENGTH) {
  const text = String(message || '')
  if (!text) return []
  if (text.length <= maxLength) return [text]

  const chunks = []
  let remaining = text
  while (remaining.length > maxLength) {
    let splitAt = remaining.lastIndexOf('\n', maxLength)
    if (splitAt < Math.floor(maxLength / 2)) {
      splitAt = remaining.lastIndexOf(' ', maxLength)
    }
    if (splitAt < 1) splitAt = maxLength

    chunks.push(remaining.slice(0, splitAt).trimEnd())
    remaining = remaining.slice(splitAt).trimStart()
  }
  if (remaining) chunks.push(remaining)
  return chunks
}

/** Baileys can hang on a send, so it is given up on. */
function sendWithTimeout(sock, chatId, payload) {
  let timer
  const late = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`sendMessage timed out after ${SEND_TIMEOUT_MS / 1000}s`)),
      SEND_TIMEOUT_MS
    )
  })
  return Promise.race([sock.sendMessage(chatId, payload), late]).finally(() => clearTimeout(timer))
}

/** The body of a JSON request, or undefined. */
async function readJson(request) {
  if (!/^application\/json(\s*;|$)/i.test(request.headers['content-type'] ?? '')) return undefined
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY) return undefined
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return undefined
  }
}

export function createBridgeServer({ link, inbox, sessionDir = '' }) {
  const send = async (request) => {
    const sock = link.socket()
    if (!sock) return [503, { error: 'Not connected to WhatsApp' }]
    const { chatId, message } = (await readJson(request)) ?? {}
    if (!chatId || !message) return [400, { error: 'chatId and message are required' }]
    try {
      const chunks = splitLongMessage(message)
      const messageIds = []
      for (let i = 0; i < chunks.length; i += 1) {
        const sent = await sendWithTimeout(sock, chatId, { text: chunks[i] })
        if (sent?.key?.id) messageIds.push(sent.key.id)
        if (i < chunks.length - 1) await new Promise((resolve) => setTimeout(resolve, CHUNK_DELAY_MS))
      }
      return [200, { success: true, messageId: messageIds[messageIds.length - 1], messageIds }]
    } catch {
      // The library's own words can name the chat.
      return [500, { error: 'send_failed' }]
    }
  }

  const chat = async (chatId) => {
    const sock = link.socket()
    const isGroup = chatId.endsWith('@g.us')
    if (isGroup && sock) {
      try {
        const metadata = await sock.groupMetadata(chatId)
        return [200, { name: metadata.subject, isGroup: true, participants: metadata.participants.map((p) => p.id) }]
      } catch {
        // Fall through to default
      }
    }
    return [200, { name: chatId.replace(/@.*/, ''), isGroup, participants: [] }]
  }

  /** WhatsApp limits how often all groups may be asked for, and the dashboard asks on every load and save. */
  let fetched = { at: 0, sock: undefined, all: [] }
  const groups = async () => {
    const sock = link.socket()
    if (!sock) return [503, { error: 'Not connected to WhatsApp' }]
    if (fetched.sock !== sock || Date.now() - fetched.at > GROUPS_FRESH_MS) {
      fetched = { at: Date.now(), sock, all: Object.values(await sock.groupFetchAllParticipating()) }
    }
    const botKeys = new Set(expandFullIds([sock.user?.id, sock.user?.lid], sessionDir).map(normalizeWhatsAppIdentifier))
    return [
      200,
      {
        groups: fetched.all.map((g) => ({
          id: g.id,
          name: g.subject,
          people: g.participants
            .map((p) => {
              const ids = expandFullIds(
                [p.id, { value: p.lid, server: 'lid' }, { value: p.phoneNumber, server: 's.whatsapp.net' }],
                sessionDir
              )
              const bot = ids.some((id) => botKeys.has(normalizeWhatsAppIdentifier(id)))
              return { ids, bot }
            })
            .filter((person) => person.ids.length > 0)
        }))
      }
    ]
  }

  const route = async (request) => {
    // A web page under its own host name could be pointed at 127.0.0.1 (GHSA-ppp5-vxwm-4cf7).
    const host = (request.headers.host ?? '')
      .trim()
      .replace(/:\d*$/, '')
      .replace(/^\[|\]$/g, '')
      .toLowerCase()
    if (!HOSTS.has(host)) return [400, { error: 'Invalid Host header. Bridge accepts loopback hosts only.' }]
    const { pathname } = new URL(request.url ?? '/', 'http://127.0.0.1')
    const call = `${request.method} ${pathname}`
    if (call === 'GET /messages') return [200, inbox.drain()]
    if (call === 'POST /send') return send(request)
    if (call === 'GET /groups') return groups()
    if (call === 'GET /link') return [200, link.status()]
    if (call === 'POST /link/start' || call === 'POST /link/stop') {
      // Another site's page can post a form here. It cannot send this content type.
      if ((await readJson(request)) === undefined) return [415, { error: 'send application/json' }]
      if (pathname.endsWith('start')) link.start()
      else link.stop()
      return [200, link.status()]
    }
    if (request.method === 'GET' && pathname.startsWith('/chat/')) {
      return chat(decodeURIComponent(pathname.slice('/chat/'.length)))
    }
    if (call === 'GET /health') {
      const status = link.socket() ? 'connected' : 'disconnected'
      return [200, { status, queueLength: inbox.size(), uptime: process.uptime() }]
    }
    return [404, { error: 'not_found' }]
  }

  return createServer((request, response) => {
    route(request)
      .catch(() => [500, { error: 'internal' }])
      .then(([status, body]) => {
        response
          .writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
          .end(JSON.stringify(body))
      })
  })
}
