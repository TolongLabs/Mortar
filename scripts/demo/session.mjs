/** API client for a named profile in the synthetic demo. */
export async function openDemoSession(web, { profileId = 'manager', fetchImpl = fetch } = {}) {
  const response = await fetchImpl(`${web}/api/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ profileId })
  })
  if (!response.ok) throw new Error(`demo session unavailable: HTTP ${response.status}`)
  const cookie = response.headers.get('set-cookie')?.split(';')[0]
  if (!cookie) throw new Error('demo session did not return a cookie')
  const sessionFetch = (url, init = {}) => {
    if (new URL(url).origin !== new URL(web).origin) throw new Error('demo session cannot leave its origin')
    const headers = new Headers(init.headers)
    headers.set('Cookie', cookie)
    headers.set('X-Mortar-Profile', profileId)
    return fetchImpl(url, { ...init, headers })
  }
  // The smoke browser needs the same signed session. Keep it out of object enumeration.
  return Object.defineProperty(sessionFetch, 'cookie', { value: cookie })
}
