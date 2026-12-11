import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { EmptyState } from '../EmptyState'
import { RefreshErrorBanner } from '../RefreshErrorBanner'

const files = ['EmptyState.tsx', 'RefreshErrorBanner.tsx', 'LoadingOverlay.tsx', 'Disclosure.tsx'] as const
const legacyTokens =
  /(?<![\w-])(?:bg-muted|text-muted-foreground|text-foreground|bg-card|border-border|(?:[\w-]+-)?status-danger(?:-[\w-]+)?|rounded-md|rounded-sm|font-heading)(?![\w-])/

describe('EmptyState', () => {
  it('shows decorative art, a title and v2 body text', () => {
    render(<EmptyState title="No Bookings" description="Add a booking to get started." />)

    // One tile per theme: the light one hides in dark mode, the dark one shows only there.
    const [art, dark] = screen.getAllByAltText('')
    expect(art.tagName).toBe('IMG')
    expect(art.getAttribute('src')).toBe('/empty-state-art.svg')
    expect(art.getAttribute('width')).toBe('160')
    expect(art.getAttribute('height')).toBe('100')
    expect(art.className).toContain('dark:hidden')
    expect(dark.getAttribute('src')).toBe('/empty-state-art-dark.svg')
    expect(dark.className).toContain('dark:block')
    expect(screen.getByText('No Bookings')).toBeTruthy()
    expect([...screen.getByText('Add a booking to get started.').classList]).toContain('v2-body')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('calls the action from a secondary button', () => {
    const onClick = vi.fn()
    render(
      <EmptyState
        title="No Bookings"
        description="Add a booking to get started."
        action={{ label: 'Add Booking', onClick }}
      />
    )

    const button = screen.getByRole('button', { name: 'Add Booking' })
    expect([...button.classList]).toEqual(expect.arrayContaining(['border-v2-strong', 'bg-v2-surface', 'text-v2-text']))
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe('RefreshErrorBanner', () => {
  it('uses the v2 danger background', () => {
    render(<RefreshErrorBanner onRetry={vi.fn()} />)

    expect([...screen.getByRole('alert').classList]).toContain('bg-v2-danger-bg')
  })
})

describe('state component tokens', () => {
  it.each(files)('%s uses no legacy tokens or hex colours', (file) => {
    const source = readFileSync(resolve(__dirname, '..', file), 'utf8')

    expect(source).not.toMatch(legacyTokens)
    expect(source).not.toMatch(/#[\da-f]{3,8}\b/i)
  })
})
