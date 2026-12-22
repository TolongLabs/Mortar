// Pairs the spare number with an 8-character code instead of a QR code, so the phone can be anywhere.
//   node scripts/pair.mjs --bridge <whatsapp-bridge folder> --session <session folder>
// It uses the bridge's own Baileys. The number is typed at a hidden prompt: it is never an argument, printed or logged.
import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const { values } = parseArgs({ options: { bridge: { type: 'string' }, session: { type: 'string' } } })
if (!values.bridge || !values.session) fail('Usage: node scripts/pair.mjs --bridge <folder> --session <folder>')
if (!process.stdin.isTTY) fail('Run this in a terminal: it asks for the phone number.')
const baileysFile = join(resolve(values.bridge), 'node_modules/@whiskeysockets/baileys/lib/index.js')
if (!existsSync(baileysFile)) fail('Baileys is not installed there. Run npm ci in the bridge folder first.')
const session = resolve(values.session)

const { makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = await import(
  pathToFileURL(baileysFile).href
)

function fail(message) {
  console.error(message)
  process.exit(1)
}

async function askNumber() {
  process.stdout.write('Phone number of the spare phone, with country code (hidden): ')
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() })
  const prompt = createInterface({ input: process.stdin, output: silent, terminal: true })
  const digits = (await prompt.question('')).replace(/\D/g, '')
  prompt.close()
  console.log()
  if (!/^[1-9]\d{7,14}$/.test(digits)) fail('That is not a full number. Start with the country code, without 0 or +.')
  return digits
}

mkdirSync(session, { recursive: true, mode: 0o700 })
const { state, saveCreds } = await useMultiFileAuthState(session)
if (state.creds.registered) fail('This session is already paired. To pair again, use an empty session folder.')
const number = await askNumber()
const { version } = await fetchLatestBaileysVersion()

// Baileys logs ids, so its logger is silent.
const quiet = { level: 'silent', child: () => quiet }
for (const level of ['trace', 'debug', 'info', 'warn', 'error', 'fatal']) quiet[level] = () => {}

let asked = false
let opened = false
function connect() {
  const sock = makeWASocket({
    version,
    auth: state,
    logger: quiet,
    browser: ['Ubuntu', 'Chrome', '22.04.4'],
    syncFullHistory: false,
    markOnlineOnConnect: false
  })
  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    // A QR offer means WhatsApp is ready to pair. One code is asked for, not one per QR refresh.
    if (qr && !asked) {
      asked = true
      try {
        const code = await sock.requestPairingCode(number)
        console.log(`\nCode: ${code.slice(0, 4)}-${code.slice(4)}\n`)
        console.log('On the phone: WhatsApp, Linked Devices, Link A Device, Link With Phone Number Instead.')
      } catch {
        fail('WhatsApp gave no code. Wait a few minutes and run this again.')
      }
    }
    if (connection === 'open' && !opened) {
      opened = true
      console.log('Accepted. Keep the phone online: this stays connected for one minute to check that it holds.')
      setTimeout(async () => {
        await saveCreds()
        console.log('Paired. The session is saved.')
        process.exit(0)
      }, 60_000)
    }
    if (connection === 'close') {
      const reason = lastDisconnect?.error?.output?.statusCode
      // WhatsApp asks for one restart right after the code is accepted.
      // A lost connection is tried again. A refusal never is: trying again can get the number banned.
      const dropped = opened && [DisconnectReason.connectionLost, DisconnectReason.connectionClosed].includes(reason)
      if (reason === DisconnectReason.restartRequired || dropped) setTimeout(connect, 1_000)
      else fail(`WhatsApp closed the connection (${reason ?? 'unknown'}). Empty the session folder and run this again.`)
    }
  })
}
connect()
