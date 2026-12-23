import { readFileSync, statSync } from 'node:fs'
import { parseAllowedUsers } from './allowlist.js'

// Who may write in which group, from the file the gateway keeps (--allowed). Missing or unreadable means nobody.

export function createAllowed(file) {
  const nobody = new Map()
  let read = { stamp: '', value: nobody }
  return () => {
    try {
      const { mtimeMs, size, ino } = statSync(file)
      const stamp = `${mtimeMs} ${size} ${ino}`
      if (stamp !== read.stamp) {
        const { groups } = JSON.parse(readFileSync(file, 'utf8'))
        const members = groups.map(({ id, senders }) => {
          const own = parseAllowedUsers(senders.join(','))
          // The original reads an asterisk as everyone. A member list never means that.
          own.delete('*')
          return [id, own]
        })
        read = { stamp, value: new Map(members) }
      }
      return read.value
    } catch {
      read = { stamp: '', value: nobody }
      return nobody
    }
  }
}
