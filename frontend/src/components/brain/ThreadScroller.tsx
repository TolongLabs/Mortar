/** A thread's scrolling box: it follows arriving words only while the person is at the bottom. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Chat } from './chatSessions'

/** How close to the bottom counts as being there again. */
const NEAR_PX = 40

const gapBelow = (box: HTMLElement) => box.scrollHeight - box.scrollTop - box.clientHeight

/** Where the box scrolls to so its newest turn is at the top. Its scroll padding is the room kept above that turn. */
function newestTop(box: HTMLElement): number {
  const turns = box.querySelectorAll('[data-turn]')
  const newest = turns[turns.length - 1]
  if (!newest) return box.scrollTop
  const above = parseFloat(getComputedStyle(box).scrollPaddingTop) || 0
  return box.scrollTop + newest.getBoundingClientRect().top - box.getBoundingClientRect().top - above
}

export function ThreadScroller({ chat, className, children }: { chat: Chat; className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  /** Where the box was last seen, so a move upwards is known to be the person's. */
  const lastTop = useRef(0)
  const [away, setAway] = useState(false)

  const settle = () => {
    const box = ref.current!
    const gap = gapBelow(box)
    if (gap <= 1) following.current = true
    else if (box.scrollTop < lastTop.current) following.current = false
    else if (gap <= NEAR_PX) following.current = true
    lastTop.current = box.scrollTop
    setAway(!following.current)
  }

  /** Puts the newest turn at the top of the box, and follows it only when all of it fits. */
  const place = () => {
    const box = ref.current!
    // Only the thread scrolls: `scrollIntoView` would move the whole window too.
    box.scrollTop = newestTop(box)
    // A turn taller than the box is read from its first line, so nothing is followed yet.
    following.current = gapBelow(box) <= NEAR_PX
    lastTop.current = box.scrollTop
    setAway(!following.current)
  }

  const end = () => {
    const box = ref.current!
    following.current = true
    box.scrollTop = box.scrollHeight
    lastTop.current = box.scrollTop
    setAway(false)
  }

  // Empty is left out, so sending a question is not itself a new word to follow.
  const words = chat.pending?.answer?.text || undefined
  const checks = chat.pending?.tools.length || undefined
  // These drawings lead with what they show, a row's answer is one drawing, and the threads' cards are under the words,
  // so those turns are read from the top rather than followed to their end.
  const last = chat.pending ?? chat.turns[chat.turns.length - 1]
  const fromTop =
    !!last?.about ||
    !!last?.blocks?.some((b) =>
      ['analysis', 'projection', 'what_if', 'figures', 'diagram', 'document', 'thread_ask'].includes(b.kind)
    )

  /** Such a turn, and whether its drawing is there yet. */
  const topOf = fromTop && `${chat.id} ${last.id} ${!!last.blocks?.length}`

  // A question just sent goes to the top. A chat just opened, or its saved turns just read, shows its end, where the
  // suggested questions are, so the page and the Ask window open one thread alike.
  const asked = chat.pending?.id
  const opened = `${chat.id} ${chat.history === 'loaded'}`
  const turns = chat.turns.length
  const placed = useRef<{ opened: string; asked?: number }>(undefined)
  /** The number of turns it opened on, until a question is asked: none of them is a new answer to read from its top. */
  const openedOn = useRef(-1)
  const topped = useRef<string | false>(false)
  useLayoutEffect(() => {
    const was = placed.current
    placed.current = { opened, asked }
    const opening = was?.opened !== opened
    // The answer ending is neither: nothing moves to the top of its turn then.
    if (!opening && (asked === undefined || asked === was.asked)) return
    openedOn.current = asked === undefined ? turns : -1
    // A page opens on its first question, so one with no answer yet was only just sent.
    if (opening && (asked === undefined || words)) end()
    else place()
  }, [opened, asked, words, turns])
  useLayoutEffect(() => {
    const box = ref.current!
    // A move up whose scroll event has not arrived yet still counts.
    if (box.scrollTop < lastTop.current && gapBelow(box) > 1) following.current = false
    // Once for its question and once for its drawing: later words do not pull a person who has moved on back up.
    const seen = topped.current === topOf
    topped.current = topOf
    if (following.current && topOf && turns !== openedOn.current) {
      if (!seen) return place()
      return void (lastTop.current = box.scrollTop)
    }
    if (following.current) box.scrollTop = box.scrollHeight
    lastTop.current = box.scrollTop
    setAway(!following.current && gapBelow(box) > 1)
  }, [words, checks, topOf, turns])

  // The question box grows with its page pill, an image or a long question. The end of the thread stays just above it.
  // The side pane, the sidebar and the window change the width, and the words wrap again. The browser keeps the line
  // being read in its place; an answer being followed is followed on.
  const follows = chat.pending !== null && !fromTop
  useEffect(() => {
    const box = ref.current!
    let { clientWidth: width, clientHeight: height } = box
    const watch = new ResizeObserver(() => {
      const shorter = height - box.clientHeight
      height = box.clientHeight
      if (following.current && shorter > 0) box.scrollTop += shorter
      if (box.clientWidth === width) return void (lastTop.current = box.scrollTop)
      width = box.clientWidth
      if (following.current && follows) box.scrollTop = box.scrollHeight
      following.current = gapBelow(box) <= NEAR_PX
      lastTop.current = box.scrollTop
      setAway(!following.current)
    })
    watch.observe(box)
    return () => watch.disconnect()
  }, [follows])

  const jump = () => {
    end()
    // The button goes away, so the keyboard lands on the newest turn instead of the top of the page.
    const drawn = ref.current!.querySelectorAll<HTMLElement>('[data-turn]')
    drawn[drawn.length - 1]?.focus({ preventScroll: true })
  }

  const started = turns > 0 || chat.pending !== null

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={ref}
        data-thread=""
        tabIndex={-1}
        onScroll={settle}
        className={cn('min-h-0 flex-1 overflow-y-auto outline-none', className)}
      >
        {children}
      </div>
      {away && started && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={jump}
          className="absolute bottom-2 left-1/2 h-8 -translate-x-1/2 gap-1 rounded-full bg-v2-surface px-3 text-[12px] font-medium leading-4 text-v2-text shadow-v2-raised hover:bg-v2-hover"
        >
          <ArrowDown aria-hidden="true" className="size-3.5" />
          Jump To Latest
        </Button>
      )}
    </div>
  )
}
