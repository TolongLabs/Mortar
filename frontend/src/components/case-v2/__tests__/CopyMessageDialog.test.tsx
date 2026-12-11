import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { booking, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { CopyMessageDialog } from '../CopyMessageDialog'

it('keeps edits in each language when switching between drafts', () => {
  const id = 'BK-9001'
  render(
    <CopyMessageDialog
      booking={booking(id)}
      summary={stalledCase(id, { stallReasons: ['Buyer Raised A Concern'] })}
      applications={[]}
    />
  )

  fireEvent.click(screen.getByRole('button', { name: 'Copy Message' }))
  const message = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' })
  const english = 'Could we talk tomorrow?'
  const malay = 'Boleh kita bercakap esok?'
  fireEvent.change(message, { target: { value: english } })

  fireEvent.click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
  expect(message.value).toMatch(/^Hai /)
  fireEvent.change(message, { target: { value: malay } })

  fireEvent.click(screen.getByRole('button', { name: 'English' }))
  expect(message.value).toBe(english)

  fireEvent.click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
  expect(message.value).toBe(malay)
})
