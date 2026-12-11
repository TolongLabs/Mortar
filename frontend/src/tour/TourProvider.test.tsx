import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonaProvider, usePersona, type Persona } from '@/lib/persona'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
import { TourProvider, useTour } from './TourProvider'
import { TOUR_STEPS } from './tourSteps'

const mocks = vi.hoisted(() => ({ snapshot: null as ReturnType<typeof buildSnapshot> | null }))

vi.mock('@/lib/data', () => ({ useSnapshot: () => ({ snapshot: mocks.snapshot }) }))

function Harness({ missingTargets = false }: { missingTargets?: boolean }) {
  const { start } = useTour()
  const { setPersona } = usePersona()
  const location = useLocation()
  const navigate = useNavigate()
  return (
    <>
      <output data-testid="location">{location.pathname}</output>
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
      <Routes>
        <Route
          path="*"
          element={
            <main>
              {!missingTargets ? (
                <>
                  <div data-tour="today-header">Overview header</div>
                  <div data-tour="today-card">Queue row</div>
                  <div data-tour="booking-holder">Booking holder</div>
                  <div data-tour="add-menu">Add</div>
                  <div data-tour="ask-mortar">Ask AI</div>
                  <div data-tour="case-status">Case status</div>
                  <div data-tour="case-message">Case message</div>
                  <div data-tour="legal-header">Legal header</div>
                  <div data-tour="legal-no-appointment">No appointment</div>
                  <div data-tour="legal-panel-load">Panel load</div>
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

describe('TourProvider', () => {
  beforeEach(() => {
    window.localStorage.clear()
    mocks.snapshot = buildSnapshot()
    Element.prototype.scrollIntoView = () => {}
  })

  it('starts for the active persona and progresses to a case resolved from the snapshot', async () => {
    renderTour('/bookings', 'loan-admin')
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    expect(screen.getByTestId('location').textContent).toBe('/chase')
    expect(progress().textContent).toContain('1 / 7')

    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(progress().textContent).toContain('2 / 7')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(screen.getByTestId('location').textContent).toBe('/bookings')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/bookings\/BK-\d{4}$/))
    const selectedId = screen.getByTestId('location').textContent?.split('/').at(-1)
    expect(mocks.snapshot?.bookings.some((booking) => booking.id === selectedId)).toBe(true)
    expect(progress().textContent).toContain('4 / 7')
  })

  it('restarts at the first step when the persona changes during a tour', async () => {
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    expect(progress().textContent).toContain('2 / 8')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/bookings\/BK-\d{4}$/))

    fireEvent.click(screen.getByRole('button', { name: 'Switch to Legal' }))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/chase'))
    expect(progress().textContent).toContain('1 / 6')
  })

  it('ends when navigation leaves the route requested by the current step', async () => {
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    fireEvent.click(screen.getByRole('button', { name: 'Leave tour route' }))
    await waitFor(() =>
      expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
    )
    expect(screen.getByTestId('location').textContent).toBe('/forecast')
  })

  it('does not consume tour keys from inputs or dialogs, but advances from the page', () => {
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    const input = screen.getByRole('textbox', { name: 'Dialog input' })
    fireEvent.keyDown(input, { key: 'ArrowRight' })
    expect(progress().textContent).toContain('1 / 8')
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(progress().textContent).toContain('1 / 8')

    fireEvent.keyDown(screen.getByRole('button', { name: 'Dialog button' }), { key: 'ArrowRight' })
    expect(progress().textContent).toContain('1 / 8')
    fireEvent.keyDown(document.body, { key: 'ArrowRight' })
    expect(progress().textContent).toContain('2 / 8')
  })

  it('keeps the caption available when a step has no matching target', () => {
    renderTour('/chase', 'sales-admin', true)
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    expect(screen.getByText(TOUR_STEPS['sales-admin'][0].caption)).toBeTruthy()
    expect(screen.getByRole('alert').className).toContain('bottom-5')
  })

  it('leaves the step bar hidden behind its bookmark tab and keeps keyboard navigation working', () => {
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    expect(screen.getByRole('button', { name: /Tour, Step 1 Of/ })).toBeTruthy()
    expect(progress().className).toContain('invisible')
    expect(document.activeElement).not.toBe(progress())

    const next = screen.getByRole('button', { name: 'Next' })
    next.focus()
    fireEvent.keyDown(next, { key: 'ArrowRight' })
    expect(progress().textContent).toContain('2 / 8')
    expect(document.activeElement).toBe(next)

    const back = screen.getByRole('button', { name: 'Back' })
    back.focus()
    fireEvent.keyDown(back, { key: 'ArrowLeft' })
    expect(progress().textContent).toContain('1 / 8')
    expect(document.activeElement).not.toBe(progress())

    fireEvent.keyDown(progress(), { key: 'Escape' })
    expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
  })

  it('offers a focusable Skip button that ends the tour on the current page', () => {
    renderTour()
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    screen.getByRole('button', { name: /Tour, Step 1 Of/ }).focus()
    const skip = screen.getByRole('button', { name: 'Skip' })
    skip.focus()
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
    expect(progress().textContent).toContain('1 / 6')
    expect(screen.getByText(TOUR_STEPS.manager[0].caption)).toBeTruthy()
  })

  it('finishes the loan tour at that persona’s home', async () => {
    renderTour('/bookings', 'loan-admin')
    fireEvent.click(screen.getByRole('button', { name: 'Start tour' }))
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/bookings\/BK-\d{4}$/))
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    fireEvent.click(screen.getByRole('button', { name: 'Finish' }))
    await waitFor(() =>
      expect(screen.queryByRole('navigation', { name: 'Walkthrough Progress', hidden: true })).toBeNull()
    )
    expect(screen.getByTestId('location').textContent).toBe('/chase')
  })
})
