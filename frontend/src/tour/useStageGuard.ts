/**
 * During the tour the page is a stage: it draws and scrolls, but nothing on it
 * reacts to the person, except the one button a step lights and a part it lets
 * them explore. Pressing the button moves the story on, as the card's own does. The tour's own clicks on the
 * page (`onStage`) pass through.
 */
import { useLayoutEffect, useRef, type RefObject } from 'react'

let directing = false

/** Runs the tour's own action on the page, past the guard. */
export function onStage(act: () => void) {
  directing = true
  try {
    act()
  } finally {
    directing = false
  }
}

/** The keys that press the story's own buttons. */
const STORY_KEYS = new Set(['Enter', ' '])

const PRESSES = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'click',
  'auxclick',
  'dblclick',
  'submit',
  'dragstart',
  'dragover',
  'drop',
  // Hover too: no tooltip or highlight outside a part to explore answers the pointer.
  'pointerover',
  'pointermove',
  'pointerout',
  'mouseover',
  'mousemove',
  'mouseout'
] as const

export function useStageGuard({
  overlay,
  lit,
  inPlace,
  explore,
  onNext,
  onBack,
  onEnd
}: {
  /** The tour's own card and bar, which work as normal. */
  overlay: RefObject<HTMLElement | null>
  /** The button on the page this step lights, if any. */
  lit: string | undefined
  /** When true, clicking the lit button lets the page handle it instead of advancing right away. */
  inPlace?: boolean
  /** A part of the page the person may point at, such as the map. */
  explore?: string
  onNext: () => void
  onBack: () => void
  onEnd: () => void
}) {
  const latest = useRef({ lit, inPlace, explore, onNext, onBack, onEnd })
  useLayoutEffect(() => {
    latest.current = { lit, inPlace, explore, onNext, onBack, onEnd }
  })

  // Bound before the page's own effects run, so on a page opened fresh the guard hears every event first.
  useLayoutEffect(() => {
    const own = (node: EventTarget | null) => node instanceof Node && overlay.current?.contains(node) === true
    const within = (node: EventTarget | null, part: string | undefined) =>
      !!part && node instanceof Element && !!node.closest(part)
    const swallow = (event: Event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
    }

    const onPress = (event: Event) => {
      if (directing || own(event.target)) return
      const { lit, inPlace, explore, onNext } = latest.current
      // The pointer leaves the page for the story: without this the story never hears it arrive.
      if (event instanceof MouseEvent && event.type.endsWith('out') && own(event.relatedTarget)) return
      const hitLit = within(event.target, lit)
      if (inPlace && hitLit) return
      if (within(event.target, explore)) {
        // A press on the part's background would drop focus out of the story.
        if (event.type === 'mousedown') event.preventDefault()
        return
      }
      swallow(event)
      if (event.type === 'click' && hitLit) onNext()
    }

    // An open dialog on the page pulls focus back to itself, so it must not hear focus leave it for the story.
    // Focus arriving in the story is stopped by the story's own layer, after the story has heard it.
    // A page part that takes focus by itself, such as a dialog the story opened, hands it back to the story.
    const onFocus = (event: FocusEvent) => {
      if (within(event.target, latest.current.explore)) return
      if (event.type === 'focusout' && !own(event.target) && own(event.relatedTarget)) event.stopPropagation()
      if (event.type !== 'focusin' || own(event.target)) return
      queueMicrotask(() => {
        if (own(document.activeElement)) return
        overlay.current?.querySelector<HTMLElement>('[data-tour-next]')?.focus({ preventScroll: true })
      })
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (directing) return
      const { explore, onNext, onBack, onEnd } = latest.current
      const inside = own(event.target) || within(event.target, explore)
      if (event.key === 'Escape') {
        swallow(event)
        onEnd()
      } else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        swallow(event)
        if (event.key === 'ArrowRight') onNext()
        else onBack()
      } else if (event.key === 'Tab') {
        swallow(event)
        const stops = [
          ...(overlay.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? []),
          ...(explore ? document.querySelectorAll<HTMLElement>(`${explore} button`) : [])
        ].filter((stop) => !stop.closest('[inert]'))
        if (!stops.length) return
        const at = stops.indexOf(document.activeElement as HTMLElement)
        stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus()
      } else if (!inside || !STORY_KEYS.has(event.key) || event.ctrlKey || event.metaKey || event.altKey) {
        // The story's own buttons need only Enter and Space; any other key could be a page shortcut.
        event.stopImmediatePropagation()
      }
    }

    // The page still scrolls under the wheel, but no part of it hears the wheel, such as the Sales Chart's zoom.
    const onWheel = (event: Event) => {
      if (!own(event.target)) event.stopImmediatePropagation()
    }

    for (const type of PRESSES) window.addEventListener(type, onPress, true)
    window.addEventListener('focusin', onFocus, true)
    window.addEventListener('focusout', onFocus, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('wheel', onWheel, { capture: true, passive: true })
    return () => {
      for (const type of PRESSES) window.removeEventListener(type, onPress, true)
      window.removeEventListener('focusin', onFocus, true)
      window.removeEventListener('focusout', onFocus, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('wheel', onWheel, true)
    }
  }, [overlay])
}
