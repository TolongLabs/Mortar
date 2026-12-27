import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PROJECT_SETTINGS, profileForPersona, type Persona } from '@mortar/core'
import { importBookings } from '@/lib/api'
import { PersonaProvider } from '@/lib/persona'
import { snapshot } from '@/pages/__tests__/mockSnapshot'
import { ChatDropZone } from '../ChatDropZone'
import { Composer } from '../Composer'
import { useChatSessions, type ChatSessions } from '../chatSessions'
import { useAsk } from '../useAsk'

const data = snapshot({ meta: { seed: 1, referenceDate: '2026-12-28', resetAt: null } })
const refresh = vi.fn()
const send = vi.fn<ChatSessions['send']>().mockResolvedValue(true)

vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot: data, refresh, refreshQuietly: refresh })
}))
vi.mock('@/lib/api', async (actual) => ({
  ...(await actual<typeof import('@/lib/api')>()),
  fetchProjectSettings: async () => ({ settings: DEFAULT_PROJECT_SETTINGS }),
  fetchInventory: async () => ({ held: [] }),
  importBookings: vi.fn()
}))

const details = `Create a booking
Unit A-18-06
Buyer Gin
Price RM 480,000
Booked 24/12/2026
Income RM 8,200`

function Chat({ multiline }: { multiline: boolean }) {
  const sessions = useChatSessions()
  const composer = useAsk({ ...sessions, send }, sessions.today)
  return (
    <ChatDropZone composer={composer} className="chat">
      <Composer composer={composer} busy={false} onStop={vi.fn()} multiline={multiline} />
    </ChatDropZone>
  )
}

async function submit(question: string, persona: Persona = 'sales-admin', multiline = true) {
  render(
    <MemoryRouter>
      <PersonaProvider initialPersona={persona}>
        <Chat multiline={multiline} />
      </PersonaProvider>
    </MemoryRouter>
  )
  fireEvent.change(screen.getByLabelText('Ask about your bookings'), { target: { value: question } })
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
  })
}

describe('Creating a booking in chat', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(importBookings).mockImplementation(async ({ bookings }) => ({
      importId: 'import-1',
      bookings: bookings.map((booking) => ({ ...booking, id: 'BK-9912' }))
    }))
  })

  it.each([
    ['sales-admin', true],
    ['manager', false]
  ] as const)('lets %s review and edit a local draft before writing exactly once', async (persona, multiline) => {
    await submit(details, persona, multiline)
    await screen.findByRole('dialog')
    expect(screen.getByLabelText('Unit')).toHaveProperty('value', 'A-18-06')
    const buyer = screen.getByLabelText('Buyer Name')
    expect(buyer).toHaveProperty('value', 'Gin')
    fireEvent.change(buyer, { target: { value: 'Gin Lee' } })
    const confirm = screen.getByRole('button', { name: 'Create Booking' })
    await waitFor(() => expect(confirm).toHaveProperty('disabled', false))
    expect(importBookings).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()

    fireEvent.click(confirm)
    fireEvent.click(confirm)
    expect((await screen.findByRole('link')).getAttribute('href')).toBe('/bookings/BK-9912')
    expect(screen.getByLabelText('Ask about your bookings')).toHaveProperty('value', '')
    expect(importBookings).toHaveBeenCalledTimes(1)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(vi.mocked(importBookings).mock.calls[0][0]).toMatchObject({
      source: 'Mortar AI',
      reportedBy: profileForPersona(persona).name,
      bookings: [
        {
          unit: 'A-18-06',
          priceRm: 480000,
          bookingDate: '2026-12-24',
          buyer: { name: 'Gin Lee', grossMonthlyIncomeRm: 8200 }
        }
      ]
    })
    expect(send).not.toHaveBeenCalled()
  })

  it.each(['drop', 'picker'])(
    'asks before reviewing a local sheet via %s and leaves the typed message alone',
    async (mode) => {
      await submit('')
      const text = 'Unit,Buyer\nA-18-06,Gin'
      const sheet = Object.assign(new File([text], 'bookings.csv'), { text: async () => text })
      const box = screen.getByLabelText('Ask about your bookings')
      fireEvent.change(box, { target: { value: 'A separate question' } })
      if (mode === 'drop') {
        const dataTransfer = { files: [sheet], types: ['Files'] }
        fireEvent.dragOver(box, { dataTransfer })
        expect(screen.getByText(/Drop A Booking Sheet/)).toBeTruthy()
        fireEvent.drop(box, { dataTransfer })
      } else {
        const input = document.querySelector('input[type=file]') as HTMLInputElement
        expect(input.accept).toContain('.xlsx')
        fireEvent.change(input, { target: { files: [sheet] } })
      }
      fireEvent.click(await screen.findByRole('button', { name: 'Review Booking' }))
      expect(screen.getByLabelText('Buyer Name')).toHaveProperty('value', 'Gin')
      expect(screen.getByLabelText('Unit')).toHaveProperty('value', 'A-18-06')
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(box).toHaveProperty('value', 'A separate question')
      expect(importBookings).not.toHaveBeenCalled()
      expect(send).not.toHaveBeenCalled()
    }
  )

  it.each([
    'Compare with BK-9009\nUnit A-18-06, Buyer Gin, IC 000000-00-0001',
    'IC: 000000-00-0001, Phone: +60 00-000 0001',
    'Details: IC: 000000-00-0001\nPhone: +60 00-000 0001',
    'From WhatsApp: Gin 000000-00-0001',
    'From WhatsApp: Gin +60 00-000 0001',
    'Create a booking for Gin 000000-00-0001, separate from BK-9009',
    'Create a booking for Gin\n000000-00-0001\nSeparate from BK-9009',
    "Create a booking for Gin\nTel. +60 00-000 0001\nDon't assign to Farah"
  ])('keeps pasted contacts out of saved chat and the assistant: %s', async (text) => {
    await submit(text)
    await screen.findByRole('dialog')
    expect(send).not.toHaveBeenCalled()
    expect(importBookings).not.toHaveBeenCalled()
  })

  it('keeps a declined paste out of both the assistant and imports', async () => {
    const paste = details.slice(details.indexOf('Unit'))
    await submit(paste)
    fireEvent.click(await screen.findByRole('button', { name: 'Not Now' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByLabelText('Ask about your bookings')).toHaveProperty('value', paste)
    expect(importBookings).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('preserves optional details across folds and resets the outlier check on edits', async () => {
    await submit(details.replace('8,200', '1'))
    const toggle = await screen.findByRole('button', { name: 'Buyer And Assignment Details' })
    fireEvent.click(toggle)
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '29' } })
    fireEvent.click(toggle)
    fireEvent.click(toggle)
    expect(screen.getByLabelText('Age')).toHaveProperty('value', '29')
    const confirm = screen.getByRole('button', { name: 'Create Booking' })
    expect(confirm).toHaveProperty('disabled', true)
    fireEvent.click(await screen.findByRole('checkbox'))
    expect(confirm).toHaveProperty('disabled', false)
    fireEvent.change(screen.getByLabelText('Age'), { target: { value: '30' } })
    expect(confirm).toHaveProperty('disabled', true)
    expect(importBookings).not.toHaveBeenCalled()
  })

  it('keeps corrections after an import failure and lets the user retry', async () => {
    vi.mocked(importBookings).mockRejectedValueOnce(new Error('Unit unavailable'))
    await submit(details)
    const confirm = await screen.findByRole('button', { name: 'Create Booking' })
    await waitFor(() => expect(confirm).toHaveProperty('disabled', false))
    fireEvent.click(confirm)
    await screen.findByRole('alert')
    expect(screen.queryByRole('link')).toBeNull()
    fireEvent.change(screen.getByLabelText('Unit'), { target: { value: 'A-18-07' } })
    fireEvent.click(confirm)
    await screen.findByRole('link')
    expect(vi.mocked(importBookings).mock.calls[1][0].bookings[0].unit).toBe('A-18-07')
    expect(send).not.toHaveBeenCalled()
  })

  it('keeps incomplete drafts local and lets the user cancel', async () => {
    await submit('Create a booking\nUnit A-18-06')
    await screen.findByRole('dialog')
    expect(screen.getByLabelText('Buyer Name')).toHaveProperty('value', '')
    expect(screen.getByRole('button', { name: 'Create Booking' })).toHaveProperty('disabled', true)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByLabelText('Ask about your bookings')).toHaveProperty('value', 'Create a booking\nUnit A-18-06')
    expect(importBookings).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it.each(['legal-admin', 'loan-admin'] as const)('blocks %s without sending the details', async (persona) => {
    await submit(details, persona)
    expect(screen.queryByRole('button', { name: 'Create Booking' })).toBeNull()
    expect(importBookings).not.toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('still sends a booking lookup to the assistant', async () => {
    const question = 'Who created the booking for A-18-06?'
    await submit(question)
    expect(send).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ question }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByLabelText('Ask about your bookings')).toHaveProperty('value', '')
    expect(importBookings).not.toHaveBeenCalled()
  })
})
