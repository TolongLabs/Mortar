/** #639: the papers card on the case and flow pages. Made-up data only. */
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { PapersStatusBar, type PaperState } from '@/components/case-v2/PapersStatusBar'

const ALL = [
  ['payslip', 'Payslip'],
  ['epf_statement', 'EPF Statement'],
  ['bank_statement', 'Bank Statement'],
  ['ic_copy', 'IC Copy'],
  ['employment_letter', 'Employment Letter'],
  ['tax_form', 'Tax Form']
] as const
const papers = (states: Partial<Record<string, PaperState>> = {}) =>
  ALL.map(([document, label]) => ({ document, label, state: states[document] ?? ('on_file' as const) }))

const card = () => screen.getByRole('region', { name: 'Papers' })
const rows = () =>
  within(card())
    .queryAllByRole('listitem')
    .map((row) => row.textContent)
const segments = () => [...card().querySelectorAll('i')].map((segment) => segment.className)

describe('PapersStatusBar', () => {
  it('stays open with the count and every pill while a paper is needed', () => {
    render(<PapersStatusBar title="Papers" papers={papers({ payslip: 'needed', tax_form: 'needed' })} />)
    expect(card().textContent).toContain('4 of 6')
    expect(rows()).toEqual([
      'PayslipNeeded',
      'EPF StatementOn File',
      'Bank StatementOn File',
      'IC CopyOn File',
      'Employment LetterOn File',
      'Tax FormNeeded'
    ])
    expect(within(card()).queryByRole('button', { name: /^Show/ })).toBeNull()
  })

  it('folds once every paper is in, and Show opens it', () => {
    render(<PapersStatusBar title="Papers" papers={papers()} />)
    expect(card().textContent).toContain('6 of 6')
    const toggle = within(card()).getByRole('button', { name: /^Show/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(rows()).toEqual([])
    fireEvent.click(toggle)
    expect(within(card()).getByRole('button', { name: /^Hide/ }).getAttribute('aria-expanded')).toBe('true')
    expect(rows()).toHaveLength(6)
  })

  it('colours each segment by its own paper, not by its place', () => {
    render(<PapersStatusBar title="Papers" papers={papers({ payslip: 'needed', ic_copy: 'to_send' })} />)
    const colours = segments().map((name) => /bg-v2-[\w-]+/.exec(name)?.[0])
    expect(colours).toEqual([
      'bg-v2-surface-muted',
      'bg-v2-positive-fg',
      'bg-v2-positive-fg',
      'bg-v2-info-fg',
      'bg-v2-positive-fg',
      'bg-v2-positive-fg'
    ])
  })

  it('names a paper waiting to go to a bank To Send, with the bank under it, and stays open for it', () => {
    render(
      <PapersStatusBar
        title="Papers"
        papers={papers({ payslip: 'to_send' }).map((paper) =>
          paper.state === 'to_send' ? { ...paper, note: 'Apex Bank' } : paper
        )}
        action={<button type="button">Ask For All Missing</button>}
        footer={<button type="button">Copy Message</button>}
      />
    )
    expect(card().textContent).toContain('6 of 6')
    expect(within(card()).queryByRole('button', { name: /^Show/ })).toBeNull()
    expect(rows()).toContain('PayslipApex BankTo Send')
    // Nothing to ask the buyer for: the paper is on file and only has to go to the bank.
    expect(screen.queryByRole('button', { name: 'Ask For All Missing' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Copy Message' })).toBeNull()
  })

  it('shows the action and the footer only while a paper is needed', () => {
    const view = (states: Partial<Record<string, PaperState>>) => (
      <PapersStatusBar
        title="Papers"
        papers={papers(states)}
        action={<button type="button">Ask For All Missing</button>}
        footer={<button type="button">Copy Message</button>}
      />
    )
    const { rerender } = render(view({ payslip: 'needed' }))
    expect(screen.getByRole('button', { name: 'Ask For All Missing' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy Message' })).toBeTruthy()
    rerender(view({}))
    fireEvent.click(within(card()).getByRole('button', { name: /^Show/ }))
    expect(screen.queryByRole('button', { name: 'Ask For All Missing' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Copy Message' })).toBeNull()
  })

  it('colours the count: Needed yellow, To Send blue, all on file green', () => {
    const tone = (states: Partial<Record<string, PaperState>>) => {
      const { unmount } = render(<PapersStatusBar title="Papers" papers={papers(states)} />)
      const chip = within(card()).getByText(/^\d of 6$/)
      const out = chip.className
      unmount()
      return out
    }
    expect(tone({ payslip: 'needed', ic_copy: 'to_send' })).toContain('bg-v2-warning-bg')
    expect(tone({ ic_copy: 'to_send' })).toContain('bg-v2-info-bg')
    expect(tone({})).toContain('bg-v2-positive-bg')
  })

  it('draws nothing with no papers', () => {
    const { container } = render(<PapersStatusBar title="Papers" papers={[]} />)
    expect(container.innerHTML).toBe('')
  })
})
