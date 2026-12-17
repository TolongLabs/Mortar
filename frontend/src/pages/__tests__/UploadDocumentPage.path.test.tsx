/**
 * #640: What Mortar Reads is a numbered path of five steps ("Moves the case to ..."), in the order a case moves,
 * with the two steps that wait for a person's check marked. Contract: one ordered list (`ol`) of five list items
 * after the "What Mortar Reads" heading; each item says `Moves the case to <step>`, names its papers, and the
 * loan approval and signed SPA items also say `Waits for your check` (no other item does).
 */
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonaProvider } from '@/lib/persona'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))
for (const observer of ['ResizeObserver', 'IntersectionObserver'] as const) {
  vi.stubGlobal(
    observer,
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
}
Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

import { UploadDocumentPage } from '../UploadDocumentPage'

const api = vi.hoisted(() => ({
  uploadDocument: vi.fn(),
  undoDocument: vi.fn(),
  reviewEvent: vi.fn(),
  linkDocument: vi.fn(),
  dismissDocument: vi.fn()
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
const snapshot = buildSnapshot()
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot, loading: false, error: null, refresh: async () => {}, ensure: () => {} }),
  useCases: () => []
}))

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/documents/upload']}>
      <PersonaProvider>
        <UploadDocumentPage />
      </PersonaProvider>
    </MemoryRouter>
  )

beforeEach(() => {
  vi.clearAllMocks()
})

const STEPS = [
  {
    step: 'Documents Received',
    papers: [/Payslip/, /EPF Statement/, /Employment Letter/, /Bank Statement/, /IC Copy/, /Tax Form/],
    check: false
  },
  { step: 'Loan Approved', papers: [/Bank Approval Letter/, /Letter Of Offer/], check: true },
  { step: 'SPA Appointment Set', papers: [/SPA Appointment Letter/], check: false },
  { step: 'SPA Signed', papers: [/Signed SPA/], check: true },
  { step: 'Loan Agreement Signed', papers: [/Signed Loan Agreement/], check: false }
]

function path() {
  const heading = screen.getByRole('heading', { name: 'What Mortar Reads' })
  const lists = screen
    .getAllByRole('list')
    .filter((l) => within(l).queryAllByRole('listitem').length === 5 && /Moves the case to/.test(l.textContent ?? ''))
  expect(lists).toHaveLength(1)
  const list = lists[0]
  expect(list.tagName).toBe('OL')
  expect(heading.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  return within(list).getAllByRole('listitem')
}

describe('What Mortar Reads as a numbered path', () => {
  it('shows the five steps in order, each with Moves the case to its step', () => {
    renderPage()
    const items = path()
    STEPS.forEach((s, i) => {
      expect(items[i].textContent).toMatch(new RegExp(`Moves the case to\\s*${s.step}`))
    })
  })

  it('names the papers on each step', () => {
    renderPage()
    const items = path()
    STEPS.forEach((s, i) => {
      for (const paper of s.papers) expect(items[i].textContent).toMatch(paper)
    })
  })

  it('marks exactly the loan approval and the signed SPA as waiting for your check', () => {
    renderPage()
    const items = path()
    STEPS.forEach((s, i) => {
      expect(/Waits for your check/i.test(items[i].textContent ?? '')).toBe(s.check)
    })
    expect(screen.getAllByText(/Waits for your check/i)).toHaveLength(2)
  })

  it('numbers the steps 1 to 5', () => {
    renderPage()
    const items = path()
    items.forEach((item, i) => expect(item.textContent).toContain(String(i + 1)))
  })

  it('keeps the closing line about checks', () => {
    renderPage()
    expect(
      screen.getByText(
        'Clear matches update the booking. Loan approvals, signed SPAs and unclear papers wait for your check.'
      )
    ).toBeTruthy()
  })

  it('keeps the same actions: one choose-files button, no second primary button in the path', () => {
    renderPage()
    expect(screen.getAllByRole('button', { name: /Choose Files/i })).toHaveLength(1)
    const items = path()
    for (const item of items) expect(within(item).queryAllByRole('button')).toHaveLength(0)
  })
})
