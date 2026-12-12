import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { buttonVariants } from '@/components/ui/button'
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
  it('leads to sign-in from the hero, prototype and close', () => {
    renderLanding()
    const links = screen.getAllByRole('link', { name: 'Open Mortar' })
    expect(links).toHaveLength(3)
    expect(links[0].getAttribute('href')).toBe('/sign-in')
    expect(links[1].getAttribute('href')).toBe('/sign-in')
    expect(links[2].getAttribute('href')).toBe('/sign-in')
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
    expect(screen.getAllByText('Illustrative figures for an example tower.')).toHaveLength(1)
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
  it('shows both tower figures only in the hero', () => {
    renderLanding()
    const counts = towerCounts()
    const chips = document.querySelectorAll('[data-hero-chip]')
    expect(chips).toHaveLength(2)
    expect(chips[0].textContent).toBe(`${counts.total}Units Booked`)
    expect(chips[1].textContent).toBe(`${counts.signed}SPA Signed`)
    expect(screen.getAllByText(String(counts.total))).toHaveLength(1)
    expect(screen.getAllByText(String(counts.signed))).toHaveLength(1)
    expect(document.querySelector('[data-proof]')).toBeNull()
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
  it('lists both plans with sign-in buttons instead of a waitlist', () => {
    renderLanding()
    const pricing = screen.getByRole('region', { name: 'Pricing' })
    const plans = within(pricing).getAllByRole('article')
    expect(plans).toHaveLength(2)
    expect(pricing.querySelector('form')).toBeNull()
    const prototype = within(plans[0])
    const pro = within(plans[1])
    expect(prototype.getByRole('heading', { name: 'Prototype' })).toBeTruthy()
    expect(prototype.getByText('Free')).toBeTruthy()
    expect(pro.getByRole('heading', { name: 'Pro' })).toBeTruthy()
    expect(pro.getByText('Not On Sale')).toBeTruthy()
    for (const [plan, variant] of [
      [prototype, 'primary'],
      [pro, 'secondary']
    ] as const) {
      expect(plan.getAllByRole('listitem')).toHaveLength(4)
      const action = plan.getByRole('link')
      expect(action.getAttribute('href')).toBe('/sign-in')
      expect(action.className).toBe(buttonVariants({ variant, size: 'lg', className: 'mt-auto' }))
    }
  })
  it('moves between FAQ questions with the keyboard and opens the focused answer with Enter', () => {
    renderLanding()
    const faq = within(screen.getByRole('region', { name: 'Frequently Asked Questions' }))
    const triggers = faq.getAllByRole('button')
    expect(triggers).toHaveLength(4)
    triggers[0].focus()
    fireEvent.keyDown(triggers[0], { key: 'ArrowDown' })
    const focused = document.activeElement
    expect(focused).toBe(triggers[1])
    expect(focused?.getAttribute('aria-expanded')).toBe('false')
    if (focused instanceof HTMLButtonElement && fireEvent.keyDown(focused, { key: 'Enter' })) {
      fireEvent.click(focused, { detail: 0 })
    }
    expect(focused?.getAttribute('aria-expanded')).toBe('true')
    expect(faq.getByRole('region', { name: 'When Does A Booking Land On Today?' }).textContent).toContain(
      'When it goes quiet.'
    )
    expect(faq.getByRole('link', { name: 'View All Questions' }).getAttribute('href')).toBe('/faq')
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
    const panels = document.querySelectorAll<HTMLElement>('[data-story-panel]')
    expect(panels).toHaveLength(3)
    expect(within(panels[1]).getByText('With Bank')).toBeTruthy()
    expect(within(panels[2]).getAllByText('SPA Signed')).toHaveLength(2)
    expect(within(panels[2]).queryByText('With Bank', { selector: 'span' })).toBeNull()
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
