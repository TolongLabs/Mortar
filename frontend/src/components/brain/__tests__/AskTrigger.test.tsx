/**
 * Ask MortarAI knows the case page it was opened from.
 *
 * `AskPanel` takes an optional `bookingId`; the trigger reads it off the route.
 * The panel is mocked here because what is under test is the one prop crossing
 * that boundary, not the panel's own grounding (covered in `AskPanel.test.tsx`).
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEMO_PROFILES } from '@mortar/core'
import { PersonaProvider, usePersona } from '@/lib/persona'

const mocks = vi.hoisted(() => ({
  bookingId: undefined as string | undefined,
  initialQuestion: undefined as string | undefined
}))

vi.mock('../AskPanel', () => ({
  AskPanel: (props: { onNavigate: () => void; bookingId?: string; initialQuestion?: string }) => {
    mocks.bookingId = props.bookingId
    mocks.initialQuestion = props.initialQuestion
    const [draft, setDraft] = useState('')
    return (
      <div>
        <div>Ask Mortar AI</div>
        <input aria-label="Ask Mortar AI draft" value={draft} onChange={(event) => setDraft(event.target.value)} />
      </div>
    )
  }
}))

import { AskTrigger } from '../AskTrigger'
import { askMortarAI } from '../askBus'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/bookings/:id" element={<AskTrigger />} />
        <Route path="/chase" element={<AskTrigger />} />
        <Route path="/" element={<AskTrigger />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('AskTrigger', () => {
  beforeEach(() => {
    mocks.bookingId = undefined
    mocks.initialQuestion = undefined
  })

  it('opens with a question a page sent, and starts empty when opened again from the top bar', () => {
    renderAt('/chase')
    act(() => askMortarAI('Where are our bookings leaking?'))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(mocks.initialQuestion).toBe('Where are our bookings leaking?')

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI' }))
    expect(mocks.initialQuestion).toBeUndefined()
  })

  it("gives the focus back to the page's button that asked, and to its own when it was opened there", async () => {
    render(
      <MemoryRouter>
        <AskTrigger />
        <button type="button" onClick={() => askMortarAI('What should we change?')}>
          Ask
        </button>
      </MemoryRouter>
    )
    for (const name of ['Ask', 'Ask Mortar AI']) {
      const button = screen.getByRole('button', { name })
      button.focus()
      fireEvent.click(button)
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      await waitFor(() => expect(document.activeElement).toBe(button))
    }
  })

  it('passes the open case id to Ask, so a person asking from a case gets that case', () => {
    renderAt('/bookings/BK-9001')
    fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI' }))

    // Radix mounts the dialog content only once it opens, so the prop is read
    // after the click rather than on render.
    expect(mocks.bookingId).toBe('BK-9001')
  })

  it('passes no case on a route that has none', () => {
    renderAt('/chase')
    fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI' }))

    expect(mocks.bookingId).toBeUndefined()
  })

  it('still renders its own trigger, so nothing about the top bar changes', () => {
    renderAt('/bookings/BK-9001')

    expect(screen.getByRole('button', { name: 'Ask Mortar AI' })).toBeTruthy()
    expect(document.querySelector('[data-tour="ask-mortar"]')).toBeTruthy()
  })

  it('clears the open conversation when the active profile changes', () => {
    function SwitchProfile() {
      const { setProfile } = usePersona()
      return (
        <button onClick={() => setProfile(DEMO_PROFILES.find((profile) => profile.id === 'loan-tan-mei-ling')!)}>
          Use Loan Profile
        </button>
      )
    }
    render(
      <PersonaProvider>
        <MemoryRouter initialEntries={['/chase']}>
          <Routes>
            <Route path="/chase" element={<AskTrigger />} />
          </Routes>
          <SwitchProfile />
        </MemoryRouter>
      </PersonaProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Ask Mortar AI' }))
    fireEvent.change(screen.getByLabelText('Ask Mortar AI draft'), { target: { value: 'A private question' } })

    fireEvent.click(screen.getByText('Use Loan Profile'))

    expect((screen.getByLabelText('Ask Mortar AI draft') as HTMLInputElement).value).toBe('')
  })
})
