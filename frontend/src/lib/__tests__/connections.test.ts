import { act, renderHook, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import {
  createMcpKey,
  fetchConnections,
  saveChannel,
  saveSlack,
  testChannel,
  testMcp,
  testSlack,
  turnOffChannel,
  turnOffMcp,
  turnOffSlack,
  useConnections,
  type Connections
} from '@/lib/connections'

vi.mock('@/lib/session', () => ({
  ensureSession: vi.fn().mockResolvedValue(undefined),
  activeProfileId: () => 'manager',
  invalidateSession: vi.fn()
}))

const off: Connections = {
  channel: { status: 'off', source: null, hint: null, updatedAt: null, lastTest: null },
  mcp: { status: 'off', source: null, profileId: null, keyHint: null, updatedAt: null },
  slack: {
    status: 'off',
    source: null,
    profileId: null,
    tokenHint: null,
    updatedAt: null,
    requestUrl: 'https://mortar.example.com/api/slack/events'
  }
}
const time = '2026-12-12T10:00:00.000Z'
const on: Connections = {
  channel: { status: 'on', source: 'settings', hint: '...ab12', updatedAt: time, lastTest: null },
  mcp: { status: 'on', source: 'settings', profileId: 'manager', keyHint: '...wxyz', updatedAt: time },
  slack: {
    status: 'on',
    source: 'settings',
    profileId: 'manager',
    tokenHint: '...ab12',
    updatedAt: time,
    requestUrl: 'https://mortar.example.com/api/slack/events'
  }
}
const url = 'https://example.com/webhook'
const created = { key: `mortar_${'a'.repeat(39)}wxyz`, mcp: on.mcp }
const channelTestFailed = { ok: false, error: 'The channel could not receive the test message.' }
const mcpTestPassed = { ok: true, tools: 5 }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function mockFetch() {
  const fetchMock = vi.fn<typeof fetch>()
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => vi.unstubAllGlobals())

describe('Connections API', () => {
  it.each([
    ['GET', '/api/connections', fetchConnections, undefined, on],
    ['PUT', '/api/connections/channel', () => saveChannel(url), { url }, on.channel],
    ['DELETE', '/api/connections/channel', turnOffChannel, undefined, off.channel],
    ['POST', '/api/connections/channel/test', testChannel, undefined, channelTestFailed],
    ['POST', '/api/connections/mcp', () => createMcpKey('manager'), { profileId: 'manager' }, created],
    ['POST', '/api/connections/mcp', () => createMcpKey(), {}, created],
    ['DELETE', '/api/connections/mcp', turnOffMcp, undefined, off.mcp],
    ['POST', '/api/connections/mcp/test', testMcp, undefined, mcpTestPassed],
    [
      'PUT',
      '/api/connections/slack',
      () => saveSlack({ signingSecret: 'a'.repeat(32), botToken: `xoxb-${'x'.repeat(14)}`, profileId: 'manager' }),
      { signingSecret: 'a'.repeat(32), botToken: `xoxb-${'x'.repeat(14)}`, profileId: 'manager' },
      on.slack
    ],
    ['DELETE', '/api/connections/slack', turnOffSlack, undefined, off.slack],
    ['POST', '/api/connections/slack/test', testSlack, undefined, { ok: true, team: 'Acme', bot: 'Mortar' }]
  ] as const)(
    '%s %s sends the expected request and returns the response',
    async (method, path, call, body, response) => {
      const fetchMock = mockFetch().mockResolvedValueOnce(jsonResponse(response))

      await expect(call()).resolves.toEqual(response)

      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [[input, init]] = fetchMock.mock.calls
      expect(input).toBe(path)
      expect(init?.method ?? 'GET').toBe(method)
      expect(init?.body).toBe(body === undefined ? undefined : JSON.stringify(body))
      const headers = new Headers(init?.headers)
      expect(headers.get('X-Mortar-Profile')).toBe('manager')
      expect(headers.get('content-type')).toBe(body === undefined ? null : 'application/json')
    }
  )

  it.each([
    [403, 'manager profile required', () => saveChannel(url)],
    [409, 'Set by the server', turnOffMcp]
  ] as const)('keeps the plain server message for %s', async (status, message, call) => {
    mockFetch().mockResolvedValueOnce(jsonResponse({ error: message }, status))

    const error = await call().catch((refusal: unknown) => refusal)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status, message })
  })
})

describe('useConnections', () => {
  it('loads once on mount and refreshes on demand', async () => {
    const fetchMock = mockFetch().mockResolvedValueOnce(jsonResponse(off)).mockResolvedValueOnce(jsonResponse(on))
    const { result } = renderHook(useConnections, { wrapper: StrictMode })

    expect(result.current).toMatchObject({ data: null, loading: true, error: null })
    await waitFor(() => expect(result.current).toMatchObject({ data: off, loading: false, error: null }))
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await act(() => result.current.refresh())

    expect(result.current).toMatchObject({ data: on, loading: false, error: null })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('retains the current data when a refresh fails', async () => {
    const message = 'Profile changed. Please try again.'
    mockFetch()
      .mockResolvedValueOnce(jsonResponse(on))
      .mockResolvedValueOnce(jsonResponse({ error: message }, 409))
    const { result } = renderHook(useConnections)
    await waitFor(() => expect(result.current.data).toEqual(on))

    await act(() => result.current.refresh())

    expect(result.current).toMatchObject({ data: on, loading: false, error: message })
  })

  it('keeps an update made with set when an older request finishes', async () => {
    let respond!: (response: Response) => void
    const response = new Promise<Response>((resolve) => {
      respond = resolve
    })
    const fetchMock = mockFetch().mockReturnValueOnce(response)
    const { result } = renderHook(useConnections)
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))

    act(() => result.current.set(on))
    await act(async () => {
      respond(jsonResponse(off))
    })

    expect(result.current).toMatchObject({ data: on, loading: false, error: null })
  })
})
