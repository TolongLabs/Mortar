import { randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { matchesAllowedUser } from './allowlist.js'
import { expandFullIds } from './ids.js'

// What came in since the last poll. The message has the original bridge's shape.

const MAX_QUEUE_SIZE = 100

function normalizeWhatsAppId(value) {
  if (!value) return ''
  return String(value).replace(':', '@')
}

function getMessageContent(msg) {
  const content = msg?.message || {}
  if (content.ephemeralMessage?.message) return content.ephemeralMessage.message
  if (content.viewOnceMessage?.message) return content.viewOnceMessage.message
  if (content.viewOnceMessageV2?.message) return content.viewOnceMessageV2.message
  if (content.documentWithCaptionMessage?.message) return content.documentWithCaptionMessage.message
  if (content.templateMessage?.hydratedTemplate) return content.templateMessage.hydratedTemplate
  if (content.buttonsMessage) return content.buttonsMessage
  if (content.listMessage) return content.listMessage
  return content
}

function getContextInfo(messageContent) {
  if (!messageContent || typeof messageContent !== 'object') return {}
  for (const value of Object.values(messageContent)) {
    if (value && typeof value === 'object' && value.contextInfo) {
      return value.contextInfo
    }
  }
  return {}
}

/** `download(msg, sock)` resolves to the file's bytes. `home` holds the media folders. */
export function createInbox({ allowed, sessionDir, home, download, log = () => {} }) {
  const dirs = {
    image: path.join(home, 'image_cache'),
    document: path.join(home, 'document_cache'),
    audio: path.join(home, 'audio_cache')
  }
  const queue = []
  const push = (entry) => {
    queue.push(entry)
    if (queue.length > MAX_QUEUE_SIZE) queue.shift()
  }

  /** Someone who is not a member, in a chosen group: who, and never what. */
  const unknown = (chatId, senderId, senderName) => {
    if (queue.some((entry) => entry.unknown && entry.chatId === chatId && entry.senderId === senderId)) return
    push({ unknown: true, chatId, senderId, senderName, ids: expandFullIds([senderId], sessionDir) })
  }

  const read = async (sock, botIds, msg) => {
    // The number is the bot's own, so whatever it sent is an echo.
    if (!msg.message || msg.key.fromMe) return
    const chatId = msg.key.remoteJid
    const senderId = msg.key.participant || chatId
    const isGroup = chatId.endsWith('@g.us')
    const senderNumber = senderId.replace(/@.*/, '')
    // Being a member of one group says nothing about another, and nobody writes to the bot directly.
    const senders = allowed().get(chatId)
    if (!senders) return
    if (!matchesAllowedUser(senderId, senders, sessionDir)) return unknown(chatId, senderId, msg.pushName || '')

    const messageContent = getMessageContent(msg)
    const contextInfo = getContextInfo(messageContent)
    const mentionedIds = Array.from(new Set((contextInfo?.mentionedJid || []).map(normalizeWhatsAppId).filter(Boolean)))
    const quotedMessageId = contextInfo?.stanzaId || null
    const quotedParticipant = normalizeWhatsAppId(contextInfo?.participant || '') || null
    const quotedRemoteJid = normalizeWhatsAppId(contextInfo?.remoteJid || '') || null
    const hasQuotedMessage = !!contextInfo?.quotedMessage

    // Extract message body
    let body = ''
    let hasMedia = false
    let mediaType = ''
    const mediaUrls = []

    if (messageContent.conversation) {
      body = messageContent.conversation
    } else if (messageContent.extendedTextMessage?.text) {
      body = messageContent.extendedTextMessage.text
    } else if (messageContent.imageMessage) {
      body = messageContent.imageMessage.caption || ''
      hasMedia = true
      mediaType = 'image'
      try {
        const buf = await download(msg, sock)
        const mime = messageContent.imageMessage.mimetype || 'image/jpeg'
        const extMap = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif' }
        const ext = extMap[mime] || '.jpg'
        mkdirSync(dirs.image, { recursive: true })
        const filePath = path.join(dirs.image, `img_${randomBytes(6).toString('hex')}${ext}`)
        writeFileSync(filePath, buf)
        mediaUrls.push(filePath)
      } catch (err) {
        log(`could not download media: image: ${err.name}`)
      }
    } else if (messageContent.videoMessage) {
      body = messageContent.videoMessage.caption || ''
      hasMedia = true
      mediaType = 'video'
      try {
        const buf = await download(msg, sock)
        const mime = messageContent.videoMessage.mimetype || 'video/mp4'
        const ext = mime.includes('mp4') ? '.mp4' : '.mkv'
        mkdirSync(dirs.document, { recursive: true })
        const filePath = path.join(dirs.document, `vid_${randomBytes(6).toString('hex')}${ext}`)
        writeFileSync(filePath, buf)
        mediaUrls.push(filePath)
      } catch (err) {
        log(`could not download media: video: ${err.name}`)
      }
    } else if (messageContent.audioMessage || messageContent.pttMessage) {
      hasMedia = true
      mediaType = messageContent.pttMessage ? 'ptt' : 'audio'
      try {
        const audioMsg = messageContent.pttMessage || messageContent.audioMessage
        const buf = await download(msg, sock)
        const mime = audioMsg.mimetype || 'audio/ogg'
        const ext = mime.includes('ogg') ? '.ogg' : mime.includes('mp4') ? '.m4a' : '.ogg'
        mkdirSync(dirs.audio, { recursive: true })
        const filePath = path.join(dirs.audio, `aud_${randomBytes(6).toString('hex')}${ext}`)
        writeFileSync(filePath, buf)
        mediaUrls.push(filePath)
      } catch (err) {
        log(`could not download media: audio: ${err.name}`)
      }
    } else if (messageContent.documentMessage) {
      body = messageContent.documentMessage.caption || ''
      hasMedia = true
      mediaType = 'document'
      const fileName = messageContent.documentMessage.fileName || 'document'
      try {
        const buf = await download(msg, sock)
        mkdirSync(dirs.document, { recursive: true })
        const safeFileName = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, '_')
        const filePath = path.join(dirs.document, `doc_${randomBytes(6).toString('hex')}_${safeFileName}`)
        writeFileSync(filePath, buf)
        mediaUrls.push(filePath)
      } catch (err) {
        log(`could not download media: document: ${err.name}`)
      }
    }

    // For media without caption, use a placeholder so the API message is never empty
    if (hasMedia && !body) {
      body = `[${mediaType} received]`
    }

    // Skip empty messages
    if (!body && !hasMedia) return

    const event = {
      messageId: msg.key.id,
      chatId,
      senderId,
      senderName: msg.pushName || senderNumber,
      chatName: isGroup ? chatId.split('@')[0] : msg.pushName || senderNumber,
      isGroup,
      body,
      hasMedia,
      mediaType,
      mediaUrls,
      mentionedIds,
      quotedMessageId,
      quotedParticipant,
      quotedRemoteJid,
      hasQuotedMessage,
      botIds,
      timestamp: msg.messageTimestamp
    }

    push(event)
  }

  return {
    async receive(sock, { messages, type }) {
      if (type !== 'notify' && type !== 'append') return
      const botIds = Array.from(
        new Set([normalizeWhatsAppId(sock.user?.id), normalizeWhatsAppId(sock.user?.lid)].filter(Boolean))
      )
      for (const msg of messages) await read(sock, botIds, msg)
    },
    drain: () => queue.splice(0, queue.length),
    size: () => queue.length
  }
}
