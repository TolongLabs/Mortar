import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonaProvider, usePersona, type Persona } from '@/lib/persona'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
import { TourProvider, useTour } from './TourProvider'
import { TOUR_STEPS } from './tourSteps'
import { TourButton } from './TourButton'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

const mocks = vi.hoisted(() => ({ snapshot: null as ReturnType<typeof buildSnapshot> | null }))

vi.mock('@/lib/data', () => ({ useSnapshot: () => ({ snapshot: mocks.snapshot }) }))

vi.mock('@/components/ui/toastConfig', () => ({
  notify: { info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}))

import { notify } from '@/components/ui/toastConfig'

function Harness({ missingTargets = false }: { missingTargets?: boolean }) {
  const { start } = useTour()
  const { persona, profile, setPersona } = usePersona()
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <output data-testid="location">{location.pathname + location.search}</output>
      <output data-testid="persona">{persona}</output>
      <output data-testid="profile">{profile.id}</output>
      <button type="button" onClick={() => start()}>
        Start tour
      </button>
      <button type="button" onClick={() => start('manager')}>
        Start manager tour
      </button>
      <button type="button" onClick={() => setPersona('legal-admin')}>
        Switch to Legal
      </button>
      <button type="button" onClick={() => navigate('/forecast')}>
        Leave tour route
      </button>
      <button type="button" onClick={() => navigate(`${location.pathname}?tab=type`)}>
        Write page state
      </button>
      <Routes>
        <Route
          path="*"
          element={
            <main>
              {!missingTargets ? (
                <>
                  <div data-tour="today-card">Queue row</div>
                  <div data-tour="today-actions">Row actions</div>
                  <div data-tour="today-quick-view">Quick View</div>
                  <div data-tour="overview-suggested">Suggested</div>
                  <div data-tour="all-actions-filters">All Actions filters</div>
                  <div data-tour="all-actions-list">All Actions list</div>
                  <div data-tour="case-status">Next Step</div>
                  <div data-tour="case-message">Add Update</div>
                  <div data-tour="legal-no-appointment">No Appointment Yet</div>
                  <div data-tour="ask-mortar">Ask Mortar AI</div>
                </>
              ) : null}
            </main>
          }
        />
      </Routes>
      <div role="dialog" aria-label="Example dialog">
        <input aria-label="Dialog input" />
        <button type="button">Dialog button</button>
      </div>
    </>
  )
}

function ProfileWorkspace({ missingTargets }: { missingTargets: boolean }) {
  const { profile } = usePersona()
  return (
    <TourProvider key={profile.id}>
      <Harness missingTargets={missingTargets} />
    </TourProvider>
  )
}

function renderTour(path = '/chase', persona: Persona = 'sales-admin', missingTargets = false) {
  window.localStorage.setItem('mortar.persona', persona)
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <TourProvider>
          <Harness missingTargets={missingTargets} />
        </TourProvider>
      </PersonaProvider>
    </MemoryRouter>
  )
}

function progress() {
  return screen.getByRole('navigation', { name: 'Walkthrough Progress', hidden: true })
}

function next() {
  fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Next' }))
}

/** Index of the first step on a case page for this persona. */
function caseIndex(persona: Persona) {
  return TOUR_STEPS[persona].findIndex((step) => step.route.includes(':id'))
}

describe('TourProvider', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.mocked(notify.info).mockClear()
    mocks.snapshot = buildSnapshot()
    Element.prototype.scrollIntoView = () => {}
  })

  it('closes a blocking modal before starting and leaves the caption and Escape usable', async () => {
    render(
      <MemoryRouter initialEntries={['/chase']}>
        <PersonaProvider initialPersona="sales-admin">
          <TourProvider>
            <Dialog>
              <DialogTrigger>Find A Booking</DialogTrigger>
              <DialogContent onInteractOutside={(event) => event.preventDefault()}>
                <DialogTitle>Find A Booking</DialogTitle>
                <DialogDescription>Search for a booking.</DialogDescription>
              </DialogContent>
            </Dialog>
            <TourButton />
          </TourProvider>
        </PersonaProvider>
      </MemoryRouter>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Find A Booking' }))
    const bookingDialog = screen.getByRole('dialog', { name: 'Find A Booking' })
    expect(document.body.style.pointerEvents).toBe('none')
    fireEvent.click(screen.getByRole('button', { name: 'Take A Guided Tour', hidden: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Start Tour' }))
    const caption = await screen.findByRole('alert')
    expect(bookingDialog.isConnected).toBe(false)
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.body.style.pointerEvents).toBe('')
    expect(caption.className).toContain('pointer-events-auto')

    next()
    expect(progress().textContent).toContain(`2 / ${TOUR_STEPS['sales-admin'].length}`)
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Back' }))
    expect(progress().textContent).toContain(`1 / ${TOUR_STEPS['sales-admin'].length}`)
    fireEvent.keyDown(within(screen.getByRole('alert')).getByRole('button', { name: 'Next' }), { key: 'Escape' })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('skips the Review Reading step when no case in scope holds an unconfirmed reading', async () => {
    const snapshot = buildSnapshot()
    mocks.snapshot = { ...snapshot, events: snapshot.events.filter((event) => !event.messageId) }
    const total = TOUR_STEPS['sales-admin'].filter((step) => !step.needsReading).length
    expect(total).toBe(TOUR_STEPS['sales-admin'].length - 1)
    renderTour('/chase', 'sales-admin')
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    expect(progress().textContent).toContain(`1 / ${total}`)
  })

  it('starts for the active persona and progresses to a case resolved from the snapshot', async () => {
    const steps = TOUR_STEPS['loan-admin']
    renderTour('/bookings', 'loan-admin')
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    expect(screen.getByTestId('location').textContent).toBe('/chase')
    expect(progress().textContent).toContain(`1 / ${steps.length}`)

    next()
    expect(progress().textContent).toContain(`2 / ${steps.length}`)
    for (let i = 1; i < caseIndex('loan-admin'); i++) next()
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/bookings\/BK-\d{4}$/))
    const selectedId = screen.getByTestId('location').textContent?.split('/').at(-1)
    expect(mocks.snapshot?.bookings.some((booking) => booking.id === selectedId)).toBe(true)
    expect(progress().textContent).toContain(`${caseIndex('loan-admin') + 1} / ${steps.length}`)
  })

  it('restarts at the first step when the persona changes during a tour', async () => {
    const sales = TOUR_STEPS['sales-admin']
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    next()
    expect(progress().textContent).toContain(`2 / ${sales.length}`)
    for (let i = 1; i < caseIndex('sales-admin'); i++) next()
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/bookings\/BK-\d{4}$/))

    fireEvent.click(screen.getByRole('button', { name: 'Switch to Legal' }))
    const legal = TOUR_STEPS['legal-admin']
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe(legal[0].route))
    expect(progress().textContent).toContain(`1 / ${legal.length}`)
    expect(screen.getByText(legal[0].caption)).toBeTruthy()
  })

  it('ends when navigation leaves the route requested by the current step, with one toast', async () => {
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave tour route' }))
    await waitFor(() =>
      expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
    )
    expect(screen.getByTestId('location').textContent).toBe('/forecast')
    expect(notify.info).toHaveBeenCalledTimes(1)
    expect(notify.info).toHaveBeenCalledWith('Tour Ended. Take A Guided Tour To Start Again.')
  })

  it('keeps going when the page writes its own state to the query', async () => {
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    fireEvent.click(screen.getByRole('button', { name: 'Write page state' }))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toContain('?tab=type'))
    expect(screen.getByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeTruthy()
  })

  it('does not consume tour keys from inputs or dialogs, but advances from the page', () => {
    const total = TOUR_STEPS['sales-admin'].length
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    const input = screen.getByRole('textbox', { name: 'Dialog input' })
    fireEvent.keyDown(input, { key: 'ArrowRight' })
    expect(progress().textContent).toContain(`1 / ${total}`)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(progress().textContent).toContain(`1 / ${total}`)

    fireEvent.keyDown(screen.getByRole('button', { name: 'Dialog button' }), { key: 'ArrowRight' })
    expect(progress().textContent).toContain(`1 / ${total}`)
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(progress().textContent).toContain(`2 / ${total}`)
  })

  it('keeps the caption available when a step has no matching target', () => {
    renderTour('/chase', 'sales-admin', true)
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    expect(screen.getByText(TOUR_STEPS['sales-admin'][0].caption)).toBeTruthy()
    expect(parseFloat(screen.getByRole('alert').style.bottom)).toBeGreaterThanOrEqual(60)
  })

  it('leaves the step bar hidden behind its bookmark tab and keeps keyboard navigation working', () => {
    const total = TOUR_STEPS['sales-admin'].length
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    expect(screen.getByRole('button', { name: /Tour, Step 1 Of/ })).toBeTruthy()
    expect(progress().hasAttribute('inert')).toBe(true)
    expect(document.activeElement).not.toBe(progress())

    const next = within(screen.getByRole('alert')).getByRole('button', { name: 'Next' })
    next.focus()
    fireEvent.keyDown(next, { key: 'ArrowRight' })
    expect(progress().textContent).toContain(`2 / ${total}`)
    expect(document.activeElement).toBe(next)

    const back = within(screen.getByRole('alert')).getByRole('button', { name: 'Back' })
    back.focus()
    fireEvent.keyDown(back, { key: 'ArrowLeft' })
    expect(progress().textContent).toContain(`1 / ${total}`)
    expect(document.activeElement).not.toBe(progress())

    fireEvent.keyDown(progress(), { key: 'Escape' })
    expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
  })

  it('offers a focusable Skip button that ends the tour on the current page', () => {
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    const bookmark = screen.getByRole('button', { name: /Tour, Step 1 Of/ })
    act(() => bookmark.focus())
    const skip = screen.getByRole('button', { name: 'Skip' })
    act(() => skip.focus())
    expect(document.activeElement).toBe(skip)
    fireEvent.click(skip, { detail: 0 })
    expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
    expect(screen.getByTestId('location').textContent).toBe('/chase')
  })

  it('starts the chosen tour when switching profiles remounts the workspace', async () => {
    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <PersonaProvider initialPersona="sales-admin">
          <ProfileWorkspace missingTargets={false} />
        </PersonaProvider>
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Start manager tour' }))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/chase'))
    expect(progress().textContent).toContain(`1 / ${TOUR_STEPS.manager.length}`)
    expect(screen.getByText(TOUR_STEPS.manager[0].caption)).toBeTruthy()
  })

  it('restores the starting profile when a role-switched tour is skipped, with no toast', async () => {
    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <PersonaProvider initialPersona="sales-admin">
          <ProfileWorkspace missingTargets={false} />
        </PersonaProvider>
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Start manager tour' }))
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('manager'))
    expect(progress().textContent).toContain(`1 / ${TOUR_STEPS.manager.length}`)

    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('sales-nurul-aina'))
    expect(screen.getByTestId('persona').textContent).toBe('sales-admin')
    expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
    expect(notify.info).not.toHaveBeenCalled()
  })

  it('restores the starting profile on Escape after a role switch, with no toast', async () => {
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start manager tour' }))
    await waitFor(() => expect(screen.getByTestId('persona').textContent).toBe('manager'))
    await waitFor(() => expect(progress().textContent).toContain(`1 / ${TOUR_STEPS.manager.length}`))

    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('sales-nurul-aina'))
    expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
    expect(notify.info).not.toHaveBeenCalled()
  })

  it('restores the starting profile and shows one toast when a role-switched tour is left', async () => {
    render(
      <MemoryRouter initialEntries={['/bookings']}>
        <PersonaProvider initialPersona="sales-admin">
          <ProfileWorkspace missingTargets={false} />
        </PersonaProvider>
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Start manager tour' }))
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('manager'))

    fireEvent.click(screen.getByRole('button', { name: 'Leave tour route' }))
    await waitFor(() => expect(screen.getByTestId('profile').textContent).toBe('sales-nurul-aina'))
    expect(screen.getByTestId('location').textContent).toBe('/forecast')
    expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
    expect(notify.info).toHaveBeenCalledTimes(1)
    expect(notify.info).toHaveBeenCalledWith('Tour Ended. Take A Guided Tour To Start Again.')
  })

  it('finishes the loan tour at that persona home', async () => {
    const steps = TOUR_STEPS['loan-admin']
    renderTour('/bookings', 'loan-admin')
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    for (let i = 0; i < caseIndex('loan-admin'); i++) next()
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/bookings\/BK-\d{4}$/))
    for (let i = caseIndex('loan-admin'); i < steps.length - 1; i++) next()
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    await waitFor(() =>
      expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
    )
    expect(screen.getByTestId('location').textContent).toBe('/chase')
  })

  it('drops the search when the walk returns to a plain /chase step after /chase?view=all', async () => {
    const steps = TOUR_STEPS.manager
    const allIndex = steps.findIndex((step) => step.route === '/chase?view=all')
    expect(allIndex).toBeGreaterThan(0)
    expect(steps[allIndex - 1].route).toBe('/chase')
    renderTour('/chase?view=all', 'manager')
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/chase'))
    expect(progress().textContent).toContain(`1 / ${steps.length}`)

    for (let i = 0; i < allIndex; i++) next()
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/chase?view=all'))
    expect(progress().textContent).toContain(`${allIndex + 1} / ${steps.length}`)

    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Back' }))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/chase'))
    expect(progress().textContent).toContain(`${allIndex} / ${steps.length}`)
  })
})
