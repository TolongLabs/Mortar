import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { NotificationPopover } from '@/components/ui/NotificationPopover'
import { notificationStore } from '@/lib/notificationStore'

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function mount() {
  return render(
    <MemoryRouter initialEntries={['/chase']}>
      <NotificationPopover />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  )
}
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Notifications' }))
const where = () => screen.getByTestId('where').textContent

describe('NotificationPopover links (#633)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    notificationStore.clearAll()
  })

  it('a click on a linked notification marks it read, closes the panel and opens the path', async () => {
    notificationStore.push('Success', 'Task added for Tan Mei Ling.', '/bookings/BK-1')
    mount()
    open()
    fireEvent.click(await screen.findByRole('button', { name: /Task added for Tan Mei Ling/ }))

    await waitFor(() => expect(where()).toBe('/bookings/BK-1'))
    expect(notificationStore.get()[0].read).toBe(true)
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull())
  })

  it('a notification without a link is plain text, not a button, and is read once the panel opens', async () => {
    notificationStore.push('Success', 'Saved.')
    mount()
    open()
    expect(await screen.findByText('Saved.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Saved\./ })).toBeNull()
    expect(notificationStore.get()[0].read).toBe(true)
    expect(where()).toBe('/chase')
  })

  it('shows a tampered stored link, or one with a control character, as plain text and never follows it', async () => {
    const entry = (id: string, description: string, href: string) => ({
      id,
      title: 'Success',
      description,
      timestamp: '2026-09-18T10:00:00',
      read: false,
      href
    })
    window.localStorage.setItem(
      'mortar.notifications.tamper',
      JSON.stringify([
        entry('x', 'Odd.', 'https://evil.example/x'),
        entry('c', 'Ctrl.', '/bookings/1\n'),
        entry('z', 'Nul.', '/a\u0000b')
      ])
    )
    notificationStore.setProfile('tamper')
    mount()
    open()
    expect(await screen.findByText('Odd.')).toBeTruthy()
    for (const text of [/Odd\./, /Ctrl\./, /Nul\./]) expect(screen.queryByRole('button', { name: text })).toBeNull()
    expect(where()).toBe('/chase')
    notificationStore.setProfile('sales-nurul-aina')
  })

  it('a click on the notification for the case already open closes the panel and stays there', async () => {
    notificationStore.push('Success', 'Message added.', '/chase')
    mount()
    open()
    fireEvent.click(await screen.findByRole('button', { name: /Message added/ }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Notifications' })).toBeNull())
    expect(where()).toBe('/chase')
  })

  it('keeps the row a real button so Enter follows the link, and keeps Dismiss and Clear All', async () => {
    notificationStore.push('Success', 'Task added.', '/bookings/BK-2')
    mount()
    open()
    const row = await screen.findByRole('button', { name: /Task added\./ })
    expect(row.tagName).toBe('BUTTON')
    expect(screen.getByRole('button', { name: 'Dismiss Success' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Clear All' })).toBeTruthy()
  })

  it('dismissing a linked notification does not navigate', async () => {
    notificationStore.push('Success', 'Task added.', '/bookings/BK-2')
    mount()
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss Success' }))
    expect(notificationStore.get()).toHaveLength(0)
    expect(where()).toBe('/chase')
  })
})
