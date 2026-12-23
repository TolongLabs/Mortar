/**
 * The part of the sidebar under Search, the only part the two views do not share. On the way to the dashboard Today
 * leaves, Add and Ask slide out from behind the search bar, and the page links follow them down. The way back is the
 * same play in reverse, so pressing the other view halfway turns it round from where it is. Every piece moves by
 * transform and opacity alone, so it keeps its pace while the page beside it is drawn.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

const PLAY_MS = 300
/** Each link starts this long after the one above it, and the last one ends the play. */
const CASCADE_MS = 8
const LINK_MS = 120
const EASE_OUT = 'cubic-bezier(0.2, 0.7, 0.3, 1)'
const EASE_IN = 'cubic-bezier(0.4, 0, 1, 1)'
const EASE_IN_OUT = 'cubic-bezier(0.4, 0, 0.2, 1)'
/** Add and Ask start this far up: exactly behind the search bar, 4 px above them. */
const BEHIND_SEARCH = 'translateY(-36px)'
const AT_REST = 'translateY(0)'

/** Starts the way to the dashboard, or the same way back to Mortar AI. */
function start(threads: Element, pages: Element, ai: boolean): Animation[] {
  /** Moves one piece between two moments. Every piece runs the whole play, so all of them can turn round at once. */
  const move = (piece: Element, from: Keyframe, to: Keyframe, begin: number, end: number, easing: string) =>
    piece.animate([from, { ...from, offset: begin / PLAY_MS, easing }, { ...to, offset: end / PLAY_MS }, to], {
      duration: PLAY_MS,
      fill: 'both',
      direction: ai ? 'reverse' : 'normal'
    })
  const shown = { transform: AT_REST, opacity: 1 }
  const links = [...pages.querySelectorAll('[data-group] > *')]
  const first = PLAY_MS - LINK_MS - CASCADE_MS * (links.length - 1)
  return [
    ...[...threads.children].map((piece) =>
      move(piece, shown, { transform: 'translateY(-8px)', opacity: 0 }, 0, 80, EASE_IN)
    ),
    move(pages.firstElementChild!, { transform: BEHIND_SEARCH }, { transform: AT_REST }, 60, 200, EASE_OUT),
    ...links.map((link, i) => {
      const begin = first + i * CASCADE_MS
      return move(link, { transform: 'translateY(-12px)', opacity: 0 }, shown, begin, begin + LINK_MS, EASE_IN_OUT)
    })
  ]
}

export function SidebarViews({
  ai,
  still,
  threads,
  pages
}: {
  /** Mortar AI is in view, and not the dashboard. */
  ai: boolean
  /** Swaps at once: a collapsed rail, the drawer, or reduced motion. */
  still: boolean
  /** Mortar AI's part: one element, whose children leave together. */
  threads: ReactNode
  /** The dashboard's part: Add and Ask first, then the page links in their `data-group`s. */
  pages: ReactNode
}) {
  const [seen, setSeen] = useState(ai)
  const [moving, setMoving] = useState(false)
  if (seen !== ai) {
    setSeen(ai)
    setMoving(true)
  }
  if (moving && still) setMoving(false)

  const threadsRef = useRef<HTMLDivElement>(null)
  const pagesRef = useRef<HTMLDivElement>(null)
  const play = useRef<Animation[]>([])
  useLayoutEffect(() => {
    const last = play.current
    const played = last[0]?.currentTime
    for (const piece of last) piece.cancel()
    play.current = moving ? start(threadsRef.current!.firstElementChild!, pagesRef.current!, ai) : []
    if (!moving) return
    // Turned round halfway, it goes back over what was played.
    if (typeof played === 'number') for (const piece of play.current) piece.currentTime = PLAY_MS - played
    play.current[0]!.onfinish = () => setMoving(false)
  }, [ai, moving])

  return (
    <div className="relative min-h-0 flex-1">
      {(ai || moving) && (
        <div ref={threadsRef} inert={!ai} className="absolute inset-0 flex flex-col">
          {threads}
        </div>
      )}
      {(!ai || moving) && (
        <div ref={pagesRef} inert={ai} className="absolute inset-0 flex flex-col">
          {pages}
        </div>
      )}
    </div>
  )
}
