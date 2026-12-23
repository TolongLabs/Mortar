import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'

// What must outlive the process. All of it is in the session folder, beside Baileys' own files.

const STATES = new Set(['not_linked', 'disconnected', 'refused', 'stopped'])

function sync(path) {
  const fd = openSync(path, 'r')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

export function createStore(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const stopFile = join(dir, 'link-stop.json')
  const attemptsFile = join(dir, 'link-attempts.json')

  /** Atomic, and on the disk when it returns: the old file or the new one, also after a power cut. */
  const write = (file, value) => {
    const next = `${file}.next`
    const fd = openSync(next, 'w', 0o600)
    try {
      writeFileSync(fd, JSON.stringify(value))
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(next, file)
    sync(dir)
  }

  return {
    /** Null only when nothing was ever written. Whatever cannot be read is a stop. */
    readStop(now) {
      const unreadable = { state: 'stopped', reason: 'stop_file_unreadable', since: now }
      // A leftover is a stop that was being written when the process died.
      if (existsSync(`${stopFile}.next`)) return unreadable
      try {
        const stop = JSON.parse(readFileSync(stopFile, 'utf8'))
        const whole = STATES.has(stop.state) && typeof stop.reason === 'string' && typeof stop.since === 'string'
        return whole ? stop : unreadable
      } catch (error) {
        return error.code === 'ENOENT' ? null : unreadable
      }
    },
    writeStop: (stop) => write(stopFile, stop),
    clearStop() {
      rmSync(`${stopFile}.next`, { force: true })
      rmSync(stopFile, { force: true })
      sync(dir)
    },
    /** Connection attempts since a connection last held. An unreadable count is a spent one. */
    readAttempts() {
      try {
        const { attempts } = JSON.parse(readFileSync(attemptsFile, 'utf8'))
        return Number.isInteger(attempts) && attempts >= 0 ? attempts : Infinity
      } catch (error) {
        return error.code === 'ENOENT' ? 0 : Infinity
      }
    },
    writeAttempts: (attempts) => write(attemptsFile, { attempts }),
    /** Baileys names the account once it is linked. */
    hasSession() {
      try {
        return Boolean(JSON.parse(readFileSync(join(dir, 'creds.json'), 'utf8')).me?.id)
      } catch {
        return false
      }
    },
    /** Moves a dead session out of the way. The name comes from its stop, so a move cut short ends in the same folder. */
    setAside(since) {
      const aside = join(dir, `set-aside-${since.replace(/\D/g, '')}`)
      mkdirSync(aside, { recursive: true, mode: 0o700 })
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isFile() && !entry.name.startsWith('link-'))
          renameSync(join(dir, entry.name), join(aside, entry.name))
      }
      sync(aside)
      sync(dir)
    }
  }
}
