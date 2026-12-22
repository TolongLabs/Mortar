// Runs the bridge and stops it for good when WhatsApp refuses it. The bridge itself reconnects every 3 seconds after
// any refusal but a logout, and that must not happen on a restricted number.
//   node bridge-once.mjs <bridge.js> [bridge arguments]
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

/** Connection lost, connection closed, service unavailable, and the restart WhatsApp asks for after pairing. */
const HARMLESS = new Set(['408', '428', '503', '515'])
const MAX_DROPS = 5
let drops = 0
const child = spawn(process.execPath, process.argv.slice(2), { stdio: ['ignore', 'pipe', 'inherit'] })
const stop = (why) => {
  console.log(`[bridge-once] stopped: ${why}`)
  child.kill('SIGKILL')
}
createInterface({ input: child.stdout }).on('line', (line) => {
  console.log(line)
  if (line.includes('WhatsApp connected')) drops = 0
  if (line.includes('Scan this QR code')) stop('the session is not paired')
  const reason = /Connection closed \(reason: (\w+)\)/.exec(line)?.[1]
  if (reason && !HARMLESS.has(reason)) stop(`WhatsApp refused the connection (${reason})`)
  else if (reason && ++drops >= MAX_DROPS) stop(`${MAX_DROPS} drops in a row`)
})
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
child.on('close', (code) => process.exit(code ?? 1))
