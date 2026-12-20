import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SEED, REFERENCE_DATE, STORIES, forecastInsights, generate } from '@mortar/core'
import { ForecastReports } from '../ForecastReports'

vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))

const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
const dataset = {
  bookings: [...generated.bookings, ...STORIES.map((story) => story.booking)],
  applications: [...generated.applications, ...STORIES.flatMap((story) => story.applications)],
  events: [...generated.events, ...STORIES.flatMap((story) => story.events)]
}
const insights = forecastInsights(dataset, REFERENCE_DATE)

function NavigationProbe() {
  const { search, pathname } = useLocation()
  const action = useNavigationType()
  const navigate = useNavigate()
  return (
    <>
      <p>
        {pathname}
        {search}
      </p>
      <p>Navigation {action}</p>
      <button type="button" onClick={() => navigate(-1)}>
        Back
      </button>
    </>
  )
}

function renderWorkspace(query = '', reportInsights = insights) {
  return render(
    <MemoryRouter initialEntries={['/previous', `/forecast${query}`]}>
      <ForecastReports insights={reportInsights} dataset={dataset} />
      <NavigationProbe />
    </MemoryRouter>
  )
}

function railButton(title: string) {
  return within(screen.getByRole('navigation', { name: 'Reports' })).getByRole('button', { name: new RegExp(title) })
}

function pane(title: string) {
  return screen.getByRole('region', { name: title })
}

function method(title: string) {
  return within(pane(title)).getByRole('button', { name: 'How This Is Counted' })
}

function mockViewport({ desktop, short }: { desktop: boolean; short: boolean }) {
  const height = new EventTarget()
  const width = new EventTarget()
  let shortWindow = short
  let desktopWindow = desktop
  vi.stubGlobal('matchMedia', (query: string) => {
    const checkHeight = query === '(max-height: 899px)'
    const target = checkHeight ? height : width
    return {
      get matches() {
        return checkHeight ? shortWindow : desktopWindow
      },
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target)
    }
  })
  return {
    setShort(next: boolean) {
      shortWindow = next
      height.dispatchEvent(new Event('change'))
    },
    setDesktop(next: boolean) {
      desktopWindow = next
      width.dispatchEvent(new Event('change'))
    }
  }
}

function mockTableResize() {
  const observed = new Map<Element, ResizeObserverCallback>()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly update: ResizeObserverCallback) {}

      observe(element: Element) {
        observed.set(element, this.update)
      }

      disconnect() {
        for (const [element, update] of observed) {
          if (update === this.update) observed.delete(element)
        }
      }
    }
  )
  return {
    resize(height: number, scrollbarHeight = 0) {
      const table = screen.getByRole('table') as HTMLTableElement
      const scroller = table.parentElement!
      const card = scroller.parentElement!
      const space = card.parentElement!
      const sizes: [HTMLElement, Partial<Pick<HTMLElement, 'clientHeight' | 'offsetHeight'>>][] = [
        [space, { clientHeight: height }],
        [card, { offsetHeight: 307, clientHeight: 305 }],
        [table.tHead!, { offsetHeight: 36 }],
        [scroller, { offsetHeight: 256, clientHeight: 256 - scrollbarHeight }]
      ]
      for (const [element, size] of sizes) {
        for (const [key, value] of Object.entries(size)) {
          Object.defineProperty(element, key, { value, configurable: true })
        }
      }
      for (const [target, update] of observed) {
        const rect = new DOMRect(0, 0, 480, height)
        update(
          [
            {
              target,
              contentRect: rect,
              borderBoxSize: [],
              contentBoxSize: [],
              devicePixelContentBoxSize: []
            }
          ],
          { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() }
        )
      }
    }
  }
}

describe('Forecast workspace', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('starts at Signing Outlook with a single selected rail button', () => {
    renderWorkspace()
    expect(pane('Signing Outlook')).toBeTruthy()
    expect(railButton('Signing Outlook').getAttribute('aria-current')).toBe('true')
    expect(railButton('Approved, Awaiting SPA').hasAttribute('aria-current')).toBe(false)
    expect(screen.getByText('/forecast')).toBeTruthy()
  })

  it('opens a direct report link on its own report', () => {
    renderWorkspace('?report=waiting')
    expect(pane('Where Bookings Are Waiting')).toBeTruthy()
    expect(railButton('Where Bookings Are Waiting').getAttribute('aria-current')).toBe('true')
    expect(screen.queryByRole('region', { name: 'Signing Outlook' })).toBeNull()
    expect(within(pane('Where Bookings Are Waiting')).getByText('Unsigned Bookings')).toBeTruthy()
  })

  it('preserves other search parameters and replaces the history entry', () => {
    renderWorkspace('?keep=yes')
    fireEvent.click(railButton('Lost Bookings'))
    expect(screen.getByText('/forecast?keep=yes&report=lost')).toBeTruthy()
    expect(screen.getByText('Navigation REPLACE')).toBeTruthy()
    expect(pane('Lost Bookings')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('/previous')).toBeTruthy()
  })

  it('moves focus and report selection down the rail', () => {
    renderWorkspace()
    const signing = railButton('Signing Outlook')
    signing.focus()
    fireEvent.keyDown(signing, { key: 'ArrowDown' })
    const approved = railButton('Approved, Awaiting SPA')
    expect(document.activeElement).toBe(approved)
    expect(approved.getAttribute('aria-current')).toBe('true')
    expect(screen.getByText('/forecast?report=approved')).toBeTruthy()
    expect(pane('Approved, Awaiting SPA')).toBeTruthy()
  })

  it('wraps up from the first report and down from the last', () => {
    renderWorkspace()
    fireEvent.keyDown(railButton('Signing Outlook'), { key: 'ArrowUp' })
    const lost = railButton('Lost Bookings')
    expect(document.activeElement).toBe(lost)
    expect(pane('Lost Bookings')).toBeTruthy()
    fireEvent.keyDown(lost, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(railButton('Signing Outlook'))
    expect(pane('Signing Outlook')).toBeTruthy()
  })

  it('leaves the selection alone for modified arrows', () => {
    renderWorkspace('?report=conversion')
    const conversion = railButton('Conversion And Turnaround')
    conversion.focus()
    fireEvent.keyDown(conversion, { key: 'ArrowUp', ctrlKey: true })
    expect(document.activeElement).toBe(conversion)
    expect(conversion.getAttribute('aria-current')).toBe('true')
    expect(screen.getByText('/forecast?report=conversion')).toBeTruthy()
  })

  it('shows only the final report after several fast selections', () => {
    renderWorkspace()
    fireEvent.click(railButton('Lost Bookings'))
    fireEvent.click(railButton('Conversion And Turnaround'))
    fireEvent.click(railButton('Approved, Awaiting SPA'))
    expect(pane('Approved, Awaiting SPA')).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Lost Bookings' })).toBeNull()
    expect(screen.queryByRole('region', { name: 'Conversion And Turnaround' })).toBeNull()
    expect(screen.getByText('/forecast?report=approved')).toBeTruthy()
  })

  it('resets the bookings tab when returning from another report', () => {
    renderWorkspace()
    const outlook = within(pane('Signing Outlook'))
    const appointments = outlook.getByRole('tab', { name: /Sent For Signing/ })
    fireEvent.mouseDown(appointments)
    expect(appointments.getAttribute('aria-selected')).toBe('true')
    expect(outlook.getByRole('columnheader', { name: 'Assigned To' })).toBeTruthy()
    fireEvent.click(railButton('Lost Bookings'))
    fireEvent.click(railButton('Signing Outlook'))
    const reopened = within(pane('Signing Outlook'))
    expect(reopened.getByRole('tab', { name: /Bookings/ }).getAttribute('aria-selected')).toBe('true')
    expect(reopened.getByRole('columnheader', { name: 'Signing Chance' })).toBeTruthy()
  })

  it('opens and closes the method without changing report selection', () => {
    renderWorkspace()
    const trigger = method('Signing Outlook')
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(within(screen.getByRole('dialog')).getByText(/History sample:/)).toBeTruthy()
    fireEvent.click(trigger)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(railButton('Signing Outlook').getAttribute('aria-current')).toBe('true')
  })

  it('closes the previous report method when selecting a new report', () => {
    renderWorkspace('?report=lost')
    fireEvent.click(method('Lost Bookings'))
    expect(within(screen.getByRole('dialog')).getByText(/confirmed events/i)).toBeTruthy()
    fireEvent.click(railButton('Approved, Awaiting SPA'))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(method('Approved, Awaiting SPA'))
    expect(within(screen.getByRole('dialog')).getByText(/legal readiness/i)).toBeTruthy()
    expect(screen.queryByText(/Causes use confirmed events/i)).toBeNull()
  })

  it('moves the last chart into the method in a short window', () => {
    const viewport = mockViewport({ desktop: true, short: true })
    renderWorkspace()
    const heading = { name: 'Last Check, 19 Aug' }
    expect(screen.queryByRole('heading', heading)).toBeNull()
    expect(screen.getByRole('heading', { name: 'By Day-30 Deadline Week' })).toBeTruthy()
    fireEvent.click(method('Signing Outlook'))
    const popover = within(screen.getByRole('dialog'))
    expect(popover.getByRole('heading', heading)).toBeTruthy()
    expect(popover.getByText('Signed By Day 30')).toBeTruthy()
    act(() => viewport.setShort(false))
    expect(popover.queryByRole('heading', heading)).toBeNull()
    expect(within(pane('Signing Outlook')).getByRole('heading', heading)).toBeTruthy()
  })

  it('fits rows within the desktop table space and clamps the last page when it grows', () => {
    mockViewport({ desktop: true, short: false })
    const observer = mockTableResize()
    renderWorkspace()
    act(() => observer.resize(327))
    const outlook = within(pane('Signing Outlook'))
    expect(outlook.getByText('Showing 1 To 5 Of 50')).toBeTruthy()
    expect(outlook.getAllByRole('row')).toHaveLength(6)
    for (let page = 1; page < 10; page++) fireEvent.click(outlook.getByRole('button', { name: 'Next Page' }))
    expect(outlook.getByText('Showing 46 To 50 Of 50')).toBeTruthy()
    act(() => observer.resize(490, 15))
    expect(outlook.getByText('Showing 49 To 50 Of 50')).toBeTruthy()
    expect(outlook.getByRole('button', { name: 'Next Page' })).toHaveProperty('disabled', true)
  })

  it('keeps at least three rows in a short table and caps tall tables at 15', () => {
    mockViewport({ desktop: true, short: true })
    const observer = mockTableResize()
    renderWorkspace()
    const outlook = within(pane('Signing Outlook'))
    act(() => observer.resize(150))
    expect(outlook.getByText('Showing 1 To 3 Of 50')).toBeTruthy()
    expect(outlook.getAllByRole('row')).toHaveLength(4)
    act(() => observer.resize(1000))
    expect(outlook.getByText('Showing 1 To 15 Of 50')).toBeTruthy()
    expect(outlook.getAllByRole('row')).toHaveLength(16)
  })

  it('keeps the mobile page size at 15 even when the desktop observer reported less', () => {
    const viewport = mockViewport({ desktop: true, short: true })
    const observer = mockTableResize()
    renderWorkspace()
    const outlook = within(pane('Signing Outlook'))
    act(() => observer.resize(327))
    expect(outlook.getByText('Showing 1 To 5 Of 50')).toBeTruthy()
    act(() => viewport.setDesktop(false))
    expect(outlook.getByText('Showing 1 To 15 Of 50')).toBeTruthy()
    expect(outlook.getAllByRole('row')).toHaveLength(16)
  })

  it('keeps 15 rows as the size when the browser cannot observe height', () => {
    mockViewport({ desktop: true, short: false })
    vi.stubGlobal('ResizeObserver', undefined)
    renderWorkspace()
    const outlook = within(pane('Signing Outlook'))
    expect(outlook.getByText('Showing 1 To 15 Of 50')).toBeTruthy()
    expect(outlook.getAllByRole('row')).toHaveLength(16)
    expect(outlook.getByRole('button', { name: 'Next Page' })).toHaveProperty('disabled', false)
  })
})
