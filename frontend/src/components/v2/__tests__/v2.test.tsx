import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ThemeProvider } from '@/hooks/useTheme'
import { HeroCard } from '../HeroCard'
import { KpiStrip, StatusPill, SuggestionCard, WidgetCard } from '../Card'
import { ChartTip } from '../ChartTip'

vi.hoisted(() => {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {}
    }) as unknown as MediaQueryList
})

const wrap = (ui: React.ReactNode) =>
  render(
    <MemoryRouter>
      <ThemeProvider>{ui}</ThemeProvider>
    </MemoryRouter>
  )

describe('HeroCard', () => {
  it('shows the title, at most three stats and the Accent action, on the page hero image', () => {
    const { container } = wrap(
      <HeroCard
        image="overview"
        numeral="01"
        meta="Good morning, Nurul."
        title="Overview"
        stats={[
          { value: 21, label: 'stalled' },
          { value: 1, label: 'due or overdue' },
          { value: 20, label: 'actions' },
          { value: 9, label: 'extra' }
        ]}
        action={{ label: 'Open My Queue', to: '/chase' }}
      />
    )
    expect(screen.getByRole('heading', { level: 1, name: 'Overview' })).toBeTruthy()
    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['21', '1', '20'])
    expect(screen.getByRole('link', { name: 'Open My Queue' }).getAttribute('href')).toBe('/chase')
    expect(container.querySelector('img')!.getAttribute('src')).toBe('/heroes/overview.webp')
    expect(screen.getByText('Good morning, Nurul.')).toBeTruthy()
  })
})

describe('HeroCard action arrow', () => {
  it('draws the arrow on an action that moves to another page and none on one that acts in place', () => {
    render(
      <MemoryRouter>
        <HeroCard image="overview" numeral="01" title="One" action={{ label: 'Open Bookings', to: '/bookings' }} />
        <HeroCard
          image="forecast"
          numeral="02"
          title="Two"
          action={{ label: 'Copy Weekly Summary', onClick: () => {} }}
        />
      </MemoryRouter>
    )
    expect(screen.getByRole('link', { name: 'Open Bookings' }).querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Copy Weekly Summary' }).querySelector('svg')).toBeNull()
  })
})

describe('HeroCard numeral', () => {
  it.each([
    ['03', '03'],
    ['00', null]
  ])('shows a sidebar page its numeral, and a page outside the sidebar none: %s', (numeral, shown) => {
    wrap(<HeroCard image="forecast" numeral={numeral} meta="Meta" title="Forecast" />)
    const row = screen.getByText('Meta').parentElement!
    expect(row.querySelector('[aria-hidden="true"]')?.textContent ?? null).toBe(shown)
    expect(row.textContent).toBe(`${shown ?? ''}Meta`)
  })
})

describe('HeroCard sticky bar', () => {
  it.each([
    ['03', 'Forecast03'],
    ['00', 'Forecast']
  ])('numbers a page in the sidebar, and no other: %s', (numeral, text) => {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(private callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {}
        observe() {
          this.callback([{ isIntersecting: false, boundingClientRect: { top: -300 } as DOMRect, rootBounds: null }])
        }
        disconnect() {}
      }
    )
    wrap(<HeroCard image="forecast" numeral={numeral} title="Forecast" />)
    expect(document.querySelector('[data-hero-sticky]')!.textContent).toBe(text)
    vi.unstubAllGlobals()
  })

  it('shows the frosted bar with the title and action once the card has scrolled out, and hides it on the way back', async () => {
    let report: (entry: Partial<IntersectionObserverEntry>) => void = () => {}
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
          report = (entry) => callback([entry])
        }
        observe() {}
        disconnect() {}
      }
    )
    wrap(
      <HeroCard
        image="forecast"
        numeral="03"
        title="Forecast"
        stickyMeta="Aster Heights"
        action={{ label: 'Copy', onClick: () => {} }}
      />
    )
    expect(document.querySelector('[data-hero-sticky]')).toBeNull()
    act(() =>
      report({ isIntersecting: false, boundingClientRect: { top: -300 } as DOMRect, rootBounds: { top: 0 } as DOMRect })
    )
    const bar = document.querySelector('[data-hero-sticky]')!
    expect(within(bar as HTMLElement).getByText('Aster Heights')).toBeTruthy()
    expect(within(bar as HTMLElement).getByRole('button', { name: 'Copy' })).toBeTruthy()
    act(() =>
      report({ isIntersecting: true, boundingClientRect: { top: 10 } as DOMRect, rootBounds: { top: 0 } as DOMRect })
    )
    await vi.waitFor(() => expect(document.querySelector('[data-hero-sticky]')).toBeNull())
    vi.unstubAllGlobals()
  })
})

describe('v2 cards', () => {
  it('titles a Widget Card and shows its meta chip', () => {
    wrap(
      <WidgetCard title="My Queue" meta="4">
        <p>rows</p>
      </WidgetCard>
    )
    const card = screen.getByRole('heading', { name: 'My Queue' }).closest('section')!
    expect(within(card).getByText('4')).toBeTruthy()
    expect(within(card).getByText('rows')).toBeTruthy()
  })

  it('pairs each KPI figure with its label', () => {
    wrap(
      <KpiStrip
        cells={[
          { label: 'Stalled Bookings', value: 21 },
          { label: 'Stalled Value', value: 'RM 11.8m' }
        ]}
      />
    )
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual(['Stalled Bookings', 'Stalled Value'])
    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['21', 'RM 11.8m'])
  })

  it('never shows a status colour without its word', () => {
    wrap(<StatusPill tone="danger">Overdue 28 Days</StatusPill>)
    expect(screen.getByText('Overdue 28 Days').className).toContain('bg-v2-danger-bg')
  })

  it('labels a suggestion as Mortar AI Suggests', () => {
    wrap(<SuggestionCard suggestion="Ask Raymond for payslips." reason="From 1 reading on BK-9001" />)
    expect(screen.getByText('Mortar AI Suggests')).toBeTruthy()
    expect(screen.getByText('Ask Raymond for payslips.').className).toContain('v2-body')
  })
})

describe('ChartTip', () => {
  it('names the figure when the pointer rests on a chart mark', async () => {
    render(
      <ChartTip tip="Loan Submitted: 3.4 expected to sign">
        <div data-testid="bar" />
      </ChartTip>
    )
    expect(screen.queryByRole('tooltip')).toBeNull()
    fireEvent.pointerMove(screen.getByTestId('bar'), { pointerType: 'mouse' })
    expect((await screen.findByRole('tooltip')).textContent).toBe('Loan Submitted: 3.4 expected to sign')
  })
})
