import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runWhatWorks, type CaseSummary, type SignedCount, type Snapshot, type WhatWorksResult } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
import { resultSentence, signedShare } from '@/components/what-works/wording'
import { keptStep, runSample, undoWhatWorks } from '@/lib/whatWorks'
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
    for (const done of [0, 1, 2, 3]) {
      expect(within(result()).queryAllByText('Done')).toHaveLength(done)
      act(() => vi.advanceTimersByTime(800))
    }
    expect(result().textContent).toContain('Dropped')
  })

  it('starts the steps over when another sample is clicked', () => {
    motion.reduced = false
    vi.useFakeTimers()
    open()
    click(/Sample 1/)
    act(() => vi.advanceTimersByTime(500))
    click(/Sample 2/)
    act(() => vi.advanceTimersByTime(500))
    expect(within(result()).queryAllByText('Done')).toHaveLength(0)
  })

  it('says which step came first before each run and which does after it', () => {
    const changed = () => {
      click(/How Mortar Learned This/)
      const steps = screen
        .getByText('What Changed')
        .nextElementSibling!.textContent!.match(/Nothing|Call The Buyer|Compare Nearby Projects/g)
      click(/Close/)
      return steps
    }
    open()
    click(/Sample 1/)
    expect(changed()).toEqual(['Nothing', 'Call The Buyer'])
    click(/Sample 2/)
    expect(changed()).toEqual(['Call The Buyer', 'Compare Nearby Projects'])
    click(/Run Again/)
    expect(changed()).toEqual(['Nothing', 'Compare Nearby Projects'])
    click(/Sample 1/)
    expect(changed()).toEqual(['Compare Nearby Projects', 'Call The Buyer'])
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
    // The result's own sentence, then one that explains the missing list.
    expect([...result().querySelectorAll('p')].filter((p) => p.textContent)).toHaveLength(2)
    expect(result().textContent).not.toContain('Now first on')
    expect(result().textContent).toContain('Demo only.')
    expect(screen.queryAllByRole('link')).toEqual([])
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
    [2, 2],
    // Runs 1 and 2 happen to share how many staff followed.
    [2, 3]
  ] as const)('explains sample %i, run %i in five parts, with only the figures of that run', (sample, run) => {
    open()
    click(sample === 1 ? /Sample 1/ : /Sample 2/)
    for (let i = 1; i < run; i++) click(/Run Again/)
    const row = screen.getByRole('button', { name: /How Mortar Learned This/ })
    expect(row.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(row)
    expect(row.getAttribute('aria-expanded')).toBe('true')
    const dialog = screen.getByRole('dialog', { name: 'How Mortar Learned This' })
    for (const part of ['What Changed', 'Why', 'How It Was Checked', 'Also Tried', 'About This Sample']) {
      expect(dialog.contains(screen.getByText(part))).toBe(true)
    }
    const expected = runWhatWorks(sample, run)
    const tested = expected.past.find((p) => p.step === expected.step)!
    const { asked, usual, followed } = expected.trial!
    const { signs, compared, comparisonAdds } = expected.hidden
    const group = ({ signed, total }: SignedCount) => [signed, total, Math.round((100 * signed) / total)]
    // Every figure in a part, in the order it reads, so one swapped or moved figure fails.
    expect(figuresIn('Why')).toEqual([...group(tested.with), ...group(tested.without)])
    expect(figuresIn('How It Was Checked')).toEqual([1_000, followed, ...group(asked), ...group(usual)])
    expect(figuresIn('About This Sample')).toEqual([
      sample,
      ...(comparisonAdds > 0
        ? [comparisonAdds * 100]
        : [signs.keen, signs.unsure, compared.keen, compared.unsure].map((share) => share * 100))
    ])
    expect(dialog.textContent).toContain('Simulated. Not a result from real buyers.')
  })

  it('rounds a share of exactly a half up', () => {
    const { asked } = runWhatWorks(2, 197).trial!
    expect([asked.signed, asked.total]).toEqual([276, 480])
    expect(signedShare(asked)).toBe('58%')
  })

  it('compares shares, not counts, when the smaller group signs more often', () => {
    const { trial } = runWhatWorks(2, 191)
    expect(trial!.finding).toBe('better')
    expect(trial!.asked.signed).toBeLessThan(trial!.usual.signed)
    // As many signed in each group here, yet the share is lower.
    const worse = runWhatWorks(1, 527)
    expect(worse.trial!.finding).toBe('worse')
    expect(worse.trial!.asked.signed).toBe(worse.trial!.usual.signed)
    for (const run of [runWhatWorks(2, 191), worse]) expect(resultSentence(run)).not.toMatch(/(more|fewer) buyers/)
  })

  it('shows Nothing Stood Out with no pill, bars or Undo, and clears an earlier kept step', () => {
    runSample(2, 1)
    runSample(1, 718)
    open()
    expect(keptStep()).toBeNull()
    expect(result().textContent).toContain('Nothing Stood Out')
    expect(result().querySelector('dl')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    click(/How Mortar Learned This/)
    expect(figuresIn('Why')).toEqual([])
  })

  it('never shows a method term', () => {
    open()
    click(/Sample 1/)
    click(/How Mortar Learned This/)
    expect(screen.getByRole('dialog').textContent).toContain('Why')
    expect(document.body.textContent).not.toMatch(
      /p-value|significan|\barm\b|cohort|confound|algorithm|\bmodel\b|dataset|\bAI\b/i
    )
  })
})

const figuresIn = (part: string) =>
  [...screen.getByText(part).nextElementSibling!.textContent!.matchAll(/\d[\d,]*/g)].map(([n]) =>
    Number(n.replace(/,/g, ''))
  )
const shown = () => [...result().querySelectorAll('dd')].map((dd) => dd.textContent!.match(/\d+ of \d+ signed/)?.[0])
const groupCounts = ({ trial }: WhatWorksResult) =>
  [trial!.asked, trial!.usual].map(({ signed, total }) => `${signed} of ${total} signed`)
