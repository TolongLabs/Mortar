import { useEffect, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { PersonaProvider } from '@/lib/persona'
import { ModeSwitch } from '../ModeSwitch'

const motion = vi.hoisted(() => ({ reduce: false }))
vi.mock('framer-motion', async (actual) => ({
  ...(await actual<typeof import('framer-motion')>()),
  useReducedMotion: () => motion.reduce
}))

/** Where each word's half of the switch starts. jsdom lays nothing out, so the test says. */
const LEFT = { 'Mortar AI': 0, Dashboard: 100 }

let go: ReturnType<typeof useNavigate>
/** Each view is its own shell with its own switch, as in the app. */
function Shell({ view }: { view: string }) {
  const navigate = useNavigate()
  useEffect(() => {
    go = navigate
  })
  const [compact, setCompact] = useState(false)
  return (
    <section aria-label={view}>
      <ModeSwitch compact={compact} />
      <button onClick={() => setCompact(true)}>Collapse</button>
    </section>
  )
}
function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <PersonaProvider>
        <Routes>
          <Route path="/ai" element={<Shell key="ai" view="Mortar AI" />} />
          <Route path="*" element={<Shell key="dashboard" view="Dashboard" />} />
        </Routes>
      </PersonaProvider>
    </MemoryRouter>
  )
}

const word = (name: string) => screen.getByRole('link', { name })
const pill = () => document.querySelector<HTMLElement>('nav [aria-hidden="true"]')!
/** The word the pill belongs to. */
const under = () => pill().closest('a')!.textContent
/** How far the pill is drawn from its own word. */
const offset = () => Number(/translate(?:3d|X)\((-?[\d.]+)px/.exec(pill().style.transform)?.[1] ?? 0)
const wait = (ms: number) => act(() => new Promise((resolve) => setTimeout(resolve, ms)))
/** Every place the pill is drawn while it settles. */
async function drawn() {
  const seen: number[] = []
  for (let i = 0; i < 30; i++) {
    seen.push(offset())
    await wait(10)
  }
  return seen
}

beforeEach(() => {
  motion.reduce = false
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const left = LEFT[this.closest('nav a')?.textContent as keyof typeof LEFT] ?? 0
    // A collapsed rail holds the words 6 px further along.
    return new DOMRect(this.closest('[inert]') ? left + 6 : left, 0, 100, 28)
  })
})
afterEach(async () => {
  cleanup()
  // The next visit is a later frame, as in the browser.
  await wait(50)
  vi.restoreAllMocks()
})

describe('ModeSwitch pill', () => {
  it('slides from the word it left to the word it is on, on a click, Back and Forward', async () => {
    open('/ai')
    await wait(50)
    for (const [change, to, from] of [
      [() => fireEvent.click(word('Dashboard')), 'Dashboard', -100],
      [() => act(() => go(-1)), 'Mortar AI', 100],
      [() => act(() => go(1)), 'Dashboard', -100]
    ] as const) {
      change()
      expect(under()).toBe(to)
      const seen = await drawn()
      // From the other word, always closer, and then still.
      expect(Math.max(...seen.map((x) => x * Math.sign(from)))).toBeGreaterThan(50)
      const path = seen.slice(seen.findIndex((x) => x !== 0)).map(Math.abs)
      expect(path).toEqual([...path].sort((a, b) => b - a))
      expect(path.at(-1)).toBe(0)
    }
  })

  it('ends on the last word pressed after quick repeats', async () => {
    open('/ai')
    await wait(50)
    for (const name of ['Dashboard', 'Mortar AI', 'Dashboard', 'Mortar AI', 'Dashboard']) {
      fireEvent.click(word(name))
      await wait(40)
    }
    await wait(300)
    expect(document.querySelectorAll('nav [aria-hidden="true"]')).toHaveLength(1)
    expect([under(), offset()]).toEqual(['Dashboard', 0])
  })

  it.each([
    ['/ai', 'Mortar AI'],
    ['/chase', 'Dashboard']
  ])('is in place at once on a direct visit to %s', async (path, name) => {
    open(path)
    expect(under()).toBe(name)
    expect(new Set(await drawn())).toEqual(new Set([0]))
  })

  it('stays under its word while the rail collapses', async () => {
    open('/chase')
    await wait(50)
    fireEvent.click(screen.getByRole('button', { name: 'Collapse' }))
    expect(new Set(await drawn())).toEqual(new Set([0]))
  })

  it('is in place at once with reduced motion', async () => {
    motion.reduce = true
    open('/ai')
    await wait(50)
    fireEvent.click(word('Dashboard'))
    expect(under()).toBe('Dashboard')
    expect(new Set(await drawn())).toEqual(new Set([0]))
  })
})
