import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Snapshot } from '@mortar/core'
import { snapshot } from '@/pages/__tests__/mockSnapshot'
import { fetchTellContext } from '@/lib/api'
import { PersonaProvider } from '@/lib/persona'
import { useTell } from '../useTell'

const state = vi.hoisted(() => ({ snapshot: null as Snapshot | null }))
vi.mock('@/lib/data', () => ({ useSnapshot: () => ({ snapshot: state.snapshot }) }))
vi.mock('@/lib/api', () => ({ fetchTellContext: vi.fn() }))

afterEach(cleanup)

const mount = () =>
  renderHook(() => useTell(), {
    wrapper: ({ children }) => <PersonaProvider initialPersona="sales-admin">{children}</PersonaProvider>
  })

it('gives a page that comes back the same facts as the sidebar that stayed, after a later read failed', async () => {
  const facts = { offers: { 'BK-1': [{ bank: 'Apex Bank', acceptBy: '2026-09-20' }] }, bankers: {} }
  vi.mocked(fetchTellContext).mockResolvedValueOnce(facts).mockRejectedValueOnce(new Error('down'))
  state.snapshot = snapshot()
  const sidebar = mount()
  await act(async () => {})
  expect(sidebar.result.current).toEqual({ tell: facts, settled: true })

  state.snapshot = snapshot()
  sidebar.rerender()
  await act(async () => {})
  const page = mount()
  // The read is done, so the page has it on its first draw.
  expect(sidebar.result.current).toEqual({ tell: facts, settled: true })
  expect(page.result.current).toEqual({ tell: facts, settled: true })
  // One read for each snapshot, however many read it.
  expect(fetchTellContext).toHaveBeenCalledTimes(2)
  await act(async () => {})
})
