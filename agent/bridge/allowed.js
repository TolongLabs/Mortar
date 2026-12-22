import { readFileSync, statSync } from 'node:fs'
import { parseAllowedUsers } from './allowlist.js'

// Who may write, from the file the gateway keeps (--allowed). Missing or unreadable means nobody.

export function createAllowed(file) {
  const nobody = { senders: new Set(), groups: new Set() }
  let read = { stamp: '', value: nobody }
  return () => {
    try {
      const { mtimeMs, size, ino } = statSync(file)
      const stamp = `${mtimeMs} ${size} ${ino}`
      if (stamp !== read.stamp) {
        const { senders, groups } = JSON.parse(readFileSync(file, 'utf8'))
        const own = parseAllowedUsers(senders.join(','))
        // The original reads an asterisk as everyone. A member list never means that.
        own.delete('*')
        read = { stamp, value: { senders: own, groups: new Set(groups) } }
      }
      return read.value
    } catch {
      read = { stamp: '', value: nobody }
      return nobody
    }
  }
}
