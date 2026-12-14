import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { PersonaProvider, type Persona } from '@/lib/persona'
import { snapshot } from '@/pages/__tests__/mockSnapshot'
import { AddMenu } from '../AddMenu'

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: snapshot(), loading: false, error: null, refresh: vi.fn() })
}))

function LocationProbe() {
  const location = useLocation()
  return <p data-testid="location">{location.pathname + location.search}</p>
}

function renderMenu(persona: Persona, bookingId?: string) {
  render(
    <MemoryRouter initialEntries={['/chase']}>
      <PersonaProvider initialPersona={persona}>
        <AddMenu persona={persona} bookingId={bookingId}>
          <button type="button">Add</button>
        </AddMenu>
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </PersonaProvider>
    </MemoryRouter>
  )
  fireEvent.keyDown(screen.getByRole('button', { name: 'Add' }), { key: 'ArrowDown' })
  return screen.getByRole('menu', { name: 'Add' })
}

const labels = (menu: HTMLElement) =>
  within(menu)
    .getAllByRole('menuitem')
    .map((item) => item.textContent)
const location = () => screen.getByTestId('location').textContent

afterEach(() => window.localStorage.clear())

describe('AddMenu', () => {
  it('offers a Sales Admin all four ways in', () => {
    const menu = renderMenu('sales-admin')
    expect(labels(menu)).toEqual(['Paste A Message', 'Upload Document', 'New Booking', 'Import A Sheet'])
    expect(within(menu).getByRole('menuitem', { name: 'Upload Document' })).toBeTruthy()
  })

  it('leaves out the entries a Loan Admin may not use, rather than disabling them', () => {
    const menu = renderMenu('loan-admin')
    expect(labels(menu)).toEqual(['Paste A Message', 'Upload Document'])
    expect(within(menu).queryByRole('menuitem', { name: 'New Booking' })).toBeNull()
    expect(within(menu).queryByRole('menuitem', { name: 'Import A Sheet' })).toBeNull()
  })

  it('opens Type Bookings In for New Booking', () => {
    fireEvent.click(within(renderMenu('manager')).getByRole('menuitem', { name: 'New Booking' }))
    expect(location()).toBe('/import?tab=type')
  })

  it('opens the sheet upload for Import A Sheet', () => {
    fireEvent.click(within(renderMenu('manager')).getByRole('menuitem', { name: 'Import A Sheet' }))
    expect(location()).toBe('/import')
  })

  it('opens the Upload Document page', () => {
    fireEvent.click(within(renderMenu('sales-admin')).getByRole('menuitem', { name: 'Upload Document' }))
    expect(location()).toBe('/documents/upload')
  })

  it("with a booking in context, opens that booking's message form", () => {
    fireEvent.click(within(renderMenu('sales-admin', 'BK-9001')).getByRole('menuitem', { name: 'Paste A Message' }))
    expect(location()).toBe('/bookings/BK-9001?add=message')
  })

  it('without a booking, asks which booking first', () => {
    fireEvent.click(within(renderMenu('sales-admin')).getByRole('menuitem', { name: 'Paste A Message' }))
    const dialog = screen.getByRole('dialog', { name: 'Which Booking Is The Message About?' })
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'A-15-05' } })
    fireEvent.click(within(dialog).getByRole('button', { name: /A-15-05/ }))
    expect(location()).toBe('/bookings/BK-0040?add=message')
  })
})
