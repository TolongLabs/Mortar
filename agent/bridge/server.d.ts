import type { Server } from 'node:http'
import type { Inbox } from './inbox.js'
import type { Link } from './link.js'

export function createBridgeServer(options: { link: Link; inbox: Inbox; sessionDir?: string }): Server
