import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchConnections } from './api'

export {
  createMcpKey,
  fetchConnections,
  saveChannel,
  saveSlack,
  linkSlack,
  testChannel,
  testMcp,
  testSlack,
  turnOffChannel,
  turnOffMcp,
  turnOffSlack
} from './api'

export interface ChannelState {
  status: 'off' | 'on' | 'needs_attention'
  source: 'env' | 'settings' | null
  hint: string | null
  updatedAt: string | null
  lastTest: { ok: boolean; at: string } | null
}

export interface McpState {
  signIn: { status: 'on' | 'off'; available: boolean; url: string | null }
  status: 'off' | 'on'
  source: 'env' | 'settings' | null
  profileId: string | null
  keyHint: string | null
  updatedAt: string | null
}

export interface SlackState {
  status: 'off' | 'on'
  source: 'env' | 'settings' | null
  profileId: string | null
  tokenHint: string | null
  updatedAt: string | null
  requestUrl: string
}

export interface Connections {
  links?: Record<string, string>
  channel: ChannelState
  mcp: McpState
  slack: SlackState
}

export function useConnections() {
  const [state, setState] = useState<{ data: Connections | null; loading: boolean; error: string | null }>({
    data: null,
    loading: true,
    error: null
  })
  const requests = useRef({ version: 0 })

  const refresh = useCallback(async () => {
    const tracker = requests.current
    const version = ++tracker.version
    setState((current) => ({ ...current, loading: true, error: null }))
    try {
      const fetched = await fetchConnections()
      const data: Connections = {
        ...fetched,
        slack: fetched.slack ?? {
          status: 'off',
          source: null,
          profileId: null,
          tokenHint: null,
          updatedAt: null,
          requestUrl: `${window.location.origin}/api/slack/events`
        }
      }
      if (version === tracker.version) setState({ data, loading: false, error: null })
    } catch (error) {
      if (version === tracker.version) {
        const message = error instanceof Error ? error.message : 'Could not load connections. Try again.'
        setState((current) => ({ ...current, loading: false, error: message }))
      }
    }
  }, [])

  const set = useCallback((data: Connections) => {
    requests.current.version++
    setState({ data, loading: false, error: null })
  }, [])

  useEffect(() => {
    const tracker = requests.current
    const version = tracker.version
    // Wait for Strict Mode's effect replay before starting the mount request.
    queueMicrotask(() => {
      if (version === tracker.version) void refresh()
    })
    return () => {
      tracker.version++
    }
  }, [refresh])

  return { ...state, refresh, set }
}
