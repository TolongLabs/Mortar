import { StrictMode } from 'react'
import { renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useLandingMotion } from '../useLandingMotion'

const { load, start, dispose } = vi.hoisted(() => {
  const dispose = vi.fn()
  const start = vi.fn(() => dispose)
  return { load: vi.fn(() => ({ startLandingMotion: start })), start, dispose }
})
vi.mock('../landingMotion', load)

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('skips loading under reduce, then starts once and disposes in StrictMode', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('requestIdleCallback', undefined)
  const ref = { current: document.createElement('main') }
  const mount = () => renderHook(() => useLandingMotion(ref), { wrapper: StrictMode })
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const reduced = mount()
  await vi.advanceTimersByTimeAsync(300)
  expect(load).not.toHaveBeenCalled()
  reduced.unmount()
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const allowed = mount()
  await vi.advanceTimersByTimeAsync(300)
  await vi.dynamicImportSettled()
  expect(load).toHaveBeenCalledTimes(1)
  expect(start).toHaveBeenCalledExactlyOnceWith(ref.current)
  allowed.unmount()
  expect(dispose).toHaveBeenCalledTimes(1)
})

it('starts nothing when the page unmounts while the motion module is still loading', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('requestIdleCallback', undefined)
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  start.mockClear()
  const ref = { current: document.createElement('main') }
  const view = renderHook(() => useLandingMotion(ref))
  vi.advanceTimersByTime(300)
  view.unmount()
  await vi.dynamicImportSettled()
  expect(start).not.toHaveBeenCalled()
})
