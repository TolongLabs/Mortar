import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { LandingPage } from '@/pages/LandingPage'

const renderLanding = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <LandingPage />
    </MemoryRouter>
  )

import { towerCounts } from '@/components/landing/tower/towerCells'

describe('landing page', () => {
  it('states the claim', () => {
    renderLanding()
    expect(screen.getByRole('heading', { level: 1, name: /Booked Is Not Sold\.\s*Signed Is\./ })).toBeTruthy()
    expect(screen.getByText('Mortar names the blocker on every stuck booking.')).toBeTruthy()
  })
  it('leads to sign-in as the only call to action', () => {
    renderLanding()
    const links = screen.getAllByRole('link', { name: 'Open Mortar' })
    expect(links).toHaveLength(2)
    expect(links[0].getAttribute('href')).toBe('/sign-in')
    expect(links[1].getAttribute('href')).toBe('/sign-in')
  })
  it('links to the story', () => {
    renderLanding()
    expect(screen.getByRole('link', { name: 'See How It Works' }).getAttribute('href')).toBe('#story')
    expect(document.getElementById('story')).toBeTruthy()
  })
  it('walks the three acts in order', () => {
    renderLanding()
    const headings = Array.from(document.querySelectorAll('#story [data-act] h3'), (node) => node.textContent)
    expect(headings).toHaveLength(3)
    expect(headings[0]).toBe('See Every Unit')
    expect(headings[1]).toBe('Name The Blocker')
    expect(headings[2]).toBe('Sign The SPA')
  })
  it('follows one unit to signed', () => {
    renderLanding()
    const panels = within(document.querySelector<HTMLElement>('[data-story-panels]')!)
    expect(panels.getAllByText('A-12-03').length).toBeGreaterThan(0)
    expect(panels.getByText('Bank Has Not Decided After 10 Working Days')).toBeTruthy()
    expect(panels.getByText('Mortar AI Suggests')).toBeTruthy()
    expect(panels.getByText('Confirmed By Mei Ling')).toBeTruthy()
    expect(document.querySelector('[data-case-line]')?.textContent).toBe('Call the banker for the decision date.')
    expect(Array.from(document.querySelectorAll('[data-act] [data-stop]'), (node) => node.textContent)).toEqual([
      'Booked',
      'With Bank',
      'Loan Approved',
      'SPA Signed'
    ])
  })
  it('labels the figures as illustrative', () => {
    renderLanding()
    expect(screen.getAllByText('Illustrative figures for an example tower.')).toHaveLength(2)
    expect(
      screen.getAllByText(
        'An example tower of 84 units, each booked, waiting on the bank or signed. These figures are illustrative.',
        { selector: 'figcaption' }
      )
    ).toHaveLength(1)
    expect(
      screen.getAllByText('An example case. These figures are illustrative.', { selector: 'figcaption' })
    ).toHaveLength(1)
  })
  it('counts signed units from the tower', () => {
    renderLanding()
    const hero = within(document.querySelector<HTMLElement>('[data-hero]')!)
    expect(hero.getByText(String(towerCounts().signed)).parentElement?.textContent).toContain('SPA Signed')
  })
  it('proves the tower figures', () => {
    renderLanding()
    const counts = towerCounts()
    const proof = document.querySelector('[data-proof]')
    const figures = Array.from(proof?.querySelectorAll('[data-proof-figure]') ?? [], (node) =>
      node.getAttribute('data-proof-figure')
    )
    expect(figures).toEqual([
      String(counts.total),
      String(counts.signed),
      String(counts.bank + counts.watch + counts.risk)
    ])
    expect(proof?.textContent).toContain('Units Booked')
    expect(proof?.textContent).toContain('Named Blockers')
    expect(document.querySelectorAll('[data-act-photo]')).toHaveLength(3)
    expect(document.querySelector('[data-hero-statement]')?.textContent).toContain(
      'Most bookings stall between the bank'
    )
  })
  it('introduces each desk and role', () => {
    renderLanding()
    const cards = screen
      .getAllByRole('article')
      .filter((card) => card.hasAttribute('data-desk'))
      .map((card) => within(card))
    expect(cards).toHaveLength(4)
    expect(cards[0].getByText('Nurul Aina')).toBeTruthy()
    expect(cards[0].getByText('Sales Admin')).toBeTruthy()
    expect(cards[1].getByText('Tan Mei Ling')).toBeTruthy()
    expect(cards[1].getByText('Loan Admin')).toBeTruthy()
    expect(cards[2].getByText('Arvind Raj')).toBeTruthy()
    expect(cards[2].getByText('Legal Admin')).toBeTruthy()
    expect(cards[3].getByText('Robert Khoo')).toBeTruthy()
    expect(cards[3].getByText('Manager')).toBeTruthy()
  })
  it('uses plain sample copy', () => {
    renderLanding()
    expect(document.body.textContent).not.toMatch(/simulat|synthetic/i)
  })
  it('carries no theme switcher', () => {
    renderLanding()
    expect(screen.queryByRole('button', { name: /theme/i })).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
  })
})

import { afterEach, vi } from 'vitest'
const start = vi.hoisted(() => vi.fn())
vi.mock('@/components/landing/' + 'motion/landingMotion', () => ({ startLandingMotion: start }))

describe('landing motion', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    start.mockClear()
  })
  it('keeps the completed panels without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined)
    renderLanding()
    expect(document.querySelector('[data-landing]')?.hasAttribute('data-motion')).toBe(false)
    expect(document.querySelector('[data-story-panels] [data-case-status-to]')?.textContent).toBe('SPA Signed')
    expect(document.querySelector('[data-story-panels] [data-case-status-from]')?.hasAttribute('aria-hidden')).toBe(
      false
    )
    expect(document.querySelector('[data-story-panels] [data-case-status-to]')?.getAttribute('aria-hidden')).toBe(
      'true'
    )
    expect(start).not.toHaveBeenCalled()
  })
  it('starts motion only with permission', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('requestIdleCallback', undefined)
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const reduced = renderLanding()
    await vi.advanceTimersByTimeAsync(300)
    expect(start).not.toHaveBeenCalled()
    reduced.unmount()
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    renderLanding()
    await vi.advanceTimersByTimeAsync(300)
    await vi.dynamicImportSettled()
    expect(start).toHaveBeenCalledTimes(1)
  })
})
