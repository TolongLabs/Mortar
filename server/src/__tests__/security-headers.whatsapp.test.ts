import { expect, test } from 'bun:test'
import { withSecurityHeaders } from '../app'

test('a referrer-policy the route set survives the security headers', () => {
  const res = new Response(null, { status: 302, headers: { 'referrer-policy': 'no-referrer' } })
  expect(withSecurityHeaders(res).headers.get('referrer-policy')).toBe('no-referrer')
})

test('a response with no referrer-policy still gets the default', () => {
  expect(withSecurityHeaders(new Response(null)).headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
})

test('keeping the route referrer-policy does not skip the other headers', () => {
  const res = withSecurityHeaders(new Response(null, { headers: { 'referrer-policy': 'no-referrer' } }))
  expect(res.headers.get('strict-transport-security')).toBe('max-age=31536000')
  expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  expect(res.headers.get('content-security-policy')).toBe("frame-ancestors 'none'")
})

test('the route cache-control stays alongside the kept referrer-policy', () => {
  const res = new Response(null, {
    headers: { 'referrer-policy': 'no-referrer', 'cache-control': 'private, no-store' }
  })
  const out = withSecurityHeaders(res)
  expect(out.headers.get('cache-control')).toBe('private, no-store')
  expect(out.headers.get('referrer-policy')).toBe('no-referrer')
})
