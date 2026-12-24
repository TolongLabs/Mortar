// @vitest-environment jsdom
/** The shared fold (#853): words stay while it closes, hidden content leaves the tab order, and rows stay a table. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { AnimatePresence } from 'framer-motion'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Fold, FoldItem, FoldRow } from '../fold'

afterEach(() => {
  cleanup()
  onClosed.mockClear()
  delete (Element.prototype as Partial<Element>).getAnimations
})

/** jsdom runs no transitions: stand in for the one that closes the fold, finished by hand. */
function transitions() {
  const ends: (() => void)[] = []
  Element.prototype.getAnimations = () => [
    { finished: new Promise<void>((end) => ends.push(end)) } as unknown as Animation
  ]
  return () => act(async () => ends.forEach((end) => end()))
}

const box = () => screen.getByTestId('fold')
const onClosed = vi.fn()
const fold = (open: boolean, keep = false) => (
  <Fold open={open} keep={keep} onClosed={onClosed} data-testid="fold">
    <input aria-label="Note" />
  </Fold>
)

describe('Fold', () => {
  it('keeps its words while it closes, out of the tab order, then removes them', async () => {
    const finish = transitions()
    const { rerender } = render(fold(true))
    rerender(fold(false))
    expect(screen.getByLabelText('Note')).toBeTruthy()
    expect(box().hasAttribute('inert')).toBe(true)
    expect(box().hidden).toBe(false)
    await finish()
    expect(screen.queryByLabelText('Note')).toBeNull()
    expect(box().hidden).toBe(true)
  })

  it('stays open when it is opened again halfway, with what was typed', async () => {
    const finish = transitions()
    const { rerender } = render(fold(true))
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Call first' } })
    rerender(fold(false))
    rerender(fold(true))
    await finish()
    expect(onClosed).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Note') as HTMLInputElement).value).toBe('Call first')
    expect(box().hidden).toBe(false)
    expect(box().hasAttribute('inert')).toBe(false)
  })

  it('closes at once when nothing animates, as under reduced motion', () => {
    Element.prototype.getAnimations = () => []
    const { rerender } = render(fold(true))
    rerender(fold(false))
    expect(box().hidden).toBe(true)
  })

  it('keeps a form it is told to keep, hidden, while closed', () => {
    const { rerender } = render(fold(true, true))
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Call first' } })
    rerender(fold(false, true))
    expect(box().hidden).toBe(true)
    rerender(fold(true, true))
    expect((screen.getByLabelText('Note') as HTMLInputElement).value).toBe('Call first')
  })

  it('plays nothing for content that is open on the first load', () => {
    render(fold(true))
    expect(box().className).not.toContain('starting:')
  })
})

describe('FoldRow', () => {
  it('is a row of the table while open or closing, and no row once closed', async () => {
    const finish = transitions()
    const table = (open: boolean) => (
      <table>
        <tbody>
          <FoldRow open={open} cells={[{ content: 'Unit' }, { content: 'Owner' }]} />
        </tbody>
      </table>
    )
    const { container, rerender } = render(table(false))
    expect(container.querySelectorAll('tr')).toHaveLength(0)
    rerender(table(true))
    expect([...container.querySelectorAll('tbody > tr > td')].map((cell) => cell.textContent)).toEqual([
      'Unit',
      'Owner'
    ])
    rerender(table(false))
    expect(container.querySelector('tr')?.hasAttribute('inert')).toBe(true)
    await finish()
    expect(container.querySelectorAll('tr')).toHaveLength(0)
  })
})

describe('FoldItem', () => {
  const list = (names: string[]) => (
    <AnimatePresence initial={false}>
      {names.map((name) => (
        <FoldItem key={name}>
          <button type="button">{name}</button>
        </FoldItem>
      ))}
    </AnimatePresence>
  )
  const rowOf = (name: string) => screen.getByText(name).closest('.grid')!

  it('unfolds only a row added later, and keeps a removed row until it has folded away', async () => {
    const finish = transitions()
    const { rerender } = render(list(['One', 'Two']))
    expect(rowOf('One').className).not.toContain('starting:')
    rerender(list(['One', 'Two', 'Three']))
    expect(rowOf('Three').className).toContain('starting:')
    rerender(list(['Two', 'Three']))
    expect(rowOf('One').hasAttribute('inert')).toBe(true)
    await finish()
    expect(screen.queryByText('One')).toBeNull()
    expect(screen.getByText('Two')).toBeTruthy()
  })
})
