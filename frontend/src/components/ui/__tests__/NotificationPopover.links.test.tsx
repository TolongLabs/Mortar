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

  it('a notification without a link only marks it read: no navigation, the panel stays open', async () => {
    notificationStore.push('Success', 'Saved.')
    mount()
    open()
    fireEvent.click(await screen.findByRole('button', { name: /Saved\./ }))

    await waitFor(() => expect(notificationStore.get()[0].read).toBe(true))
    expect(where()).toBe('/chase')
    expect(screen.getByRole('dialog', { name: 'Notifications' })).toBeTruthy()
  })

  it('does not follow a tampered stored link that is not an app path', async () => {
    window.localStorage.setItem(
      'mortar.notifications.tamper',
      JSON.stringify([
        {
          id: 'x',
          title: 'Success',
          description: 'Odd.',
          timestamp: '2026-09-18T10:00:00',
          read: false,
          href: 'https://evil.example/x'
        }
      ])
    )
    notificationStore.setProfile('tamper')
    mount()
    open()
    fireEvent.click(await screen.findByRole('button', { name: /Odd\./ }))

    await waitFor(() => expect(notificationStore.get()[0].read).toBe(true))
    expect(where()).toBe('/chase')
    notificationStore.setProfile('sales-nurul-aina')
  })

  it('does not follow a stored link that holds a control character', async () => {
    window.localStorage.setItem(
      'mortar.notifications.control',
      JSON.stringify([
        {
          id: 'c',
          title: 'Success',
          description: 'Ctrl.',
          timestamp: '2026-09-18T10:00:00',
          read: false,
          href: '/bookings/1\n'
        },
        {
          id: 'z',
          title: 'Success',
          description: 'Nul.',
          timestamp: '2026-09-18T10:00:00',
          read: false,
          href: '/a\u0000b'
        }
      ])
    )
    notificationStore.setProfile('control')
    mount()
    open()
    fireEvent.click(await screen.findByRole('button', { name: /Ctrl\./ }))
    fireEvent.click(await screen.findByRole('button', { name: /Nul\./ }))

    await waitFor(() => expect(notificationStore.get().every((n) => n.read)).toBe(true))
    expect(where()).toBe('/chase')
    notificationStore.setProfile('sales-nurul-aina')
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
