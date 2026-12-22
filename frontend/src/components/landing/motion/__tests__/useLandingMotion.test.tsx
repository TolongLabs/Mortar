import { StrictMode } from 'react'
import { renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useLandingMotion } from '../useLandingMotion'

const { load, start, dispose, rest } = vi.hoisted(() => {
  const dispose = vi.fn()
  const rest = vi.fn()
  const start = vi.fn(() => dispose)
  return { load: vi.fn(() => ({ startLandingMotion: start, restLandingMotion: rest })), start, dispose, rest }
})
vi.mock('../landingMotion', load)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('skips loading under reduce, then starts once and disposes in StrictMode', async () => {
  const ref = { current: document.createElement('main') }
  const mount = () => renderHook(() => useLandingMotion(ref), { wrapper: StrictMode })
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const reduced = mount()
  await vi.dynamicImportSettled()
  expect(load).not.toHaveBeenCalled()
  reduced.unmount()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const allowed = mount()
  await vi.waitFor(() => expect(start).toHaveBeenCalled())
  expect(load).toHaveBeenCalledTimes(1)
  expect(start).toHaveBeenCalledExactlyOnceWith(ref.current)
  allowed.unmount()
  expect(dispose).toHaveBeenCalledTimes(1)
})

it('starts nothing when the page unmounts while the motion module is still loading', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  start.mockClear()
  const ref = { current: document.createElement('main') }
  const view = renderHook(() => useLandingMotion(ref))
  await Promise.resolve()
  view.unmount()
  await vi.dynamicImportSettled()
  expect(start).not.toHaveBeenCalled()
  // Loading the chunk has started ScrollTrigger by itself.
  expect(rest).toHaveBeenCalledTimes(1)
})

it('shows the hero finished when the motion module is too slow to open it', () => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const ref = { current: document.createElement('main') }
  const view = renderHook(() => useLandingMotion(ref))
  expect('opening' in ref.current.dataset).toBe(true)
  vi.advanceTimersByTime(2500)
  expect('opening' in ref.current.dataset).toBe(false)
  expect(ref.current.dataset.motion).toBe('on')
  view.unmount()
})

it('leaves the page finished when the motion module fails', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  start.mockImplementationOnce(() => {
    throw new Error('stale chunk')
  })
  const ref = { current: document.createElement('main') }
  const view = renderHook(() => useLandingMotion(ref))
  await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1))
  expect('motion' in ref.current.dataset).toBe(false)
  expect('opening' in ref.current.dataset).toBe(false)
  view.unmount()
  warn.mockRestore()
})
