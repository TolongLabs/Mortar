import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { PersonaProvider } from '@/lib/persona'
import { activeProfileId } from '@/lib/session'
import { ConnectPage } from '../ConnectPage'
import { safeNext, SignInPage } from '../SignInPage'

vi.mock('@/components/sign-in/tower3d/TowerPane', () => ({ TowerPane: () => null }))
afterEach(() => vi.unstubAllGlobals())

const consent = {
  clientName: 'Demo App',
  redirectHost: 'localhost',
  profile: { id: 'manager', name: 'Robert Khoo', persona: 'manager' },
  expiresAt: '2030-01-01T00:00:00Z'
}
function Path() {
  const { pathname, search } = useLocation()
  return <output>{pathname + search}</output>
}
function open(path = '/connect?request=abc') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <Routes>
          <Route path="/chase" element={<p>Home</p>} />
          <Route path="/connect" element={<ConnectPage />} />
          <Route path="/sign-in" element={<SignInPage />} />
        </Routes>
        <Path />
      </PersonaProvider>
    </MemoryRouter>
  )
}
it.each([
  null,
  'https://example.org',
  '//example.org',
  '///example.org',
  '/\\example.org',
  '/foo\\bar',
  '/\n/example.org',
  '/\tfoo',
  '/foo\u0000',
  '/foo\u007f',
  'relative',
  '/a/..//example.org'
])('rejects next %j', (next) => {
  expect(safeNext(next)).toBeNull()
})
it('rejects an absent request without opening a session', () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  open('/connect')
  expect(screen.getByRole('alert').textContent).toMatch(/missing/)
  expect(fetch).not.toHaveBeenCalled()
})
it.each([
  [404, 'expired'],
  [500, 'Could not complete']
] as const)('handles %i', async (status, message) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({}, { status })))
  open()
  expect(screen.getByText(/Loading request/)).toBeTruthy()
  expect((await screen.findByRole('alert')).textContent).toContain(message)
})
it('waits for an explicit sign-in before returning to consent', async () => {
  const session = Promise.withResolvers<Response>()
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 401 }))
    .mockReturnValueOnce(session.promise)
    .mockResolvedValueOnce(Response.json(consent))
  vi.stubGlobal('fetch', fetch)
  open()
  await screen.findByText('/sign-in?next=%2Fconnect%3Frequest%3Dabc')
  fireEvent.click(screen.getByText(/Continue As/))
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  expect(fetch.mock.calls[1][0]).toBe('/api/session')
  session.resolve(Response.json({}))
  expect(await screen.findByText('Demo App')).toBeTruthy()
  expect(fetch.mock.calls[2][0]).toBe('/api/oauth/requests/abc')
})
it.each(['Allow', 'Deny'])('submits %s and returns to the app', async (label) => {
  const assign = vi.fn()
  const redirectTo = 'http://localhost/complete'
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json(consent))
    .mockResolvedValueOnce(Response.json({ redirectTo }))
  vi.stubGlobal('fetch', fetch)
  open()
  const button = await screen.findByText(label)
  expect(screen.getByText('Robert Khoo (Manager)')).toBeTruthy()
  expect(screen.getByText('localhost')).toBeTruthy()
  expect(screen.getByText(/unverified/)).toBeTruthy()
  expect(screen.getByText(/It cannot change anything/)).toBeTruthy()
  vi.stubGlobal('window', Object.create(window, { location: { value: { assign } } }))
  fireEvent.click(button)
  await waitFor(() => expect(assign).toHaveBeenCalledWith(redirectTo))
  expect(fetch).toHaveBeenLastCalledWith(
    '/api/oauth/requests/abc/decision',
    expect.objectContaining({
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Mortar-Profile': activeProfileId() },
      body: JSON.stringify({ decision: label.toLowerCase() })
    })
  )
})

it('uses the persona home for an unsafe destination', async () => {
  open('/sign-in?next=%2F%2Fexample.org')
  fireEvent.click(screen.getByText(/Continue As/))
  expect(await screen.findByText('/chase')).toBeTruthy()
})
