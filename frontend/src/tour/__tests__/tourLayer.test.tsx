import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TourStepBar } from '@/tour/TourStepBar'
import { TOUR_LAYER_Z, TOUR_TOP_Z_CLASS } from '@/tour/tourLayer'
import type { TourStep } from '@/tour/tourSteps'

Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false

const steps: TourStep[] = [
  { label: 'Overview', route: '/chase', target: '[data-tour="a"]', caption: 'One' },
  { label: 'My Queue', route: '/chase', target: '[data-tour="b"]', caption: 'Two' }
]
const SRC = join(__dirname, '..', '..')
const TOUR_DIR = join(__dirname, '..')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (path === TOUR_DIR) return []
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path)
    return path.endsWith('.tsx') || path.endsWith('.ts') ? [path] : []
  })
}

function renderBar() {
  return render(
    <TourStepBar
      steps={steps}
      index={0}
      onGoTo={() => {}}
      onEnd={() => {}}
      persona="sales-admin"
      onSwitchRole={() => {}}
    />
  )
}

function bookmark() {
  return screen.getByRole('button', { name: 'Tour, Step 1 Of 2' })
}

function nav() {
  return screen.getByRole('navigation', { name: 'Walkthrough Progress', hidden: true })
}

function bodyStyles() {
  return {
    bodyOverflow: document.body.style.overflow,
    bodyPaddingRight: document.body.style.paddingRight,
    bodyMarginRight: document.body.style.marginRight,
    rootOverflow: document.documentElement.style.overflow,
    rootPaddingRight: document.documentElement.style.paddingRight,
    rootMarginRight: document.documentElement.style.marginRight,
    // A modal Radix menu marks the body scroll-locked and sets pointer-events: none on it.
    scrollLocked: document.body.hasAttribute('data-scroll-locked'),
    bodyPointerEvents: document.body.style.pointerEvents
  }
}

describe('tour layer', () => {
  beforeEach(() => {
    for (const el of [document.body, document.documentElement]) {
      el.style.removeProperty('overflow')
      el.style.removeProperty('padding-right')
      el.style.removeProperty('margin-right')
    }
  })

  afterEach(() => {
    vi.useRealTimers()
    for (const el of [document.body, document.documentElement]) {
      el.style.removeProperty('overflow')
      el.style.removeProperty('padding-right')
      el.style.removeProperty('margin-right')
    }
  })

  it('puts the tour layer above every z literal used outside the tour folder', () => {
    expect(TOUR_TOP_Z_CLASS).toBe(`z-[${TOUR_LAYER_Z}]`)
    const offenders: string[] = []
    for (const file of sources(SRC)) {
      for (const match of readFileSync(file, 'utf8').matchAll(/z-\[(\d+)\]/g)) {
        if (Number(match[1]) >= TOUR_LAYER_Z) offenders.push(`${relative(SRC, file)}: ${match[0]}`)
      }
    }
    expect(offenders).toEqual([])
    expect(TOUR_LAYER_Z).toBeGreaterThan(10000)
  })

  it('draws the bar, the bookmark tab and the open Select content at the top layer', async () => {
    renderBar()
    expect(bookmark().parentElement?.classList.contains(TOUR_TOP_Z_CLASS)).toBe(true)
    expect(bookmark().parentElement?.classList.contains('pointer-events-auto')).toBe(true)
    expect(bookmark().classList.contains(TOUR_TOP_Z_CLASS)).toBe(true)
    expect(nav().classList.contains(TOUR_TOP_Z_CLASS)).toBe(true)

    act(() => bookmark().focus())
    await waitFor(() => expect(nav().classList.contains('pointer-events-auto')).toBe(true))
    fireEvent.keyDown(screen.getByRole('button', { name: 'Switch Role' }), { key: 'Enter' })
    const listbox = await screen.findByRole('menu')
    expect(listbox.classList.contains(TOUR_TOP_Z_CLASS)).toBe(true)
  })

  it('does not lock or shift the page when the step list or the role Select opens', async () => {
    renderBar()
    const before = bodyStyles()
    fireEvent.click(bookmark())
    fireEvent.click(screen.getByRole('button', { name: 'Show All Steps' }))
    expect(screen.getByRole('list')).toBeTruthy()
    expect(bodyStyles()).toEqual(before)
    expect(document.body.style.overflow).not.toBe('hidden')

    fireEvent.keyDown(screen.getByRole('button', { name: 'Switch Role' }), { key: 'Enter' })
    expect(await screen.findByRole('menuitemradio', { name: 'Manager' })).toBeTruthy()
    expect(bodyStyles()).toEqual(before)
    expect(document.documentElement.style.overflow).not.toBe('hidden')
  })

  it('does not leave focus in the bar after the pointer moves off', () => {
    vi.useFakeTimers()
    const { container } = renderBar()
    const wrapper = container.firstElementChild as HTMLElement
    fireEvent.mouseOver(wrapper)
    const next = screen.getByRole('button', { name: 'Next', hidden: true })
    act(() => next.focus())
    expect(document.activeElement).toBe(next)
    fireEvent.mouseOut(wrapper)
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(document.activeElement).not.toBe(next)
    expect(nav().hasAttribute('inert')).toBe(true)
  })
})
