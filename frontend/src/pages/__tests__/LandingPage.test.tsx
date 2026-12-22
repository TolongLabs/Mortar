import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STEP_EVENT, TOP_EVENT } from '@/components/landing/landingEvents'
import { LandingPage } from '@/pages/LandingPage'

const start = vi.hoisted(() => vi.fn())
vi.mock('@/components/landing/' + 'motion/landingMotion', () => ({ startLandingMotion: start }))

const renderLanding = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <LandingPage />
    </MemoryRouter>
  )

const find = (selector: string) => document.querySelector<HTMLElement>(selector)!
const findAll = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector))
const text = (node: Element | null | undefined) => node?.textContent?.replace(/\s+/g, ' ').trim()

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  start.mockClear()
  window.location.hash = ''
})

describe('landing page', () => {
  it('states the claim and says the data is a sample', () => {
    renderLanding()
    const claim = screen.getByRole('heading', { level: 1 })
    expect(claim.textContent).toBe('Booked Is Not Sold.Signed Is.')
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByText('Mortar names what is stuck on every booking, and who moves next.')).toBeTruthy()
    expect(within(find('[data-hero-copy]')).getByText('Sample data')).toBeTruthy()
    expect(text(find('[data-statement]'))).toBe('Most bookings stall between the bank and the SPA.')
  })

  it('tells the story in order', () => {
    renderLanding()
    expect(screen.getAllByRole('heading', { level: 2 }).map(text)).toEqual([
      'What changes when Mortar holds the booking.',
      'From Booked To Signed.',
      'Mortar AI does the reading. People make the decisions.',
      'One record. Four desks.',
      'FAQ.',
      'Signed. Now it’s sold.'
    ])
  })

  it('leads to sign-in from the bar and from the closing section only', () => {
    renderLanding()
    const links = screen.getAllByRole('link', { name: 'Sign In' })
    expect(links).toHaveLength(2)
    expect(links[0].getAttribute('href')).toBe('/sign-in')
    expect(links[1].getAttribute('href')).toBe('/sign-in')
    expect(links[0].closest('header')).toBeTruthy()
    expect(links[1].closest('[data-closing]')).toBeTruthy()
    expect(screen.getByText('Demo profiles with sample data. No password needed.')).toBeTruthy()
  })

  it('points every bar link at a section that exists', () => {
    renderLanding()
    const links = within(screen.getByRole('navigation', { name: 'Page' })).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual(['How It Works', 'Mortar AI', 'The Team', 'FAQ'])
    for (const link of links) {
      const section = document.getElementById(link.getAttribute('href')!.slice(1))
      expect(section?.tagName).toBe('SECTION')
    }
  })

  it('sets the two ways of working side by side', () => {
    renderLanding()
    const before = within(find('[data-pane="before"]'))
    const after = within(find('[data-pane="after"]'))
    expect(text(before.getByRole('heading'))).toBe('Asking around to find out what is stuck.')
    expect(text(after.getByRole('heading'))).toBe('Knowing what is stuck, and who moves next.')
    expect(before.getAllByRole('listitem')).toHaveLength(4)
    expect(after.getAllByRole('listitem')).toHaveLength(4)
    expect(after.getByText('With Mortar')).toBeTruthy()
  })

  it('walks one booking through five numbered steps', () => {
    renderLanding()
    const cards = findAll('[data-card]')
    expect(cards.map((card) => text(card.querySelector('h3')))).toEqual([
      'Every paper, in one place.',
      'No bank goes quiet unnoticed.',
      'AI proposes. You approve.',
      'No approval left waiting.',
      'Know what will sign, and when.'
    ])
    cards.forEach((card, index) => {
      expect(within(card).getByText(`${index + 1} of 5`)).toBeTruthy()
      expect(card.querySelectorAll('.l-covers li')).toHaveLength(3)
      expect(within(card).getByText('Sample data from a demo project.')).toBeTruthy()
    })
  })

  it('follows the same unit from the hero to the first step', () => {
    renderLanding()
    expect(within(find('[data-open="card"]')).getByText('Unit A-09-06')).toBeTruthy()
    expect(find('[data-thread]').firstChild?.textContent).toBe('A-09-06')
    expect(find('[data-thread-chip]').textContent).toBe('A-09-06')
    expect(find('[data-thread-chip]').getAttribute('aria-hidden')).toBe('true')
    expect(text(find('[data-view="papers"] .pv-note'))).toBe('A-09-06 · Aster Heights')
  })

  it('agrees with itself on the missing papers', () => {
    renderLanding()
    const papers = within(find('[data-view="papers"]'))
    const missing = papers.getAllByText('Needed')
    const filed = papers.getAllByText('On File')
    expect(papers.getByText(`${filed.length} of ${filed.length + missing.length}`)).toBeTruthy()
    expect(text(find('.l-booking-count'))).toBe(`${missing.length}PapersMissing`)
    expect(findAll('[data-view="papers"] [data-bar]')).toHaveLength(filed.length)
  })

  it('draws one bar for each quiet working day', () => {
    renderLanding()
    const bank = within(find('[data-view="bank"]'))
    expect(findAll('[data-view="bank"] [data-bar]')).toHaveLength(Number(find('.pv-huge').textContent))
    expect(bank.getByText('Mortar AI suggests')).toBeTruthy()
    expect(bank.getByText('Tan Mei Ling')).toBeTruthy()
  })

  it('shows the AI proposal as a question for a person, with nothing to click', () => {
    renderLanding()
    const proposal = within(find('[data-view="approval"]'))
    expect(proposal.getByText('Mortar AI wants to add a task')).toBeTruthy()
    expect(proposal.getByText('Approve')).toBeTruthy()
    expect(proposal.getByText('Dismiss')).toBeTruthy()
    expect(proposal.queryByRole('button')).toBeNull()
  })

  it('lists waiting approvals longest first and marks the forecast peak', () => {
    renderLanding()
    const days = findAll('[data-view="signing"] .pv-wait').map((node) => parseInt(node.textContent!, 10))
    expect(days).toHaveLength(4)
    expect(days).toEqual([...days].sort((a, b) => b - a))
    expect(findAll('[data-view="signing"] .pv-late')).toHaveLength(days.filter((day) => day > 10).length)
    const weeks = findAll('.pv-week-count').map((node) => Number(node.textContent))
    const peak = findAll('[data-bar="y"]').findIndex((bar) => bar.classList.contains('pv-peak'))
    expect(weeks[peak]).toBe(Math.max(...weeks))
    expect(findAll('.pv-peak')).toHaveLength(1)
  })

  it('opens one AI step at a time, by click and by scroll', () => {
    renderLanding()
    const steps = within(find('[data-steps]')).getAllByRole('button')
    const open = () => steps.map((step) => step.getAttribute('aria-expanded'))
    expect(steps).toHaveLength(4)
    expect(open()).toEqual(['true', 'false', 'false', 'false'])
    fireEvent.click(steps[2])
    expect(open()).toEqual(['false', 'false', 'true', 'false'])
    act(() => void find('[data-steps]').dispatchEvent(new CustomEvent(STEP_EVENT, { detail: 3 })))
    expect(open()).toEqual(['false', 'false', 'false', 'true'])
  })

  it('opens an AI step under a moving mouse, not under a still one or a finger', () => {
    renderLanding()
    const steps = within(find('[data-steps]')).getAllByRole('button')
    // jsdom drops pointerType and movementX, so the event carries them itself.
    const move = (step: Element, pointerType: string, movementX: number) => {
      const event = new MouseEvent('pointermove', { bubbles: true })
      Object.defineProperties(event, { pointerType: { value: pointerType }, movementX: { value: movementX } })
      fireEvent(step, event)
    }
    move(steps[1], 'mouse', 0)
    move(steps[1], 'touch', 6)
    expect(steps[0].getAttribute('aria-expanded')).toBe('true')
    move(steps[1], 'mouse', 6)
    expect(steps[1].getAttribute('aria-expanded')).toBe('true')
    expect(steps[0].getAttribute('aria-expanded')).toBe('false')
  })

  it('introduces each desk and role', () => {
    renderLanding()
    const desks = findAll('[data-desk]').map((desk) => within(desk))
    expect(desks).toHaveLength(4)
    expect(desks[0].getByRole('heading', { name: 'Nurul Aina' })).toBeTruthy()
    expect(desks[0].getByText('Sales Admin')).toBeTruthy()
    expect(desks[1].getByRole('heading', { name: 'Tan Mei Ling' })).toBeTruthy()
    expect(desks[1].getByText('Loan Admin')).toBeTruthy()
    expect(desks[2].getByRole('heading', { name: 'Arvind Raj' })).toBeTruthy()
    expect(desks[2].getByText('Legal Admin')).toBeTruthy()
    expect(desks[3].getByRole('heading', { name: 'Robert Khoo' })).toBeTruthy()
    expect(desks[3].getByText('Manager')).toBeTruthy()
  })

  it('moves between FAQ questions with the keyboard and opens the focused answer with Enter', () => {
    renderLanding()
    const faq = within(screen.getByRole('region', { name: 'FAQ.' }))
    const triggers = faq.getAllByRole('button')
    expect(triggers).toHaveLength(4)
    expect(triggers[0].getAttribute('aria-expanded')).toBe('true')
    triggers[0].focus()
    fireEvent.keyDown(triggers[0], { key: 'ArrowDown' })
    const focused = document.activeElement
    expect(focused).toBe(triggers[1])
    expect(focused?.getAttribute('aria-expanded')).toBe('false')
    if (focused instanceof HTMLButtonElement && fireEvent.keyDown(focused, { key: 'Enter' })) {
      fireEvent.click(focused, { detail: 0 })
    }
    expect(focused?.getAttribute('aria-expanded')).toBe('true')
    expect(triggers[0].getAttribute('aria-expanded')).toBe('false')
    expect(faq.getByRole('region', { name: 'Does the AI change records by itself?' }).textContent).toContain(
      'a person approves each suggestion'
    )
  })

  it('links the footer to the app and opens outside pages in a new tab', () => {
    renderLanding()
    const footer = within(screen.getByRole('contentinfo'))
    expect(footer.getByRole('link', { name: 'Bookings' }).getAttribute('href')).toBe('/bookings')
    expect(footer.getByRole('link', { name: 'Forecast' }).getAttribute('href')).toBe('/forecast')
    expect(footer.getByRole('link', { name: 'FAQ' }).getAttribute('href')).toBe('/faq')
    for (const name of ['Design', 'GitHub']) {
      const link = footer.getByRole('link', { name })
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    }
  })

  it('loads the hero photo first and the rest lazily, all from files that exist', () => {
    renderLanding()
    const photos = findAll('picture img') as HTMLImageElement[]
    const first = photos.filter((photo) => photo.getAttribute('fetchpriority') === 'high')
    expect(first).toHaveLength(1)
    expect(first[0].hasAttribute('data-hero-photo')).toBe(true)
    expect(first[0].getAttribute('loading')).toBe('eager')
    // The booking card's photo is on the first screen too, so it does not wait either.
    const eager = photos.filter((photo) => photo.getAttribute('loading') !== 'lazy')
    expect(eager).toEqual([first[0], find('.l-booking img')])
    const files = findAll('picture source, picture img').flatMap((node) =>
      node
        .getAttribute('srcset')!
        .split(', ')
        .map((entry) => entry.split(' ')[0])
    )
    expect(files.filter((file) => !existsSync(join(__dirname, '../../../public', file)))).toEqual([])
  })

  it('uses plain sample copy and carries no theme switcher', () => {
    renderLanding()
    expect(document.body.textContent).not.toMatch(/simulat|synthetic/i)
    expect(screen.queryByRole('button', { name: /theme/i })).toBeNull()
    expect(screen.queryByRole('radio')).toBeNull()
  })
})

describe('landing scroll', () => {
  it('lands on the section a shared link names', () => {
    const scrolled: string[] = []
    const original = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id)
    }
    const plain = renderLanding()
    expect(scrolled).toEqual([])
    plain.unmount()
    window.location.hash = '#mortar-ai'
    renderLanding()
    Element.prototype.scrollIntoView = original
    expect(scrolled).toEqual(['mortar-ai'])
  })

  it('takes the bar away while the closing Sign In is near, and turns its button white over coral', () => {
    const watched = new Map<string, (entry: object) => void>()
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private report: (entries: object[]) => void) {}
        observe(target: Element) {
          const name = target.hasAttribute('data-team') ? 'team' : 'closing'
          watched.set(name, (entry) => this.report([entry]))
        }
        disconnect() {}
      }
    )
    renderLanding()
    const bar = screen.getAllByRole('banner')[0]
    const near = { isIntersecting: true, boundingClientRect: { bottom: 900 } }
    const below = { isIntersecting: false, boundingClientRect: { bottom: 3000 } }
    const passed = { isIntersecting: false, boundingClientRect: { bottom: -10 } }
    watched.get('closing')!(below)
    expect(bar.hasAttribute('data-away')).toBe(false)
    watched.get('closing')!(near)
    expect(bar.hasAttribute('data-away')).toBe(true)
    watched.get('closing')!(passed)
    expect(bar.hasAttribute('data-away')).toBe(true)
    watched.get('team')!(near)
    expect(bar.hasAttribute('data-on-coral')).toBe(true)
    watched.get('team')!(below)
    expect(bar.hasAttribute('data-on-coral')).toBe(false)
  })

  it('shows the scroll line while the page scrolls and fades it after 0.8 s', () => {
    vi.useFakeTimers()
    renderLanding()
    const line = find('[data-scroll-line]')
    expect(line.hasAttribute('data-on')).toBe(false)
    fireEvent.scroll(window)
    expect(line.hasAttribute('data-on')).toBe(true)
    vi.advanceTimersByTime(790)
    expect(line.hasAttribute('data-on')).toBe(true)
    vi.advanceTimersByTime(20)
    expect(line.hasAttribute('data-on')).toBe(false)
  })
})

describe('landing glass', () => {
  const VIEW = 900
  const LENGTH = 10_900
  /** Scrolls a page of a known length and runs the one frame the landing waits for. */
  const scrollTo = (y: number) => {
    vi.stubGlobal('scrollY', y)
    act(() => {
      fireEvent.scroll(window)
      vi.advanceTimersToNextFrame()
    })
  }
  const setUp = () => {
    vi.useFakeTimers()
    vi.stubGlobal('innerHeight', VIEW)
    vi.stubGlobal('scrollY', 0)
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(LENGTH)
    renderLanding()
    return document.querySelector<HTMLButtonElement>('button[aria-label="Back to top"]')!
  }
  const ground = (value: string) => {
    const surface = document.createElement('div')
    surface.dataset.ground = value
    document.elementsFromPoint = () => [document.body, surface]
  }
  afterEach(() => {
    vi.restoreAllMocks()
    Reflect.deleteProperty(document, 'elementsFromPoint')
  })

  it('brings the round button in once the hero is behind, and takes it away again', () => {
    const button = setUp()
    expect(button.hasAttribute('inert')).toBe(true)
    expect(button.hasAttribute('data-shown')).toBe(false)
    scrollTo(VIEW)
    expect(button.hasAttribute('inert')).toBe(true)
    scrollTo(VIEW + 1)
    expect(button.hasAttribute('inert')).toBe(false)
    expect(button.hasAttribute('data-shown')).toBe(true)
    scrollTo(VIEW / 2)
    expect(button.hasAttribute('inert')).toBe(true)
    expect(button.hasAttribute('data-shown')).toBe(false)
  })

  it('fills the ring with the scroll and hides it from assistive technology', () => {
    const button = setUp()
    const ring = () => Number(button.style.getPropertyValue('--l-progress'))
    expect(ring()).toBe(0)
    scrollTo((LENGTH - VIEW) / 2)
    expect(ring()).toBe(0.5)
    // A zoomed page can rest a fraction of a pixel short of its end.
    scrollTo(LENGTH - VIEW - 0.9)
    expect(ring()).toBe(1)
    const drawings = Array.from(button.querySelectorAll('svg'))
    expect(drawings).toHaveLength(2)
    expect(drawings.every((drawing) => drawing.getAttribute('aria-hidden') === 'true')).toBe(true)
  })

  it('hands the trip up to the smooth scroll where it runs, and moves focus to the top', () => {
    const native = vi.fn()
    vi.stubGlobal('scrollTo', native)
    const button = setUp()
    scrollTo(5000)
    const asked = vi.fn((event: Event) => event.preventDefault())
    const root = find('[data-landing]')
    root.addEventListener(TOP_EVENT, asked)
    fireEvent.click(button)
    expect(asked).toHaveBeenCalledTimes(1)
    expect(native).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(root)
  })

  it('scrolls natively without it, and jumps under reduced motion', () => {
    const native = vi.fn()
    vi.stubGlobal('scrollTo', native)
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const button = setUp()
    scrollTo(5000)
    fireEvent.click(button)
    expect(native).toHaveBeenLastCalledWith({ top: 0, behavior: 'smooth' })
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    fireEvent.click(button)
    expect(native).toHaveBeenLastCalledWith({ top: 0, behavior: 'instant' })
  })

  it('stays off the wordmark where the two would meet', () => {
    const button = setUp()
    const box = { offsetLeft: 328, offsetTop: 772, offsetWidth: 48 }
    for (const [name, value] of Object.entries(box)) Object.defineProperty(button, name, { value })
    const word = (left: number, right: number, top: number) => {
      find('[data-wordmark]').getBoundingClientRect = () => ({ left, right, top }) as DOMRect
      scrollTo(9000)
      return button.style.getPropertyValue('--l-lift')
    }
    expect(word(28, 358, 1200)).toBe('0px')
    expect(word(28, 358, 700)).toBe('132px')
    expect(word(28, 300, 700)).toBe('0px')
  })

  it('steps aside for a link or a control on a phone, and holds its place on desktop', () => {
    const button = setUp()
    const box = { offsetLeft: 328, offsetTop: 772, offsetWidth: 48 }
    for (const [name, value] of Object.entries(box)) Object.defineProperty(button, name, { value })
    const shownOver = (selector: string, top: number, width: number) => {
      vi.stubGlobal('innerWidth', width)
      const control = find(selector)
      control.getBoundingClientRect = () => ({ left: 28, right: 362, top, bottom: top + 64 }) as DOMRect
      scrollTo(6000)
      control.getBoundingClientRect = () => new DOMRect()
      return button.hasAttribute('data-shown')
    }
    for (const control of ['.l-step', '.l-faq-item button', '[data-close-sign-in]', '[data-footer] a']) {
      expect(shownOver(control, 780, 390)).toBe(false)
      expect(shownOver(control, 700, 390)).toBe(true)
      expect(shownOver(control, 780, 1440)).toBe(true)
    }
  })

  it('turns the pill from white to glass over 500 px, and back', () => {
    setUp()
    const layers = () => ['.l-pill-white', '.l-pill .l-glass'].map((layer) => Number(find(layer).style.opacity))
    const slide = (top: number) => {
      find('[data-compare]').getBoundingClientRect = () => ({ top }) as DOMRect
      scrollTo(2000)
      return layers()
    }
    expect(slide(VIEW + 200)).toEqual([1, 0])
    expect(slide(VIEW - 250)).toEqual([0.5, 1])
    expect(slide(VIEW - 500)).toEqual([0, 1])
    expect(slide(-3000)).toEqual([0, 1])
    expect(slide(VIEW - 250)).toEqual([0.5, 1])
    expect(slide(VIEW)).toEqual([1, 0])
  })

  it('knows when coral or a photo is under the glass', () => {
    const button = setUp()
    for (const value of ['coral', 'dark', 'light']) {
      ground(value)
      scrollTo(3000)
      expect(button.dataset.over).toBe(value)
      expect(find('.l-pill').dataset.over).toBe(value)
    }
  })
})

describe('landing motion', () => {
  it('stands finished without matchMedia', () => {
    vi.stubGlobal('matchMedia', undefined)
    renderLanding()
    expect(find('[data-landing]').hasAttribute('data-motion')).toBe(false)
    expect(find('[data-landing]').hasAttribute('data-opening')).toBe(false)
    expect(findAll('[data-card]')).toHaveLength(5)
    expect(start).not.toHaveBeenCalled()
  })

  it('starts motion only with permission', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const reduced = renderLanding()
    await vi.dynamicImportSettled()
    expect(find('[data-landing]').hasAttribute('data-motion')).toBe(false)
    expect(start).not.toHaveBeenCalled()
    reduced.unmount()
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    renderLanding()
    expect(find('[data-landing]').hasAttribute('data-motion')).toBe(true)
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1))
  })
})
