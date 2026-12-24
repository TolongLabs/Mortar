/** A drawn diagram: what it links to, what a screen reader gets, how it arrives and what a refused copy says. */
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { notify } from '@/components/ui/toastConfig'
import type { DiagramBlock as Data, DiagramNode } from '@/lib/api'
import { DiagramBlock, heardDiagram } from '../DiagramBlock'

const motion = vi.hoisted(() => ({ reduce: false }))
vi.mock('framer-motion', async (actual) => ({
  ...(await actual<typeof import('framer-motion')>()),
  useReducedMotion: () => motion.reduce
}))

const node = (id: string, label: string, more: Partial<DiagramNode> = {}): DiagramNode => ({
  id,
  label,
  note: null,
  shape: 'step',
  state: null,
  lane: null,
  when: null,
  parent: null,
  x: null,
  y: null,
  bookingId: null,
  ...more
})
const flow = (): Data => ({
  kind: 'diagram',
  form: 'flow',
  title: 'Loan To Signing',
  basis: 'general',
  lanes: [],
  axes: null,
  nodes: [
    node('a', 'Loan approved?', { shape: 'decision' }),
    node('b', 'Sign the SPA', { bookingId: 'BK-0042', state: 'to_come' }),
    node('c', 'Ask another bank')
  ],
  edges: [
    { from: 'a', to: 'b', label: 'Yes' },
    { from: 'a', to: 'c', label: 'No' }
  ],
  drawnAt: '2026-12-24T04:00:00.000Z'
})

function Where() {
  return <p data-testid="path">{useLocation().pathname}</p>
}
async function show(block: Data, onNavigate = vi.fn()) {
  render(
    <MemoryRouter>
      <Routes>
        <Route path="*" element={<DiagramBlock block={block} onNavigate={onNavigate} />} />
      </Routes>
      <Where />
    </MemoryRouter>
  )
  await waitFor(() => expect(screen.getByRole('figure').querySelector('[data-arrive]')).not.toBeNull())
  return onNavigate
}

afterEach(() => {
  motion.reduce = false
  vi.restoreAllMocks()
  delete (Element.prototype as Partial<Element>).animate
})

describe('Diagram', () => {
  it('opens a booking from its part, by a link the keyboard reaches', async () => {
    const onNavigate = await show(flow())
    const link = screen.getByRole('link', { name: /Sign the SPA\. Open BK-0042/ })
    expect(link.getAttribute('href')).toBe('/bookings/BK-0042')
    expect(link.getAttribute('tabindex')).not.toBe('-1')
    expect(screen.getAllByRole('link')).toHaveLength(1)
    fireEvent.click(link)
    expect(screen.getByTestId('path').textContent).toBe('/bookings/BK-0042')
    expect(onNavigate).toHaveBeenCalledOnce()
  })

  it('says every part and how it joins, and does not have its drawing read as well', async () => {
    await show(flow())
    const figure = screen.getByRole('figure', { name: 'Loan To Signing' })
    const said = within(figure)
      .getAllByRole('listitem')
      .map((item) => item.textContent)
    expect(said).toEqual([
      'Loan approved? Yes: Sign the SPA. No: Ask another bank.',
      'Sign the SPA (to come).',
      'Ask another bank.'
    ])
    expect(heardDiagram(flow())).toBe(`Loan To Signing. ${said.join(' ')}`)
    expect([...figure.querySelectorAll('svg text')].filter((t) => !t.closest('[aria-hidden="true"]'))).toEqual([])
    expect(within(figure).getByText('General Guide, Not From Your Records')).toBeTruthy()
  })

  it('says where each part of a timeline, a map and a matrix belongs', () => {
    const base = { ...flow(), edges: [] }
    expect(
      heardDiagram({ ...base, form: 'timeline', nodes: [node('a', 'Booked', { when: '2 Nov 2026', state: 'done' })] })
    ).toContain('2 Nov 2026: Booked (done).')
    expect(
      heardDiagram({ ...base, form: 'map', nodes: [node('a', 'Delays'), node('b', 'Loans', { parent: 'a' })] })
    ).toContain('Delays. Under it: Loans.')
    expect(
      heardDiagram({
        ...base,
        form: 'matrix',
        axes: { x: ['Easy', 'Hard'], y: ['Later', 'Now'] },
        nodes: [node('a', 'Call', { x: 'low', y: 'high' })]
      })
    ).toContain('Call: Easy, Now.')
  })

  it('says so when the picture cannot be copied', async () => {
    const error = vi.spyOn(notify, 'error').mockImplementation(() => '')
    // jsdom has neither a clipboard nor a canvas, as a browser that refuses has neither.
    await show(flow())
    fireEvent.click(screen.getByRole('button', { name: 'Copy Image' }))
    await waitFor(() => expect(error).toHaveBeenCalledWith('Could Not Copy. Use Save Image Instead.'))
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull()
  })

  it('builds once as it arrives', async () => {
    const animate = vi.fn()
    Element.prototype.animate = animate
    await show(flow())
    await waitFor(() => expect(animate).toHaveBeenCalled())
    const timings = animate.mock.calls.map(([, timing]) => timing as { delay: number; duration: number })
    expect(Math.max(...timings.map((t) => t.delay + t.duration))).toBeLessThanOrEqual(800)
  })

  it('shows whole under reduced motion', async () => {
    motion.reduce = true
    const animate = vi.fn()
    Element.prototype.animate = animate
    await show(flow())
    expect(animate).not.toHaveBeenCalled()
  })
})
