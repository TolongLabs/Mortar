/** #639: the Papers fold. Made-up data only. */
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { PapersStatusBar } from '@/components/case-v2/PapersStatusBar'

const ALL = [
  ['payslip', 'Payslip'],
  ['epf_statement', 'EPF Statement'],
  ['bank_statement', 'Bank Statement'],
  ['ic_copy', 'IC Copy'],
  ['employment_letter', 'Employment Letter'],
  ['tax_form', 'Tax Form']
] as const
const papers = (missing: string[] = []) =>
  ALL.map(([document, label]) => ({ document, label, onFile: !missing.includes(document) }))

const fold = () => screen.getByRole('region', { name: 'Papers' })
const toggle = () => within(fold()).getByRole('button', { name: /^Papers/ })

describe('PapersStatusBar', () => {
  it('is closed by default and shows only the name and the N of M chip', () => {
    render(<PapersStatusBar papers={papers(['payslip', 'tax_form'])} />)
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
    expect(toggle().textContent).toContain('4 of 6')
    expect(within(fold()).queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.queryByText('On file')).toBeNull()
    expect(screen.queryByText('Missing')).toBeNull()
  })

  /** The chip is the pill that holds the N of M text; its tone is the colour class it carries. */
  const chip = () =>
    [...toggle().querySelectorAll('*')].find(
      (el) => /^\d+ of \d+/.test(el.textContent ?? '') && /v2-(warning|positive)/.test(el.className)
    )!

  it('reads N of M with a word and the right tone: warning while any paper is missing, positive when all are in', () => {
    const { unmount } = render(<PapersStatusBar papers={papers(['payslip'])} />)
    expect(toggle().textContent).toMatch(/5 of 6.*some missing/i)
    expect(chip().className).toContain('text-v2-warning-fg')
    expect(chip().className).not.toContain('text-v2-positive-fg')
    unmount()
    render(<PapersStatusBar papers={papers()} />)
    expect(toggle().textContent).toContain('6 of 6')
    expect(toggle().textContent).not.toMatch(/missing/i)
    expect(chip().className).toContain('text-v2-positive-fg')
    expect(chip().className).not.toContain('text-v2-warning-fg')
  })

  it('a cash buyer shows 1 of 1', () => {
    render(<PapersStatusBar papers={[{ document: 'ic_copy', label: 'IC Copy', onFile: true }]} />)
    expect(toggle().textContent).toContain('1 of 1')
  })

  it('open: one pill per paper, each with the word On file or Missing', () => {
    render(<PapersStatusBar papers={papers(['payslip', 'tax_form'])} />)
    fireEvent.click(toggle())
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    const rows = within(fold()).getAllByRole('listitem')
    expect(rows).toHaveLength(6)
    const byLabel = Object.fromEntries(
      rows.map((r) => [ALL.find(([, l]) => r.textContent?.includes(l))?.[1], r.textContent])
    )
    expect(byLabel['Payslip']).toContain('Missing')
    expect(byLabel['Tax Form']).toContain('Missing')
    for (const l of ['EPF Statement', 'Bank Statement', 'IC Copy', 'Employment Letter'])
      expect(byLabel[l]).toContain('On file')
    expect(within(fold()).getAllByText('Missing')).toHaveLength(2)
    expect(within(fold()).getAllByText('On file')).toHaveLength(4)
  })

  it('open: a six-segment bar, one segment per paper', () => {
    render(<PapersStatusBar papers={papers(['payslip'])} />)
    fireEvent.click(toggle())
    const bar = fold().querySelector('[aria-hidden="true"].grid') as HTMLElement
    expect(bar).toBeTruthy()
    expect(bar.children).toHaveLength(6)
  })

  it('keeps the footer (Copy Message, Ask For All Missing) inside the open fold only', () => {
    render(<PapersStatusBar papers={papers(['payslip'])} footer={<button type="button">Copy Message</button>} />)
    expect(screen.queryByRole('button', { name: 'Copy Message' })).toBeNull()
    fireEvent.click(toggle())
    expect(within(fold()).getByRole('button', { name: 'Copy Message' })).toBeTruthy()
    fireEvent.click(toggle())
    expect(screen.queryByRole('button', { name: 'Copy Message' })).toBeNull()
  })

  it('shows nothing when no paper can matter', () => {
    const { container } = render(<PapersStatusBar papers={[]} />)
    expect(container.textContent).toBe('')
  })
})
