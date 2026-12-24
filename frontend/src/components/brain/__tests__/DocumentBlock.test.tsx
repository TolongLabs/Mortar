import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocumentBlock as DocumentBlockData } from '@/lib/api'
import { DocumentBlock } from '../DocumentBlock'

const EMAIL: DocumentBlockData = {
  kind: 'document',
  form: 'email',
  title: 'Chase The Payslip',
  to: 'Tan Mei Ling',
  subject: 'Your payslip <today>',
  body: 'We need your **payslip** for BK-9001.',
  drawnAt: '2026-09-18T02:00:00Z'
}

const show = (block = EMAIL) => {
  const writeText = vi.fn((text: string) => Promise.resolve(void text))
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  vi.stubGlobal('ClipboardItem', undefined)
  render(
    <MemoryRouter>
      <DocumentBlock block={block} />
    </MemoryRouter>
  )
  return { writeText }
}

afterEach(() => vi.unstubAllGlobals())

describe('the document card', () => {
  it('draws the form, the title, who it is for and the body, with no link', () => {
    show()
    const card = screen.getByRole('region', { name: EMAIL.title })
    expect(card.textContent).toContain('Email')
    expect([...card.querySelectorAll('dd')].map((d) => d.textContent)).toEqual([EMAIL.to, EMAIL.subject])
    expect(card.querySelector('strong')!.textContent).toBe('payslip')
    expect(card.querySelector('a')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show All' })).toBeNull()
  })

  it('copies the edited words, with To and Subject first for an email', async () => {
    const { writeText } = show()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    const field = screen.getByRole('textbox')
    expect(document.activeElement).toBe(field)
    expect(screen.queryByText('Your Edits Are Not Saved')).toBeNull()
    fireEvent.change(field, { target: { value: '- Bring it' } })
    expect(screen.getByText('Your Edits Are Not Saved')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getByRole('listitem').textContent).toBe('Bring it')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith(`To: ${EMAIL.to}\nSubject: ${EMAIL.subject}\n\n- Bring it`)
  })

  it('takes the edits back', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Thank you.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Undo Changes' }))
    expect(screen.getByRole<HTMLTextAreaElement>('textbox').value).toBe(EMAIL.body)
    expect(screen.queryByText('Your Edits Are Not Saved')).toBeNull()
  })

  it('copies a memo as its body alone', async () => {
    const { writeText } = show({ ...EMAIL, form: 'memo', subject: null })
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    expect(writeText).toHaveBeenCalledWith('We need your payslip for BK-9001.')
  })

  it('folds a tall body until it is asked for', () => {
    const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900)
    show()
    const more = screen.getByRole('button', { name: 'Show All' })
    expect(more.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(more)
    expect(screen.getByRole('button', { name: 'Show Less' }).getAttribute('aria-expanded')).toBe('true')
    height.mockRestore()
  })
})
