import { render, screen } from '@testing-library/react'
import { STORIES } from '@mortar/core'
import { expect, it, vi } from 'vitest'
import { EmailScreen } from '../EmailScreen'

/** #707: Legal reopens saved drafts and must not see a download the zip route refuses. */
function renderScreen(canDownloadPapers: boolean) {
  render(
    <EmailScreen
      booking={STORIES[0]!.booking}
      banks={[{ bank: 'Maybank', banker: 'Banker One', status: 'drafted', bankerEmail: null }]}
      papers={[]}
      senderName="Sender"
      mainLabel="Save All 1 As Drafts"
      canDownloadPapers={canDownloadPapers}
      onSaved={vi.fn()}
      onBack={vi.fn()}
      onError={vi.fn()}
    />
  )
}

it('shows Download Papers only when the server offered it', () => {
  renderScreen(false)
  expect(screen.queryByText('Download Papers')).toBeNull()
})

it('shows Download Papers to a desk that may send', () => {
  renderScreen(true)
  expect(screen.getByText('Download Papers')).toBeTruthy()
})
