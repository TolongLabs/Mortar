import { useEffect, useLayoutEffect, type RefObject } from 'react'

/**
 * What a new chat's first view gives up when its height runs out, first to last. Each part hides or shortens itself by
 * `group-data-[gone~=...]/pane`. With `cards` the button that opens the same lists shows in their place. The heading only
 * gets smaller.
 */
const GIVES_WAY = ['threads', 'row-3', 'row-2', 'rows', 'pictures', 'questions', 'cards', 'title'] as const

/** One line of the question field. */
const LINE_PX = 22

/** Takes parts away until the rest fits, and in the end lets the question field scroll sooner. Nothing is painted between. */
function fit(pane: HTMLElement) {
  const field = pane.querySelector('textarea')!
  const { scrollTop } = field
  const over = () => pane.scrollHeight - pane.clientHeight
  pane.style.removeProperty('--field')
  pane.dataset.gone = ''
  for (const part of GIVES_WAY) {
    if (over() <= 0) break
    pane.dataset.gone += ` ${part}`
  }
  if (over() > 0) pane.style.setProperty('--field', `${Math.max(LINE_PX, field.clientHeight - over())}px`)
  field.scrollTop = scrollTop
}

/** Keeps a chat with nothing asked yet inside its pane, from the room there is and not from the window's size. */
export function useFit(pane: RefObject<HTMLElement | null>, on: boolean) {
  // A new draft, photo, heading or list all come with a render.
  useLayoutEffect(() => {
    if (on) fit(pane.current!)
  })
  useEffect(() => {
    const box = pane.current!
    if (!on) return
    // The window, a font that arrives late and larger text do not.
    const watch = new ResizeObserver(() => fit(box))
    for (const part of [box, ...box.querySelectorAll('[data-fit]')]) watch.observe(part)
    return () => {
      watch.disconnect()
      delete box.dataset.gone
      box.style.removeProperty('--field')
    }
  }, [pane, on])
}
