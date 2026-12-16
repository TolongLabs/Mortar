import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { booking, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { CopyMessageDialog } from '../CopyMessageDialog'

const id = 'BK-9001'
const drafts = { en: 'English papers message', ms: 'Mesej dokumen Melayu' }
const recipient = { to: 'buyer', name: 'Ali' } as const

// A summary with no stall reason: the follow-up draft is null, so only `drafts` can fill the dialog.
const quiet = () => stalledCase(id, { stallReasons: [] })

function renderPapers() {
  return render(
    <CopyMessageDialog
      booking={booking(id)}
      summary={quiet()}
      applications={[]}
      drafts={drafts}
      recipient={recipient}
      triggerLabel="Ask For All Missing"
    />
  )
}

it('opens with the given drafts, recipient and trigger label when the follow-up draft is null', () => {
  renderPapers()
  expect(screen.queryByRole('button', { name: 'Copy Message' })).toBeNull()

  fireEvent.click(screen.getByRole('button', { name: 'Ask For All Missing' }))
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' }).value).toBe(drafts.en)
  expect(screen.getByText(/To the buyer/)).toBeTruthy()
  expect(screen.getByText(/Ali/)).toBeTruthy()
})

it('keeps the language switch and per-language edits with the given drafts', () => {
  renderPapers()
  fireEvent.click(screen.getByRole('button', { name: 'Ask For All Missing' }))
  const message = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Message' })

  fireEvent.click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
  expect(message.value).toBe(drafts.ms)
  fireEvent.change(message, { target: { value: 'Edited Malay' } })
  fireEvent.click(screen.getByRole('button', { name: 'English' }))
  expect(message.value).toBe(drafts.en)
  fireEvent.click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
  expect(message.value).toBe('Edited Malay')
})

it('copies the text shown', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  renderPapers()
  fireEvent.click(screen.getByRole('button', { name: 'Ask For All Missing' }))
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
  expect(writeText).toHaveBeenCalledWith(drafts.en)
})

it('without drafts still shows nothing when there is no follow-up draft', () => {
  render(<CopyMessageDialog booking={booking(id)} summary={quiet()} applications={[]} />)
  expect(screen.queryByRole('button')).toBeNull()
})
