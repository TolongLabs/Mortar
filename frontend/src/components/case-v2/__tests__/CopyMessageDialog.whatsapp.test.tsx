import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { booking, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { CopyMessageDialog } from '../CopyMessageDialog'

const id = 'BK-9001'
const drafts = { en: 'English papers message', ms: 'Mesej dokumen Melayu' }
const MASKED = '+•• ••-••• 0001'

function renderDialog(
  props: {
    to?: 'buyer' | 'banker' | 'solicitor'
    whatsApp?: { bookingId: string; kind: 'papers' | 'followup'; maskedPhone: string } | null
  } = {}
) {
  const { to = 'buyer', whatsApp = { bookingId: id, kind: 'papers', maskedPhone: MASKED } } = props
  render(
    <CopyMessageDialog
      booking={booking(id)}
      summary={stalledCase(id, { stallReasons: [] })}
      applications={[]}
      drafts={drafts}
      recipient={{ to, name: 'Ali' }}
      triggerLabel="Ask For All Missing"
      {...(whatsApp ? { whatsApp } : {})}
    />
  )
  fireEvent.click(screen.getByRole('button', { name: 'Ask For All Missing' }))
}
const link = () => screen.queryByRole('link', { name: 'Open WhatsApp' })

describe('Open WhatsApp link (AC9)', () => {
  it('is a plain link to the server route, opening a new tab without a referrer', () => {
    renderDialog()
    const a = link() as HTMLAnchorElement
    expect(a).toBeTruthy()
    expect(a.getAttribute('href')).toBe(`/api/bookings/${id}/whatsapp?kind=papers&lang=en`)
    expect(a.getAttribute('target')).toBe('_blank')
    expect(a.getAttribute('rel') ?? '').toMatch(/noopener/)
    expect(a.getAttribute('rel') ?? '').toMatch(/noreferrer/)
  })

  it('never carries the phone or the message in the link', () => {
    renderDialog()
    const href = link()!.getAttribute('href')!
    expect(href).not.toMatch(/wa\.me|0001|English papers message/)
  })

  it('follows the language and the kind', () => {
    renderDialog({ whatsApp: { bookingId: id, kind: 'followup', maskedPhone: MASKED } })
    expect(link()!.getAttribute('href')).toBe(`/api/bookings/${id}/whatsapp?kind=followup&lang=en`)
    fireEvent.click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
    expect(link()!.getAttribute('href')).toBe(`/api/bookings/${id}/whatsapp?kind=followup&lang=ms`)
  })

  it.each(['banker', 'solicitor'] as const)('is hidden when the recipient is the %s', (to) => {
    renderDialog({ to })
    expect(link()).toBeNull()
    expect(screen.queryByText('Check The Phone Number')).toBeNull()
  })

  it('is hidden when the caller passes no whatsApp prop', () => {
    renderDialog({ whatsApp: null })
    expect(link()).toBeNull()
    expect(screen.queryByText('Check The Phone Number')).toBeNull()
  })

  it.each([
    ['eight characters', '+•• ••-••• 1', false],
    ['seven digits and dots only', '••••••1', false],
    ['nothing', '', false],
    ['nine characters', '+•• ••-••1 23', true],
    ['the usual masked demo phone', MASKED, true],
    ['fifteen characters, the longest a phone can be', '+•• ••-••• ••••••• 4', true],
    ['sixteen characters, longer than any phone', '+•• ••-••• •••••••• 4', false]
  ])('counts only digits and dots: %s', (_name, maskedPhone, shows) => {
    renderDialog({ whatsApp: { bookingId: id, kind: 'papers', maskedPhone } })
    if (shows) {
      expect(link()).toBeTruthy()
      expect(screen.queryByText('Check The Phone Number')).toBeNull()
    } else {
      expect(link()).toBeNull()
      expect(screen.getByText('Check The Phone Number')).toBeTruthy()
    }
  })

  it('ignores plus signs, spaces and dashes when counting', () => {
    // Eight real characters plus many separators: still too short.
    renderDialog({ whatsApp: { bookingId: id, kind: 'papers', maskedPhone: '+ ••• - ••• - •• -  ' } })
    expect(link()).toBeNull()
    expect(screen.getByText('Check The Phone Number')).toBeTruthy()
  })

  it('is replaced by Copy Your Edited Message once the text is edited, in that language only', () => {
    renderDialog()
    expect(screen.queryByText('Copy Your Edited Message')).toBeNull()
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'My own words' } })
    expect(link()).toBeNull()
    expect(screen.getByText('Copy Your Edited Message')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Bahasa Malaysia' }))
    expect(link()!.getAttribute('href')).toBe(`/api/bookings/${id}/whatsapp?kind=papers&lang=ms`)
    expect(screen.queryByText('Copy Your Edited Message')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'English' }))
    expect(link()).toBeNull()
  })

  it('leaves the Copy button, which copies what is shown, edited or not', () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderDialog()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenLastCalledWith(drafts.en)
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'My own words' } })
    expect(link()).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenLastCalledWith('My own words')
  })
})
