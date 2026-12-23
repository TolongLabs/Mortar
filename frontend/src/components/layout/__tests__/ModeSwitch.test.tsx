import { use, useEffect, useLayoutEffect, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { PersonaProvider } from '@/lib/persona'
import { ModeSwitch, useAiView } from '../ModeSwitch'

let go: ReturnType<typeof useNavigate>
/** Each view the switch showed, however briefly. */
let shown: string[]
/** The one switch, beside the page as in the app. */
function Sidebar() {
  const navigate = useNavigate()
  useEffect(() => {
    go = navigate
  })
  const [ai, onSwitch] = useAiView()
  useLayoutEffect(() => {
    shown.push(ai ? 'Mortar AI' : 'Dashboard')
  }, [ai])
  const [compact, setCompact] = useState(false)
  return (
    <>
      <ModeSwitch ai={ai} onSwitch={onSwitch} compact={compact} />
      <button onClick={() => setCompact(true)}>Collapse</button>
    </>
  )
}
/** A page that is drawn once `ready` settles. */
function Page({ name, ready }: { name: string; ready?: Promise<void> }) {
  if (ready) use(ready)
  return <h1>{name}</h1>
}
function open(path: string, dashboard?: Promise<void>) {
  shown = []
  render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <Sidebar />
        <Routes>
          <Route path="/ai" element={<Page name="Chat" />} />
          <Route path="*" element={<Page name="Overview" ready={dashboard} />} />
        </Routes>
      </PersonaProvider>
    </MemoryRouter>
  )
}

const word = (name: string) => screen.getByRole('link', { name })
const pill = () => document.querySelector<HTMLElement>('nav > [aria-hidden="true"]')!
/** The word the pill is under, and the word marked as the view. jsdom lays nothing out, so the class says where. */
const view = () => [
  pill().className.includes('translate-x-') ? 'Dashboard' : 'Mortar AI',
  document.querySelector('nav a[aria-current]')!.textContent
]
const at = (name: string) => [name, name]
const page = () => screen.getByRole('heading').textContent

describe('ModeSwitch', () => {
  it('moves one pill to the word in view on a click, Back and Forward', () => {
    open('/ai')
    const one = pill()
    expect(view()).toEqual(at('Mortar AI'))
    for (const [change, to] of [
      [() => fireEvent.click(word('Dashboard')), 'Dashboard'],
      [() => act(() => go(-1)), 'Mortar AI'],
      [() => act(() => go(1)), 'Dashboard']
    ] as const) {
      change()
      expect(view()).toEqual(at(to))
      expect(pill()).toBe(one)
    }
    expect(document.querySelectorAll('nav > [aria-hidden="true"]')).toHaveLength(1)
  })

  it('answers the press before the page it opens is drawn, and turns back when pressed again', async () => {
    let draw!: () => void
    open(
      '/ai',
      new Promise((resolve) => {
        draw = resolve
      })
    )
    await act(async () => void fireEvent.click(word('Dashboard')))
    expect(page()).toBe('Chat')
    expect(view()).toEqual(at('Dashboard'))
    await act(async () => void fireEvent.click(word('Mortar AI')))
    expect(view()).toEqual(at('Mortar AI'))
    await act(async () => void fireEvent.click(word('Dashboard')))
    await act(async () => draw())
    expect(page()).toBe('Overview')
    expect(view()).toEqual(at('Dashboard'))
  })

  it('stays when the press opens another tab', () => {
    open('/ai')
    // The browser follows the link itself here, which jsdom cannot.
    word('Dashboard').addEventListener('click', (e) => e.preventDefault())
    fireEvent.click(word('Dashboard'), { ctrlKey: true })
    expect(shown).toEqual(['Mortar AI'])
  })

  it('keeps the focus on the one button of a collapsed rail', () => {
    open('/chase')
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }))
    const button = word('Go To Mortar AI')
    button.focus()
    fireEvent.click(button)
    expect(page()).toBe('Chat')
    expect(document.activeElement).toBe(word('Go To Dashboard'))
    expect(word('Go To Dashboard')).toBe(button)
  })
})
