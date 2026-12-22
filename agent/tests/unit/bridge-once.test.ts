import { spawn } from 'node:child_process'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { tmpDir } from '../support/tmp.js'

/** Runs the wrapper on a bridge that prints `lines`, then stays up and writes `alive` after 300 ms. */
async function run(lines: string[]) {
  const dir = tmpDir()
  const bridge = join(dir, 'bridge.mjs')
  const alive = join(dir, 'alive')
  writeFileSync(
    bridge,
    `import { writeFileSync } from 'node:fs'
for (const line of ${JSON.stringify(lines)}) console.log(line)
setTimeout(() => { writeFileSync(${JSON.stringify(alive)}, ''); process.exit(0) }, 300)`
  )
  const child = spawn(process.execPath, ['scripts/bridge-once.mjs', bridge])
  let out = ''
  child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()))
  await new Promise((resolve) => child.on('close', resolve))
  return { out, survived: existsSync(alive) }
}
const closed = (reason: number) => `Connection closed (reason: ${reason}). Reconnecting in 3s...`

describe('the bridge wrapper', () => {
  it.each([401, 403, 440, 500])('stops the bridge for good on a refusal (%i)', async (reason) => {
    const { out, survived } = await run([closed(reason)])
    expect(out).toContain(`[bridge-once] stopped: WhatsApp refused the connection (${reason})`)
    expect(survived).toBe(false)
  })

  it('lets the bridge reconnect after a lost connection, and stops after 5 in a row', async () => {
    expect((await run([closed(408), closed(428), closed(503), closed(515)])).survived).toBe(true)
    expect((await run(Array<string>(5).fill(closed(408)))).survived).toBe(false)
    const four = Array<string>(4).fill(closed(408))
    expect((await run([...four, 'WhatsApp connected', ...four])).survived).toBe(true)
  })

  it('stops a bridge that asks for a QR scan, because the session is not paired', async () => {
    const { out, survived } = await run(['Scan this QR code with WhatsApp on your phone:'])
    expect(out).toContain('[bridge-once] stopped: the session is not paired')
    expect(survived).toBe(false)
  })
})
