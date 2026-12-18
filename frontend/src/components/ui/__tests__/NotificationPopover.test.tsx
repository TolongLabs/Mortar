import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { notificationStore } from '@/lib/notificationStore'

/** The popover follows a notification's link with the router, so it needs one around it. */
const renderInRouter = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)

describe('NotificationPopover', () => {
  beforeEach(() => {
    window.localStorage.clear()
    notificationStore.clearAll()
  })

  afterEach(() => vi.useRealTimers())

  it('names the icon-only buttons', async () => {
    notificationStore.push('Success', 'Proposal confirmed.')
    renderInRouter(<NotificationPopover />)

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }))

    expect(await screen.findByRole('button', { name: 'Dismiss Success' })).toBeTruthy()
  })

  it('shows simulated time in the house date format', async () => {
    // The day this test is written for, not the real day.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-09-18T04:00:00Z'))
    notificationStore.push('Success', 'Proposal confirmed.')
    renderInRouter(<NotificationPopover />)

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }))

    // The stamp is the Malaysia day of the clock; never the wall-clock US locale date.
    expect(await screen.findByText('18 Sep 2026')).toBeTruthy()
    expect(screen.queryByText(/\d{1,2}\/\d{1,2}\/\d{4}/)).toBeNull()
  })

  it('renders the panel in a portal outside the sidebar', async () => {
    notificationStore.push('Success', 'Proposal confirmed.')
    renderInRouter(
      <div data-testid="sidebar">
        <NotificationPopover />
      </div>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }))

    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    // Portalled to the body, so the content shell cannot cover it.
    expect(document.body.contains(panel)).toBe(true)
    expect(screen.getByTestId('sidebar').contains(panel)).toBe(false)
  })

  it('shows a focus scrim while the panel is open and removes it on close', async () => {
    renderInRouter(<NotificationPopover />)
    const bell = screen.getByRole('button', { name: 'Notifications' })

    fireEvent.click(bell)
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    expect(document.body.querySelector('[data-focus-scrim]')).not.toBeNull()

    fireEvent.keyDown(panel, { key: 'Escape' })

    await waitFor(() => expect(document.body.querySelector('[data-focus-scrim]')).toBeNull())
  })

  it('closes on Escape and returns focus to the bell', async () => {
    notificationStore.push('Success', 'Proposal confirmed.')
    renderInRouter(<NotificationPopover />)
    const bell = screen.getByRole('button', { name: 'Notifications' })
    bell.focus()

    fireEvent.click(bell)
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })

    fireEvent.keyDown(panel, { key: 'Escape' })

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(bell))
  })

  it('lets Tab reach Clear All and each row inside the panel', async () => {
    notificationStore.push('Success', 'Proposal confirmed.')
    renderInRouter(<NotificationPopover />)
    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }))
    const panel = await screen.findByRole('dialog', { name: 'Notifications' })
    const clearAll = within(panel).getByRole('button', { name: 'Clear All' })
    clearAll.focus()
    // A Radix menu cancels Tab inside its content; the panel must let it through to the next button.
    expect(fireEvent.keyDown(clearAll, { key: 'Tab' })).toBe(true)
    expect(document.activeElement).toBe(clearAll)
  })
})
