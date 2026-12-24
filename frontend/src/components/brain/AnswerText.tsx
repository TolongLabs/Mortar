/**
 * An answer's words as React elements, never as HTML. Only the newest piece fades in, and a finished block keeps its
 * nodes while the rest arrives.
 */
import { Fragment, memo, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Link } from 'react-router-dom'
import { boxWord, parseAnswer, runsOf, type List, type Span } from './parseAnswer'

/** Any letter case and any hyphen a model may write, as the server's gate reads an id. */
const BOOKING_ID = /(BK[-\u2010-\u2013]\d{3,})/i
const FADE = 'motion-safe:animate-[ask-words-in_200ms_ease-out]'
/** A column keeps a readable width, so a wide table scrolls instead of squeezing its words. */
const CELL = 'w-max max-w-56 [overflow-wrap:break-word]'

export const AnswerText = memo(function AnswerText({
  text,
  partial = false,
  fresh = 0,
  linkable,
  onNavigate
}: {
  text: string
  /** Still arriving, or stopped part way. */
  partial?: boolean
  /** How many characters at the end are the newest piece. */
  fresh?: number
  /** The bookings the server said this answer may name. No other id becomes a link. */
  linkable: readonly string[]
  onNavigate?: () => void
}) {
  const freshFrom = fresh ? text.length - fresh : Infinity

  const faded = (at: number, words: string): ReactNode => {
    const cut = Math.max(0, freshFrom - at)
    if (cut >= words.length) return words
    return (
      <>
        {words.slice(0, cut)}
        <span key={text.length} data-fresh="" className={FADE}>
          {words.slice(cut)}
        </span>
      </>
    )
  }

  const inline = (span: Span): ReactNode =>
    runsOf(span, text, partial).map((run) => {
      let at = run.at
      const parts = run.text.split(BOOKING_ID).map((words, i) => {
        const from = at
        at += words.length
        const id = i % 2 ? `BK-${words.slice(3)}` : null
        if (!id || !linkable.includes(id)) return <Fragment key={i}>{faded(from, words)}</Fragment>
        return (
          <Link
            key={i}
            to={`/bookings/${id}`}
            onClick={onNavigate}
            className="whitespace-nowrap rounded-v2-sm text-v2-link underline outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
          >
            {faded(from, words)}
          </Link>
        )
      })
      return run.bold ? (
        <strong key={run.at} className="font-medium">
          {parts}
        </strong>
      ) : (
        <Fragment key={run.at}>{parts}</Fragment>
      )
    })

  const lines = (spans: Span[]) =>
    spans.map((span, i) => (
      <Fragment key={span.at}>
        {i > 0 && '\n'}
        {inline(span)}
      </Fragment>
    ))

  const list = (block: List, nested = false) => {
    const Tag = block.kind
    const marker = block.kind === 'ol' ? 'list-decimal' : nested ? 'list-[circle]' : 'list-disc'
    return (
      <Tag
        key={block.at}
        start={block.kind === 'ol' ? block.start : undefined}
        className={`flex flex-col gap-1 pl-6 ${marker} ${nested ? 'mt-1' : ''}`}
      >
        {block.items.map((item) => (
          <li key={item.at} className={item.done === null ? undefined : 'relative list-none'}>
            {item.done !== null && (
              <>
                <span
                  aria-hidden="true"
                  data-box={item.done ? 'done' : 'todo'}
                  className="absolute top-[5px] -left-[22px] flex size-4 items-center justify-center rounded-[4px] border border-v2-text-muted"
                >
                  {item.done && <Check className="size-3" />}
                </span>
                <span className="sr-only">{boxWord(item.done)}: </span>
              </>
            )}
            {lines(item.lines)}
            {item.sub.map((sub) => list(sub, true))}
          </li>
        ))}
      </Tag>
    )
  }

  return (
    <div className="v2-body flex min-w-0 flex-col gap-3 text-[16px] leading-[26px] tracking-[-0.005em] text-v2-text [overflow-wrap:anywhere]">
      {parseAnswer(text, partial).map((block) => {
        if (block.kind === 'h')
          return (
            <h3 key={block.at} className="mt-2 text-[16px] leading-6 font-medium text-pretty first:mt-0">
              {inline(block.text)}
            </h3>
          )
        if (block.kind === 'quote')
          return (
            <blockquote
              key={block.at}
              className="border-l border-v2-strong pl-3 whitespace-pre-line text-v2-text-secondary"
            >
              {lines(block.lines)}
            </blockquote>
          )
        if (block.kind === 'p')
          return (
            <p key={block.at} className="whitespace-pre-line">
              {lines(block.lines)}
            </p>
          )
        if (block.kind === 'table')
          return (
            // A wide table scrolls inside itself, so the keyboard needs to reach it.
            <div
              key={block.at}
              role="group"
              aria-label="Table"
              tabIndex={0}
              className="max-w-full overflow-x-auto rounded-v2-sm outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
            >
              <table className="w-full border-collapse text-left text-[15px] leading-[22px] [overflow-wrap:normal]">
                <thead>
                  <tr className="border-b border-v2-hairline">
                    {block.head.map((cell, i) => (
                      <th key={i} scope="col" className="py-2 pr-4 font-medium last:pr-0">
                        <div className={CELL}>{inline(cell)}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {block.rows.map((row) => (
                    <tr
                      key={row.at}
                      // A row arrives whole, with the newline that ends it.
                      className={`border-b border-v2-hairline last:border-0 ${row.end >= freshFrom ? FADE : ''}`}
                    >
                      {row.cells.map((cell, i) => (
                        <td key={i} className="py-2 pr-4 align-top last:pr-0">
                          <div className={CELL}>{inline(cell)}</div>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        return list(block)
      })}
    </div>
  )
})
