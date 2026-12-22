import { createHash } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { createServer } from 'node:net'
import { basename, dirname, join } from 'node:path'
import { clearChild } from './clients.js'
import type { GroupGatewayConfig } from './config.js'
import type { GroupState } from './state.js'

/**
 * Lets one process use the state file. A running gateway holds the token maps in memory and would write the old ones
 * back over a reset. The lock is a Linux abstract socket, which goes away with its process, so a crash leaves none.
 */
export async function lockState(stateFile: string): Promise<() => Promise<void>> {
  // One file has one lock, whichever link names it.
  const file = existsSync(stateFile)
    ? realpathSync(stateFile)
    : join(realpathSync(dirname(stateFile)), basename(stateFile))
  const server = createServer((socket) => socket.destroy())
  await new Promise<void>((resolve, reject) => {
    server.once('error', (error: NodeJS.ErrnoException) => {
      reject(error.code === 'EADDRINUSE' ? new Error('the gateway or a reset is running: stop it first') : error)
    })
    server.listen(`\0mortar-agent-${createHash('sha256').update(file).digest('hex')}`, resolve)
  })
  return () => new Promise((resolve) => server.close(() => resolve()))
}

/** Clears every child's memory, then its group's token map. Returns the chats whose memory could not be cleared. */
export async function resetGroups(config: GroupGatewayConfig, state: GroupState): Promise<string[]> {
  const failed: string[] = []
  for (const group of config.groups) {
    try {
      // The child goes first: while it remembers a token, the map must keep that token's meaning.
      await clearChild(group.child)
      state.clearTokens(group.id)
    } catch {
      failed.push(group.chat)
    }
  }
  return failed
}
