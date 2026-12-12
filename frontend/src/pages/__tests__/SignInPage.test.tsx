import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { PERSONA_STORAGE_KEY, PersonaProvider } from '@/lib/persona'
import { SignInPage } from '@/pages/SignInPage'

function LocationEcho() {
  return <div data-testid="location">{useLocation().pathname}</div>
}

function renderSignIn() {
  return render(
    <MemoryRouter initialEntries={['/sign-in']}>
      <PersonaProvider>
        <Routes>
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="*" element={<LocationEcho />} />
        </Routes>
      </PersonaProvider>
    </MemoryRouter>
  )
}

describe('SignInPage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('offers five desks named by person and role', () => {
    renderSignIn()
    const group = screen.getByRole('radiogroup', { name: 'Choose A Desk' })
    expect(group.querySelectorAll('[role=radio]')).toHaveLength(5)
    expect(screen.getByRole('radio', { name: 'Nurul Aina Sales Admin' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Farah Izzati Sales Admin' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Tan Mei Ling Loan Admin' })).toBeTruthy()
    expect(
      screen.getByRole('radio', { name: 'Arvind Raj Legal Admin', description: 'Gets the SPA signed.' })
    ).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Robert Khoo Manager' })).toBeTruthy()
  })

  it('preselects the stored profile', () => {
    localStorage.setItem('mortar.profile', 'legal-admin')
    renderSignIn()
    expect(screen.getByRole('radio', { checked: true }).textContent).toContain('Arvind Raj')
    expect(screen.getByRole('button').textContent).toBe('Continue As Arvind Raj')
  })

  it('signs in as the chosen profile and navigates to its home', () => {
    renderSignIn()
    fireEvent.click(screen.getByRole('radio', { name: /Arvind Raj/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue As Arvind Raj' }))
    expect(window.localStorage.getItem(PERSONA_STORAGE_KEY)).toBe('legal-admin')
    expect(window.localStorage.getItem('mortar.profile')).toBe('legal-admin')
    expect(screen.getByTestId('location').textContent).toBe('/chase')
  })

  it('signs in as the selected profile, not the one the pointer is resting on', () => {
    renderSignIn()
    fireEvent.click(screen.getByRole('radio', { name: /Arvind Raj/ }))
    fireEvent.mouseEnter(screen.getByRole('radio', { name: /Robert Khoo/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue As Arvind Raj' }))
    expect(window.localStorage.getItem('mortar.profile')).toBe('legal-admin')
  })

  it('preserves the selected sales identity instead of using the first sales profile', () => {
    renderSignIn()
    fireEvent.click(screen.getByRole('radio', { name: /Farah Izzati/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Continue As Farah Izzati' }))
    expect(window.localStorage.getItem('mortar.profile')).toBe('sales-farah-izzati')
    expect(screen.getByTestId('location').textContent).toBe('/chase')
  })

  it('updates the continue button and access scope', () => {
    renderSignIn()
    expect(screen.getByRole('button').textContent).toBe('Continue As Nurul Aina')
    fireEvent.click(screen.getByRole('radio', { name: /Robert Khoo/ }))
    expect(screen.getByRole('button').textContent).toBe('Continue As Robert Khoo')
    expect(screen.getByRole('radiogroup', { description: 'Access to all cases.' })).toBeTruthy()
  })

  it('asks for no credentials and has no disabled action', () => {
    const { container } = renderSignIn()
    expect(screen.queryByLabelText('Email')).toBeNull()
    expect(container.querySelector('input[type=password]')).toBeNull()
    expect(container.querySelector('button:disabled')).toBeNull()
  })

  it('hides the decorative tower pane from assistive technology', () => {
    const { container } = renderSignIn()
    expect(container.querySelector('aside[aria-hidden=true] [data-tower]')).toBeTruthy()
  })

  it('selects the desk that takes keyboard focus, so arrow keys choose as they move', () => {
    renderSignIn()
    const arvind = screen.getByRole('radio', { name: 'Arvind Raj Legal Admin' })
    fireEvent.focus(arvind)
    expect(arvind.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('button', { name: 'Continue As Arvind Raj' })).toBeTruthy()
  })

  it('links back home', () => {
    renderSignIn()
    expect(screen.getByRole('link', { name: 'Mortar home' }).getAttribute('href')).toBe('/')
  })
})
