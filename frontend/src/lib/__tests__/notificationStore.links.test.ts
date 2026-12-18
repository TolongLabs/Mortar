import { beforeEach, describe, expect, it, vi } from 'vitest'

const KEY = 'mortar.notifications.sales-nurul-aina'

describe('notificationStore links (#633)', () => {
  beforeEach(() => {
    vi.resetModules()
    window.localStorage.clear()
    window.localStorage.setItem('mortar.profile', 'sales-nurul-aina')
  })

  it('stores an app path with a notification and it survives a reload', async () => {
    const { notificationStore } = await import('../notificationStore')
    notificationStore.push('Success', 'Task added for Test Loan.', '/bookings/BK-1')
    expect(notificationStore.get()[0].href).toBe('/bookings/BK-1')
    expect(window.localStorage.getItem(KEY)).toContain('/bookings/BK-1')

    vi.resetModules()
    const reloaded = (await import('../notificationStore')).notificationStore
    expect(reloaded.get()[0]).toMatchObject({ title: 'Success', href: '/bookings/BK-1', read: false })
  })

  it('stores no link when none is given, and loads old entries that have none', async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify([
        { id: 'old', title: 'Success', description: 'Saved.', timestamp: '2026-09-18T10:00:00', read: false }
      ])
    )
    const { notificationStore } = await import('../notificationStore')
    expect(notificationStore.get()[0].href).toBeUndefined()
    notificationStore.push('Success', 'No link.')
    expect(notificationStore.get()[0].href).toBeUndefined()
    expect('href' in notificationStore.get()[0]).toBe(false)
  })

  it.each([
    ['a full URL', 'https://evil.example/bookings/BK-1'],
    ['a protocol-relative URL', '//evil.example/x'],
    ['a backslash host', '/\\evil.example'],
    ['a javascript URL', 'javascript:alert(1)'],
    ['a relative path', 'bookings/BK-1'],
    ['an empty string', ''],
    ['a trailing newline', '/bookings/1\n'],
    ['a null character', '/a\u0000b'],
    ['a tab', '/bookings/\t1']
  ])('ignores %s: the notification is stored without a link', async (_name, href) => {
    const { notificationStore } = await import('../notificationStore')
    notificationStore.push('Success', 'Saved.', href)
    expect(notificationStore.get()).toHaveLength(1)
    expect(notificationStore.get()[0].href).toBeUndefined()
    expect(window.localStorage.getItem(KEY)).not.toContain('evil')
    expect(window.localStorage.getItem(KEY)).not.toContain('javascript')
  })

  it('links a manager follow-up to its booking', async () => {
    const { notificationStore } = await import('../notificationStore')
    notificationStore.managerTask({
      id: 'task-9',
      title: 'Call buyer',
      managerFlaggedBy: 'Manager A',
      bookingId: 'BK-77',
      createdAt: '2026-09-27T09:00:00.000Z'
    })
    expect(notificationStore.get()[0]).toMatchObject({ title: 'Manager Follow-Up', href: '/bookings/BK-77' })
  })

  it('still caps the list at 50 and keeps links per profile', async () => {
    const { notificationStore } = await import('../notificationStore')
    for (let i = 0; i < 55; i++) notificationStore.push('Success', `n${i}`, `/bookings/BK-${i}`)
    expect(notificationStore.get()).toHaveLength(50)
    expect(notificationStore.get()[0].href).toBe('/bookings/BK-54')
    notificationStore.setProfile('manager-harish')
    expect(notificationStore.get()).toEqual([])
    notificationStore.setProfile('sales-nurul-aina')
    expect(notificationStore.get()[0].href).toBe('/bookings/BK-54')
  })
})
