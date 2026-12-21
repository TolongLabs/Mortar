import { act } from '@testing-library/react'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { notify } from '@/components/ui/toastConfig'
import { notificationStore } from '@/lib/notificationStore'

describe('notify.success links (#633)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    notificationStore.clearAll()
  })
  afterEach(() => act(() => toast.remove()))

  it('stores the link given with the success', () => {
    act(() => {
      notify.success('Task added for Tan Mei Ling.', { href: '/bookings/BK-1' })
    })
    expect(notificationStore.get()[0]).toMatchObject({
      title: 'Success',
      description: 'Task added for Tan Mei Ling.',
      href: '/bookings/BK-1'
    })
  })

  it('stores no link when the caller says there is nothing to open, and ignores a link that is not an app path', () => {
    act(() => {
      notify.success('Saved.', { href: null })
      notify.success('Saved too.', { href: 'https://evil.example' })
    })
    expect(notificationStore.get()).toHaveLength(2)
    for (const n of notificationStore.get()) expect(n.href).toBeUndefined()
  })

  it('does not store error, warning or info toasts', () => {
    act(() => {
      notify.error('Nope.')
      notify.warning('Careful.')
      notify.info('FYI.')
    })
    expect(notificationStore.get()).toHaveLength(0)
  })
})
