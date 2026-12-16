import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runWhatWorks, type CaseSummary, type Snapshot, type WhatWorksResult } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { undoWhatWorks } from '@/lib/whatWorks'
import { booking, snapshot, stalledCase } from './mockSnapshot'

const motion = vi.hoisted(() => ({ reduced: false }))
vi.mock('framer-motion', async (original) => ({
  ...(await original<typeof import('framer-motion')>()),
  useReducedMotion: () => motion.reduced
}))

let cases: CaseSummary[] = []
const IDS = [1, 2, 3, 4, 5, 6]
const SNAP: Snapshot = snapshot({
  bookings: IDS.map((n) =>
    booking(`BK-${n}`, { unit: `A-0${n}`, buyer: { ...booking('BK-1').buyer, name: `Buyer ${n}` } })
  ),
  events: IDS.map((n) => ({
    id: `EV-${n}`,
    bookingId: `BK-${n}`,
    applicationId: null,
    track: 'buyer',
    kind: 'buyer_hesitant',
    occurredAt: `2026-09-0${n}T10:00:00+08:00`,
    recordedAt: `2026-09-0${n}T10:05:00+08:00`,
    reportedBy: 'Fixture',
    verifiedBy: 'Nurul Aina',
    status: 'confirmed',
    source: 'generator',
    messageId: null,
    document: null,
    note: null
  }))
})
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: SNAP, loading: false, error: null, refresh: async () => {} }),
  useCases: () => cases
}))

import { WhatWorksPage } from '@/pages/WhatWorksPage'

const open = () =>
  render(
    <MemoryRouter>
      <ThemeProvider>
        <PersonaProvider>
          <WhatWorksPage />
        </PersonaProvider>
      </ThemeProvider>
    </MemoryRouter>
  )
const click = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const result = () => screen.getByRole('region', { name: 'Result' })

beforeEach(() => {
  motion.reduced = true
  cases = []
  undoWhatWorks()
})
afterEach(() => vi.useRealTimers())

describe('What Works', () => {
  it('asks for a sample first, and gives neither answer away', () => {
    open()
    expect(result().textContent).toContain('Pick a sample. Mortar finds what works.')
    const [first, second] = [/Sample 1/, /Sample 2/].map((name) => screen.getByRole('button', { name }).textContent!)
    expect(first.replace('1', '')).toBe(second.replace('2', ''))
    expect(screen.queryByRole('button', { name: /How Mortar Learned This/ })).toBeNull()
  })

  it('ticks off three steps, then shows the result within about 3 seconds', () => {
    motion.reduced = false
    vi.useFakeTimers()
    open()
    click(/Sample 1/)
    expect(within(result()).getAllByRole('listitem')).toHaveLength(3)
    expect(result().textContent).not.toContain('Dropped')
    for (let i = 0; i < 4; i++) act(() => vi.advanceTimersByTime(800))
    expect(result().textContent).toContain('Dropped')
  })

  it('drops the step in Sample 1 and keeps it in Sample 2, at once with reduced motion', () => {
    open()
    click(/Sample 1/)
    expect(result().textContent).toContain('Dropped')
    expect(result().textContent).toContain('In a fair test it made no clear difference.')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    click(/Sample 2/)
    expect(result().textContent).toContain('Kept')
  })

  it('starts each card at run 1, and Run Again moves to the next run', () => {
    open()
    click(/Sample 2/)
    click(/Run Again/)
    expect(shown()).toEqual(expect.arrayContaining(groupCounts(runWhatWorks(2, 2))))
    click(/Sample 2/)
    expect(shown()).toEqual(expect.arrayContaining(groupCounts(runWhatWorks(2, 1))))
  })

  it('names the open bookings the kept step now leads, newest concern first, and opens the rest', () => {
    cases = [
      ...['BK-1', 'BK-2', 'BK-3', 'BK-4'].map((id) => stalledCase(id, { buyerConcern: true })),
      stalledCase('BK-5'),
      stalledCase('BK-6', { buyerConcern: true, buyerConcernNote: 'Reconsidering Finances' })
    ]
    open()
    click(/Sample 2/)
    const links = () => screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])
    expect(result().textContent).toContain('Now first on 4 open bookings:')
    expect(links()).toEqual([
      ['Buyer 4 (A-04)', '/bookings/BK-4'],
      ['Buyer 3 (A-03)', '/bookings/BK-3'],
      ['Buyer 2 (A-02)', '/bookings/BK-2']
    ])
    click(/1 more/)
    expect(links().at(-1)).toEqual(['Buyer 1 (A-01)', '/bookings/BK-1'])
    click(/Sample 1/)
    expect(screen.queryAllByRole('link')).toEqual([])
  })

  it('says so when no open booking needs the kept step', () => {
    open()
    click(/Sample 2/)
    expect(result().textContent).toContain('No open booking needs it right now.')
  })

  it('goes back to the start on Undo, and keeps the keyboard on the card', () => {
    open()
    click(/Sample 2/)
    click(/Undo/)
    expect(result().textContent).toContain('Pick a sample.')
    expect(document.activeElement).toBe(result())
  })

  it.each([
    [1, 1],
    [2, 1],
    [2, 2]
  ] as const)('explains sample %i, run %i in five parts, with only the figures of that run', (sample, run) => {
    const { container } = open()
    click(sample === 1 ? /Sample 1/ : /Sample 2/)
    for (let i = 1; i < run; i++) click(/Run Again/)
    const row = screen.getByRole('button', { name: /How Mortar Learned This/ })
    expect(row.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(row)
    expect(row.getAttribute('aria-expanded')).toBe('true')
    for (const part of ['What Changed', 'Why', 'How It Was Checked', 'Also Tried', 'About This Sample']) {
      expect(screen.getByText(part).closest('[hidden]')).toBeNull()
    }
    const panel = container.querySelector(`[id="${row.getAttribute('aria-controls')}"]`)!
    const expected = runWhatWorks(sample, run)
    const tested = expected.past.find((p) => p.step === expected.step)!
    const counts = [tested.with, tested.without, expected.trial!.asked, expected.trial!.usual]
    const { signs, compared, comparisonAdds } = expected.hidden
    const hidden =
      comparisonAdds > 0
        ? [comparisonAdds * 100]
        : [signs.keen, signs.unsure, compared.keen, compared.unsure].map((share) => share * 100)
    const allowed = [
      ...counts.flatMap(({ signed, total }) => [signed, total, (100 * signed) / total]),
      expected.trial!.followed,
      1_000,
      sample,
      // "Call Within 2 Days" and "Chase Documents Within 3 Days" are names.
      2,
      3,
      ...hidden
    ].map(Math.round)
    const figures = [...panel.textContent!.matchAll(/\d[\d,]*/g)].map(([n]) => Number(n.replace(/,/g, '')))
    for (const { signed, total } of counts) {
      expect(panel.textContent).toContain(
        `${signed.toLocaleString('en-MY')} of ${total.toLocaleString('en-MY')} signed`
      )
    }
    expect(figures.filter((n) => !allowed.includes(n))).toEqual([])
    expect(panel.textContent).toContain('Simulated. Not a result from real buyers.')
  })

  it('never shows a method term', () => {
    const { container } = open()
    click(/Sample 1/)
    click(/How Mortar Learned This/)
    expect(container.textContent).not.toMatch(
      /p-value|significan|\barm\b|cohort|confound|algorithm|\bmodel\b|dataset|\bAI\b/i
    )
  })
})

const shown = () => [...result().querySelectorAll('dd')].map((dd) => dd.textContent!.match(/\d+ of \d+ signed/)?.[0])
const groupCounts = ({ trial }: WhatWorksResult) =>
  [trial!.asked, trial!.usual].map(({ signed, total }) => `${signed} of ${total} signed`)
