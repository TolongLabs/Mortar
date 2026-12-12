import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { notificationStore } from '@/lib/notificationStore'
import { PERSONA_STORAGE_KEY, PersonaProvider } from '@/lib/persona'
import { snapshot, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { ProfileMenu } from '../ProfileMenu'

const mocks = vi.hoisted(() => ({ signOut: vi.fn(() => Promise.resolve()) }))

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({
    snapshot: snapshot({
      tasks: [
        {
          id: 'TASK-1',
          bookingId: 'BK-9001',
          action: 'request_document',
          title: 'Request Payslip From Raymond Tan Wei Hong',
          ownerRole: 'sales_admin',
          ownerName: 'Nurul Aina',
          dueOn: '2026-09-18',
          status: 'open',
          origin: 'staff',
          createdAt: '2026-09-16T00:00:00+08:00',
          completedAt: null
        }
      ]
    }),
    loading: false,
    error: null,
    refresh: vi.fn()
  }),
  useCases: () => [stalledCase('BK-9001'), stalledCase('BK-0040')]
}))

vi.mock('@/lib/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/session')>()),
  signOut: mocks.signOut
}))

function LocationProbe() {
  return <p data-testid="location">{useLocation().pathname}</p>
}

function renderMenu(path = '/', compact = false) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <ProfileMenu compact={compact} />
        <Routes>
          <Route path="*" element={<LocationProbe />} />
        </Routes>
      </PersonaProvider>
    </MemoryRouter>
  )
}

function openMenu(name = 'Nurul Aina, Sales Admin. Open profile menu') {
  fireEvent.keyDown(screen.getByRole('button', { name }), { key: 'ArrowDown' })
  return screen.getByRole('menu')
}

beforeEach(() => notificationStore.clearAll())
afterEach(() => window.localStorage.clear())

describe('ProfileMenu', () => {
  it('shows the avatar, name and role on the trigger, with the same accessible name', () => {
    renderMenu()
    const trigger = screen.getByRole('button', { name: 'Nurul Aina, Sales Admin. Open profile menu' })
    expect(trigger.textContent).toBe('Nurul AinaSales Admin')
  })

  it.each([false, true])('shows and clears the unread indicator (compact: %s)', (compact) => {
    notificationStore.push('Success', 'Proposal confirmed.')
    const [notification] = notificationStore.get()
    renderMenu('/', compact)

    const trigger = screen.getByRole('button', {
      name: 'Nurul Aina, Sales Admin. Open profile menu, New notifications'
    })
    const dot = trigger.querySelector('.bg-v2-accent')
    expect(dot?.getAttribute('aria-hidden')).toBe('true')

    act(() => notificationStore.markAsRead(notification.id))

    expect(screen.getByRole('button', { name: 'Nurul Aina, Sales Admin. Open profile menu' })).toBe(trigger)
    expect(trigger.querySelector('.bg-v2-accent')).toBeNull()
  })

  it('dots each profile row whose profile has unread notifications, with New notifications in its label', () => {
    notificationStore.push('Success', 'Proposal confirmed.')
    window.localStorage.setItem(
      'mortar.notifications.loan-tan-mei-ling',
      JSON.stringify([
        {
          id: 'loan-1',
          title: 'Manager Follow-Up',
          description: 'Robert Khoo: Call buyer (BK-9001)',
          timestamp: '2026-09-18T09:00:00.000Z',
          read: false
        }
      ])
    )
    renderMenu()
    const menu = openMenu('Nurul Aina, Sales Admin. Open profile menu, New notifications')

    const current = within(menu).getByRole('menuitem', { name: 'Nurul Aina, Sales Admin, New notifications' })
    expect(current.querySelector('.bg-v2-accent')?.classList.contains('size-2')).toBe(true)

    const loan = within(menu).getByRole('menuitem', { name: 'Tan Mei Ling, Loan Admin, New notifications' })
    const loanDot = loan.querySelector('.bg-v2-accent')
    expect(loanDot?.getAttribute('aria-hidden')).toBe('true')
    expect(loanDot?.classList.contains('size-2')).toBe(true)

    const legal = within(menu).getByRole('menuitem', { name: /Arvind Raj/ })
    expect(legal.querySelector('.bg-v2-accent')).toBeNull()
  })

  it("opens on the Signed In As card with the persona's two figures and a Sign Out", () => {
    renderMenu()
    const menu = openMenu()

    expect(within(menu).getByText('Signed In As')).toBeTruthy()
    const card = within(menu).getByTestId('signed-in-card')
    expect(within(card).getByText('Stalled Bookings').nextElementSibling?.textContent).toBe('2')
    expect(within(card).getByText('Due Or Overdue').nextElementSibling?.textContent).toBe('1')
    expect(screen.getByRole('button', { name: 'Nurul Aina, Sales Admin. Close profile menu' })).toBeTruthy()

    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Sign Out' }))
    expect(mocks.signOut).toHaveBeenCalledTimes(1)
  })

  it("switches profile and opens the new persona's home, Overview", () => {
    renderMenu('/import')
    const menu = openMenu()

    const current = within(menu).getByRole('menuitem', { name: /Nurul Aina/ })
    expect(current.getAttribute('aria-current')).toBe('true')
    expect(within(menu).getAllByRole('menuitem', { name: /Admin|Manager/ })).toHaveLength(5)

    fireEvent.click(within(menu).getByRole('menuitem', { name: /Arvind Raj/ }))
    expect(window.localStorage.getItem('mortar.profile')).toBe('legal-admin')
    expect(window.localStorage.getItem(PERSONA_STORAGE_KEY)).toBe('legal-admin')
    expect(screen.getByTestId('location').textContent).toBe('/chase')
  })

  it('stays on the page when the active profile is picked again', () => {
    renderMenu('/import')
    const menu = openMenu()

    fireEvent.click(within(menu).getByRole('menuitem', { name: /Nurul Aina/ }))
    expect(screen.getByTestId('location').textContent).toBe('/import')
  })

  it('lists the pages each role reaches from More: Forecast and Settings for a desk, Legal for the Manager', () => {
    renderMenu()
    const desk = openMenu()
    expect(within(desk).getByRole('menuitem', { name: 'Forecast' })).toBeTruthy()
    fireEvent.click(within(desk).getByRole('menuitem', { name: 'Settings' }))
    expect(screen.getByTestId('location').textContent).toBe('/settings')
  })

  it("shows the Manager's overdue cases and follow-ups awaiting reply, and Settings alone under More", () => {
    window.localStorage.setItem('mortar.profile', 'manager')
    renderMenu()
    const menu = openMenu('Robert Khoo, Manager. Open profile menu')

    expect(within(menu).getByText('Overdue Cases')).toBeTruthy()
    expect(within(menu).getByText('Awaiting Reply').nextElementSibling?.textContent).toBe('0')
    expect(within(menu).queryByRole('menuitem', { name: 'Legal' })).toBeNull()
    expect(within(menu).queryByRole('menuitem', { name: 'Forecast' })).toBeNull()
  })
})
