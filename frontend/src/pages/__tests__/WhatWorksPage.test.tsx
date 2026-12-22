import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runWhatWorks, type CaseSummary, type SignedCount, type Snapshot } from '@mortar/core'
import { ThemeProvider } from '@/hooks/useTheme'
import { PersonaProvider } from '@/lib/persona'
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
  )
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
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }))
const result = () => screen.getByRole('region', { name: 'Result' })
const CARD_TITLES = ['The Hunch', 'The Fair Test', 'The Verdict', 'What Was Hidden'] as const
const card = (title: (typeof CARD_TITLES)[number]) =>
  within(result()).getByRole('heading', { name: title }).closest('article')!
const figuresIn = (title: (typeof CARD_TITLES)[number]) =>
  [...card(title).textContent!.matchAll(/\d[\d,]*/g)].map(([n]) => Number(n.replace(/,/g, '')))
/** A group as its card shows it: the share, then the counts. */
const group = ({ signed, total }: SignedCount) => [Math.round((100 * signed) / total), signed, total]
const PROMISES = {
  'The Hunch': 'The step that looked best in past bookings',
  'The Fair Test': 'split by chance into two groups',
  'The Verdict': 'Kept or dropped, and what changes for your team.',
  'What Was Hidden': 'What was built into the scenario, and whether Mortar found it.'
}

beforeEach(() => {
  motion.reduced = true
  cases = []
  undoWhatWorks()
})
afterEach(() => vi.useRealTimers())

describe('What Works', () => {
  it('says what each card will hold before a run, in the order the reasoning goes', () => {
    open()
    expect(
      within(result())
        .getAllByRole('heading')
        .map((h) => h.textContent)
    ).toEqual(CARD_TITLES)
    for (const title of CARD_TITLES) {
      expect(card(title).textContent).toContain(PROMISES[title])
      expect(figuresIn(title)).toEqual([])
    }
    expect(result().hasAttribute('data-outcome')).toBe(false)
  })

  it('names the two scenarios apart by letter alone, so neither gives its answer away', () => {
    open()
    const names = screen.getAllByRole('button').map((button) => button.textContent)
    expect(names).toEqual(['Run Scenario A', 'Run Scenario B'])
  })

  it('fills the cards left to right within about 3 seconds, What Was Hidden last', () => {
    motion.reduced = false
    vi.useFakeTimers()
    open()
    click('Run Scenario A')
    for (const filled of [0, 1, 2, 3, 4]) {
      const waiting = CARD_TITLES.filter((title) => card(title).textContent!.includes(PROMISES[title]))
      expect(waiting).toEqual(CARD_TITLES.slice(filled))
      expect(result().getAttribute('data-outcome')).toBe(filled === 4 ? 'dropped' : null)
      act(() => vi.advanceTimersByTime(740))
    }
  })

  it('starts the cards over when the other scenario is clicked', () => {
    motion.reduced = false
    vi.useFakeTimers()
    open()
    click('Run Scenario A')
    act(() => vi.advanceTimersByTime(1_000))
    expect(card('The Hunch').textContent).not.toContain(PROMISES['The Hunch'])
    click('Run Scenario B')
    act(() => vi.advanceTimersByTime(500))
    expect(card('The Hunch').textContent).toContain(PROMISES['The Hunch'])
  })

  it('makes coral only the scenario to run next, and nothing while the cards fill', () => {
    motion.reduced = false
    vi.useFakeTimers()
    const coral = () =>
      screen
        .getAllByRole('button')
        .filter((button) => button.classList.contains('bg-v2-accent'))
        .map((button) => button.textContent)
    open()
    expect(coral()).toEqual(['Run Scenario A'])
    click('Run Scenario A')
    expect(coral()).toEqual([])
    for (let i = 0; i < 4; i++) act(() => vi.advanceTimersByTime(740))
    expect(coral()).toEqual(['Run Scenario B'])
    click('Run Scenario B')
    for (let i = 0; i < 4; i++) act(() => vi.advanceTimersByTime(740))
    expect(coral()).toEqual([])
  })

  it('fills every card at once with reduced motion', () => {
    open()
    click('Run Scenario B')
    expect(result().getAttribute('data-outcome')).toBe('kept')
    for (const title of CARD_TITLES) expect(card(title).textContent).not.toContain(PROMISES[title])
  })

  it('starts each scenario at run 1, and Run Again moves to the next run', () => {
    open()
    expect(screen.queryByRole('button', { name: 'Run Again' })).toBeNull()
    const second = runWhatWorks(2, 1)
    const again = runWhatWorks(2, 2)
    click('Run Scenario B')
    click('Run Again')
    expect(figuresIn('The Fair Test')).toEqual([1_000, ...group(again.trial!.asked), ...group(again.trial!.usual)])
    click('Run Scenario B')
    expect(figuresIn('The Fair Test')).toEqual([1_000, ...group(second.trial!.asked), ...group(second.trial!.usual)])
  })

  describe.each([
    ['kept', 2, 1, 'Kept', /did clearly better/, 'Right'],
    ['dropped with no clear difference', 1, 1, 'Dropped', /made no clear difference/, 'Right'],
    ['dropped because worse', 1, 20, 'Dropped', /did clearly worse/, 'Right'],
    ['kept by chance', 1, 50, 'Kept', /did clearly better/, 'Wrong'],
    ['dropped by chance', 2, 29, 'Dropped', /made no clear difference/, 'Wrong'],
    ['worse, with fewer in the group that signed as many', 1, 527, 'Dropped', /did clearly worse/, 'Right'],
    ['better, though fewer signed in a smaller group', 2, 191, 'Kept', /did clearly better/, 'Right']
  ] as const)('%s', (_, sample, run, verdict, finding, mortarWas) => {
    beforeEach(() => {
      runSample(sample, run)
      open()
    })

    it('gives the verdict and why', () => {
      const text = card('The Verdict').textContent!
      expect(text).toContain(verdict)
      expect(text).toMatch(finding)
      expect(within(card('The Verdict')).queryByRole('button', { name: 'Undo' }) !== null).toBe(verdict === 'Kept')
      expect(text.includes('Nothing changes. Call The Buyer still comes first.')).toBe(verdict === 'Dropped')
    })

    it('shows only the figures of that run, in the order they read', () => {
      const { past, step, trial, hidden } = runWhatWorks(sample, run)
      const tested = past.find((p) => p.step === step)!
      expect(figuresIn('The Hunch')).toEqual([2_000, ...group(tested.with), ...group(tested.without)])
      expect(figuresIn('The Fair Test')).toEqual([1_000, ...group(trial!.asked), ...group(trial!.usual)])
      const { compared, comparisonAdds } = hidden
      expect(figuresIn('What Was Hidden')).toEqual([
        ...(comparisonAdds > 0 ? [comparisonAdds * 100, 100] : []),
        compared.keen * 100,
        compared.unsure * 100
      ])
    })

    it('says what was built in, and whether Mortar found it', () => {
      const text = card('What Was Hidden').textContent!
      expect(text).toContain(sample === 1 ? 'built to change nothing' : 'built to help')
      expect(text).toContain(`Mortar Was ${mortarWas}`)
      expect(text.includes('Chance misled Mortar')).toBe(mortarWas === 'Wrong')
    })
  })

  it.each([
    [1, 718, 'Right'],
    [2, 257, 'Wrong']
  ] as const)('tests and keeps nothing when no step stood out, scenario %i run %i', (sample, run, mortarWas) => {
    runSample(sample, run)
    open()
    expect(figuresIn('The Hunch')).toEqual([4, 2_000])
    expect(card('The Hunch').textContent).toContain('No step stood out.')
    expect(card('The Fair Test').textContent).toContain('No test.')
    expect(figuresIn('The Fair Test')).toEqual([])
    expect(card('The Verdict').textContent).toContain('Nothing Kept')
    expect(card('The Verdict').textContent).toContain('Nothing changes.')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(card('What Was Hidden').textContent).toContain(`Mortar Was ${mortarWas}`)
  })

  it('counts only the open bookings whose first step changes, and opens the list that shows them', () => {
    cases = [
      ...['BK-1', 'BK-2', 'BK-3', 'BK-4'].map((id) => stalledCase(id, { buyerConcern: true })),
      // The buyer walked away, so the step stays Decide Whether To Release The Unit.
      stalledCase('BK-5', { buyerConcern: true, buyerWithdrew: true }),
      stalledCase('BK-6', { buyerConcern: true, buyerConcernNote: 'Reconsidering Finances' })
    ]
    open()
    click('Run Scenario B')
    expect(card('The Verdict').textContent).toContain(
      'It now comes first on 4 of your open bookings, in place of Call The Buyer.'
    )
    const link = within(card('The Verdict')).getByRole('link', { name: '4 of your open bookings' })
    expect(link.getAttribute('href')).toBe('/chase?view=all')
    click('Run Scenario A')
    expect(screen.queryAllByRole('link')).toEqual([])
  })

  it('says so when no open booking changes', () => {
    cases = [stalledCase('BK-5', { buyerConcern: true, buyerWithdrew: true })]
    open()
    click('Run Scenario B')
    expect(card('The Verdict').textContent).toContain('None of your open bookings changes today.')
    expect(card('The Verdict').textContent).not.toContain('It now comes first')
    expect(screen.queryAllByRole('link')).toEqual([])
  })

  it('says Call The Buyer is back when a drop replaces a kept step', () => {
    open()
    click('Run Scenario B')
    click('Run Scenario A')
    expect(card('The Verdict').textContent).toContain(
      'Call The Buyer comes first again, in place of Compare Nearby Projects.'
    )
    expect(card('The Verdict').textContent).not.toContain('Nothing changes.')
    click('Run Again')
    expect(card('The Verdict').textContent).toContain('Nothing changes. Call The Buyer still comes first.')
  })

  it('goes back to the start on Undo, and keeps the keyboard on the cards', () => {
    open()
    click('Run Scenario B')
    expect(keptStep()).toBe('compare_nearby')
    click('Undo')
    expect(keptStep()).toBeNull()
    for (const title of CARD_TITLES) expect(card(title).textContent).toContain(PROMISES[title])
    expect(document.activeElement).toBe(result())
  })

  it('rounds a share of exactly a half up', () => {
    const { asked } = runWhatWorks(2, 197).trial!
    expect([asked.signed, asked.total]).toEqual([276, 480])
    runSample(2, 197)
    open()
    expect(figuresIn('The Fair Test').slice(0, 2)).toEqual([1_000, 58])
  })

  it('never shows a method term', () => {
    open()
    click('Run Scenario A')
    expect(card('The Verdict').textContent).toContain('Dropped')
    expect(document.body.textContent).not.toMatch(
      /p-value|significan|\barm\b|cohort|confound|algorithm|\bmodel\b|dataset|\bAI\b/i
    )
  })

  it('calls nothing on the page a sample, simulated or a demo', () => {
    open()
    click('Run Scenario B')
    expect(card('The Verdict').textContent).toContain('Kept')
    expect(document.body.textContent).not.toMatch(/sample|simulat|example|demo/i)
  })
})
