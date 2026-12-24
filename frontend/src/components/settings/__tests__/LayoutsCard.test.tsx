// @vitest-environment jsdom
/** Unit ranges (#853): each row keeps its own identity, so removing one never disturbs what is typed in another. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const saveLayoutRules = vi.hoisted(() => vi.fn(async () => undefined))
const rules = [
  { block: 'A', from: '01', to: '04', layout: 'A' },
  { block: 'B', from: '05', to: '08', layout: 'B' }
]
vi.mock('@/lib/persona', () => ({ usePersona: () => ({ profile: { persona: 'manager' } }) }))
vi.mock('@/lib/api', () => ({
  fetchLayouts: async () => ({ plans: [], rules, siteUnits: 0 }),
  saveLayoutRules,
  uploadLayoutPlan: vi.fn(),
  uploadSitePlan: vi.fn()
}))
import { LayoutsCard } from '../LayoutsCard'

afterEach(cleanup)

it('removes one range, keeps the other row and its focus, and saves only the range fields', async () => {
  render(<LayoutsCard />)
  const second = await screen.findByLabelText('Block, range 2')
  second.focus()
  fireEvent.click(screen.getByRole('button', { name: 'Remove Range 1' }))
  await waitFor(() => expect(screen.getAllByLabelText(/^Block, range/)).toHaveLength(1))
  expect(screen.getByLabelText('Block, range 1')).toBe(second)
  expect(document.activeElement).toBe(second)
  fireEvent.click(screen.getByRole('button', { name: 'Save Ranges' }))
  await waitFor(() => expect(saveLayoutRules).toHaveBeenCalledWith([rules[1]]))
})
