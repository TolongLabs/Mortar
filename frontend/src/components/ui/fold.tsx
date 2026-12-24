/**
 * The app's one fold (docs/DESIGN.md, Motion Rules): its row grows and shrinks while the content fades. Pressing again
 * halfway turns it round. While it closes, the content is out of the tab order and keeps its words; once closed it is
 * hidden. Reduced motion opens and closes it at once.
 */
import { useContext, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react'
import { PresenceContext, usePresence } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Fold({
  open,
  keep = false,
  appear = false,
  onClosed,
  className,
  children,
  ...props
}: {
  open: boolean
  /** Keep the content mounted while closed, for a form that must not lose what was typed. */
  keep?: boolean
  /** Unfold on the first render too, for a row that is added open. */
  appear?: boolean
  onClosed?: () => void
} & HTMLAttributes<HTMLDivElement>) {
  const box = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(open)
  // Open since the first render, so there is nothing to play.
  const [still, setStill] = useState(open && !appear)
  if (open && !shown) setShown(true)
  if (!open && still) setStill(false)

  useLayoutEffect(() => {
    if (open || !shown) return
    let current = true
    const close = () => {
      if (!current) return
      setShown(false)
      onClosed?.()
    }
    // Nothing runs under reduced motion, so the content goes at once.
    const running = box.current?.getAnimations?.() ?? []
    if (running.length === 0) close()
    else void Promise.allSettled(running.map((animation) => animation.finished)).then(close)
    return () => {
      current = false
    }
  }, [open, shown, onClosed])

  return (
    <div
      ref={box}
      {...props}
      hidden={!shown}
      inert={!open}
      className={cn(
        'grid min-w-0 grid-cols-1 transition-[grid-template-rows,opacity] motion-reduce:transition-none!',
        open
          ? 'grid-rows-[1fr] opacity-100 duration-[var(--motion-base)] ease-[var(--ease-out)]'
          : 'grid-rows-[0fr] opacity-0 duration-[var(--motion-fast)] ease-[var(--ease-in)]',
        !still && 'starting:grid-rows-[0fr] starting:opacity-0',
        className
      )}
    >
      {/* Clipped only while it moves, so a focus ring is never cut off once it is open. */}
      <div
        className={cn(
          'min-h-0 min-w-0',
          open
            ? '[transition:overflow_0s_linear_var(--motion-base)_allow-discrete] motion-reduce:transition-none!'
            : 'overflow-clip',
          open && !still && 'starting:overflow-clip'
        )}
      >
        {(shown || keep) && children}
      </div>
    </div>
  )
}

/** The chevron of a fold's button: it turns as the fold opens. */
export function FoldChevron({ open, className }: { open: boolean; className?: string }) {
  return (
    <ChevronDown
      aria-hidden="true"
      className={cn('shrink-0 transition-transform duration-[var(--motion-fast)]', open && 'rotate-180', className)}
    />
  )
}

/** A table row that folds: each cell folds its own content, so the table stays a table. */
export function FoldRow({
  open,
  cells,
  className
}: {
  open: boolean
  cells: { content: ReactNode; className?: string; colSpan?: number }[]
  className?: string
}) {
  const [shown, setShown] = useState(open)
  const [still] = useState(open)
  if (open && !shown) setShown(true)
  if (!shown) return null
  return (
    <tr inert={!open} className={className}>
      {cells.map(({ content, className: cell, colSpan }, index) => (
        <td key={index} colSpan={colSpan} className="p-0!">
          <Fold open={open} appear={!still} onClosed={() => setShown(false)}>
            <div className={cell}>{content}</div>
          </Fold>
        </td>
      ))}
    </tr>
  )
}

/** A list row inside `AnimatePresence initial={false}`: it unfolds when added and folds away when removed. */
export function FoldItem({ className, children }: { className?: string; children: ReactNode }) {
  const [present, remove] = usePresence()
  const first = useContext(PresenceContext)?.initial === false
  return (
    <Fold open={present} appear={!first} onClosed={remove ?? undefined} className={className}>
      {/* The row's own parts answer to the page, not to the list. */}
      <PresenceContext.Provider value={null}>{children}</PresenceContext.Provider>
    </Fold>
  )
}
