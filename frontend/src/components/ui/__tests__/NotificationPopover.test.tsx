import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { notificationStore } from '@/lib/notificationStore'

describe('NotificationPopover', () => {
  beforeEach(() => {
    window.localStorage.clear()
    notificationStore.clearAll()
  })

  it('names the icon-only buttons', async () => {
    notificationStore.push('Success', 'Proposal confirmed.')
    render(<NotificationPopover />)

    fireEvent.keyDown(screen.getByRole('button', { name: 'Notifications' }), { key: 'ArrowDown' })

    expect(await screen.findByRole('button', { name: 'Dismiss Success' })).toBeTruthy()
  })

  it('shows simulated time in the house date format', async () => {
    notificationStore.push('Success', 'Proposal confirmed.')
    render(<NotificationPopover />)

    fireEvent.keyDown(screen.getByRole('button', { name: 'Notifications' }), { key: 'ArrowDown' })

    // `simNow` pins the reference date; never the wall-clock US locale date.
    expect(await screen.findByText('18 Sep 2026')).toBeTruthy()
    expect(screen.queryByText(/\d{1,2}\/\d{1,2}\/\d{4}/)).toBeNull()
  })

  it('renders the panel in a portal outside the sidebar', async () => {
    notificationStore.push('Success', 'Proposal confirmed.')
    render(
      <div data-testid="sidebar">
        <NotificationPopover />
      </div>
    )

    fireEvent.keyDown(screen.getByRole('button', { name: 'Notifications' }), { key: 'ArrowDown' })

    const panel = await screen.findByRole('menu', { name: 'Notifications' })
    // Portalled to the body, so the content shell cannot cover it.
    expect(document.body.contains(panel)).toBe(true)
    expect(screen.getByTestId('sidebar').contains(panel)).toBe(false)
  })

  it('closes on Escape and returns focus to the bell', async () => {
    notificationStore.push('Success', 'Proposal confirmed.')
    render(<NotificationPopover />)
    const bell = screen.getByRole('button', { name: 'Notifications' })
    bell.focus()

    fireEvent.keyDown(bell, { key: 'ArrowDown' })
    const panel = await screen.findByRole('menu', { name: 'Notifications' })

    fireEvent.keyDown(panel, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('menu', { name: 'Notifications' })).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(bell))
  })
})
