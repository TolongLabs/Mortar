import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '@mortar/core'
import { PersonaProvider } from '@/lib/persona'
import { formatDate } from '@/components/case/format'
import { snapshot } from '@/pages/__tests__/mockSnapshot'
import { DemoDataCard } from '../DemoDataCard'

vi.mock('@/lib/api', () => ({ addDemoData: vi.fn(), deleteDemoData: vi.fn() }))
vi.mock('@/components/ui/toastConfig', () => ({ notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

afterEach(() => window.localStorage.clear())

function card(meta: Record<string, unknown>) {
  window.localStorage.setItem('mortar.profile', 'manager')
  const snap = snapshot()
  snap.meta = { ...snap.meta, ...meta } as Snapshot['meta']
  return render(
    <PersonaProvider>
      <DemoDataCard
        snapshot={snap}
        referenceDate={formatDate('2026-12-15')}
        jevAnswers={null}
        onChange={async () => {}}
      />
    </PersonaProvider>
  )
}

describe('DemoDataCard: the day the demo data is dated to', () => {
  it('shows "Demo Data Dated To" with the seed day, apart from today', () => {
    card({ seed: 20260918, referenceDate: '2026-12-15', demoDatedTo: '2026-12-10' })
    const label = screen.getByText('Demo Data Dated To')
    const value = label.closest('div')!.querySelector('dd')!.textContent
    expect([formatDate('2026-12-10'), '2026-12-10']).toContain(value)
    // Today is still shown separately, under its own label.
    expect(screen.getByText('Reference Date').closest('div')!.querySelector('dd')!.textContent).toBe(
      formatDate('2026-12-15')
    )
  })

  it('shows nothing for it when the demo data is deleted (no demoDatedTo)', () => {
    card({ seed: 0, referenceDate: '2026-12-15', demoDatedTo: undefined })
    expect(screen.queryByText('Demo Data Dated To')).toBeNull()
    expect(screen.queryByText(/Dated To/)).toBeNull()
  })
})
