import { expect, test } from 'bun:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from '../../db'
import { createApp, serveWith, withSecurityHeaders } from '../app'
import { staticHandler } from '../static'

const app = createApp({
  db: { ping: async () => {}, jevAnswerCount: async () => 0 } as Database,
  jev: {} as never
})

function expectSecurityHeaders(res: Response) {
  expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000')
  expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
  expect(res.headers.get('content-security-policy')).toBe("frame-ancestors 'none'")
}

test('an API response carries the security headers', async () => {
  const serve = serveWith(app, async () => new Response(null, { status: 404 }))
  const res = await serve(new Request('http://test/api/health'))

  expect(res.status).toBe(200)
  expectSecurityHeaders(res)
})

test('the static app shell carries the security headers', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mortar-security-headers-'))
  const shell = '<!doctype html><title>Mortar</title>'
  try {
    await Bun.write(join(dir, 'index.html'), shell)
    const serve = serveWith(app, staticHandler(dir))
    const res = await serve(new Request('http://test/'))

    expect(res.status).toBe(200)
    expectSecurityHeaders(res)
    expect(await res.text()).toBe(shell)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('the document sandbox is preserved alongside the framing policy', () => {
  const res = new Response(null, {
    headers: { 'content-security-policy': 'sandbox', 'cache-control': 'private, no-store' }
  })

  expect(withSecurityHeaders(res).headers.get('content-security-policy')).toBe("sandbox; frame-ancestors 'none'")
  expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  expect(res.headers.get('cache-control')).toBe('private, no-store')
})

test('an existing framing policy is preserved', () => {
  const policy = "sandbox; FRAME-ANCESTORS 'none'"
  const res = new Response(null, { headers: { 'content-security-policy': policy } })

  expect(withSecurityHeaders(res).headers.get('content-security-policy')).toBe(policy)
})
