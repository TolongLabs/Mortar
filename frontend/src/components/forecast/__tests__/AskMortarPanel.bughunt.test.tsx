/** Bug hunt (#655): claims 7 (duplicate keys) and 16 (live region) of the Gemini review. Made-up data only. */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AskMortarPanel, type AskState } from '@/components/forecast/AskMortarPanel'

const answer = (over: Partial<NonNullable<AskState['answer']>> = {}): NonNullable<AskState['answer']> => ({
  takeaway: 'Sample takeaway.',
  table: {
    columns: ['Project', 'Unit type', 'Sold', 'Total'],
    rows: [
      ['Aster Heights', 'Studio', 4, 10],
      ['Aster Heights', '2 Bedroom', 7, 12],
      ['Bukit Sample', 'Studio', 2, 8]
    ]
  },
  chart: [
    { label: 'Aster Heights', value: 4 },
    { label: 'Aster Heights', value: 7 },
    { label: 'Bukit Sample', value: 2 }
  ],
  dataUsed: 'count_sales by project and unit type',
  sample: true,
  source: 'ai',
  ...over
})

const props = (state: AskState | null) => ({ state, ask: async () => {} })

describe('claim 7: rows and chart bars that repeat a name', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('shows every row and bar and gives React no duplicate-key warning', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(<AskMortarPanel {...props({ asked: 'Q', answer: answer(), busy: false, error: null })} />)
    expect(screen.getAllByRole('row')).toHaveLength(4)
    expect(screen.getByRole('list', { name: 'Chart' }).children).toHaveLength(3)
    const warned = errors.mock.calls.some((call) => String(call[0]).includes('same key'))
    expect(warned).toBe(false)
  })
})

describe('claim 16: the answer is announced', () => {
  afterEach(cleanup)

  it('keeps a polite live region mounted before any question is asked', () => {
    render(<AskMortarPanel {...props(null)} />)
    expect(document.querySelector('[aria-live="polite"]')).not.toBeNull()
  })

  it('puts the answer inside that same live region once it arrives', () => {
    const { rerender } = render(<AskMortarPanel {...props(null)} />)
    const region = document.querySelector('[aria-live="polite"]')
    rerender(<AskMortarPanel {...props({ asked: 'Q', answer: answer(), busy: false, error: null })} />)
    expect(document.querySelector('[aria-live="polite"]')).toBe(region)
    expect(region?.textContent).toContain('Sample takeaway.')
  })
})
