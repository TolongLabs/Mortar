/** A piece of writing the person will use elsewhere, to read, edit and copy. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Copy, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { FoldChevron } from '@/components/ui/fold'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/components/ui/toastConfig'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { DocumentBlock as DocumentBlockData } from '@/lib/api'
import { IconButton } from './AnswerActions'
import { answerHtml, copyRich, escapeHtml } from './answerHtml'
import { AnswerText } from './AnswerText'
import { BlockFrame } from './DrawingBlock'
import { readableAnswer } from './parseAnswer'

export const heardDocument = ({ title }: DocumentBlockData): string => `${title} is ready to copy.`

const FORMS: Record<DocumentBlockData['form'], string> = {
  email: 'Email',
  message: 'Message',
  memo: 'Memo',
  report: 'Report',
  checklist: 'Checklist',
  agenda: 'Agenda',
  minutes: 'Minutes',
  procedure: 'Procedure'
}

/** A body taller than this folds. The slack saves a fold that would hide a line or two. */
const FOLDED_PX = 420
const SLACK_PX = 40
const COPIED_MS = 2000
const NO_LINKS: readonly string[] = []

export function DocumentBlock({ block }: { block: DocumentBlockData }) {
  const [edited, setEdited] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [tall, setTall] = useState(false)
  const [open, setOpen] = useState(false)
  const body = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const edit = useRef<HTMLButtonElement>(null)
  const wasEditing = useRef(false)
  const text = edited ?? block.body
  const changed = text !== block.body

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  useEffect(() => {
    if (editing) field.current?.focus()
    else if (wasEditing.current) edit.current?.focus()
    wasEditing.current = editing
  }, [editing])

  // Read again whenever the width changes how the lines wrap.
  useLayoutEffect(() => {
    const element = body.current
    if (!element) return
    const measure = () => setTall(element.scrollHeight > FOLDED_PX + SLACK_PX)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [editing, text])

  const head = (
    [
      ['To', block.to],
      ['Subject', block.subject]
    ] as const
  ).filter((row): row is readonly ['To' | 'Subject', string] => Boolean(row[1]))

  const copy = async () => {
    const lines = block.form === 'email' ? head : []
    const plain = [lines.map(([name, value]) => `${name}: ${value}`).join('\n'), readableAnswer(text)]
    const rich = lines.map(([name, value]) => `<strong>${name}:</strong> ${escapeHtml(value)}`).join('<br>')
    try {
      await copyRich(plain.filter(Boolean).join('\n\n'), (rich && `<p>${rich}</p>`) + answerHtml(text))
      setCopied(true)
    } catch {
      notify.error('Could Not Copy. Select The Text Instead.')
    }
  }

  const folded = tall && !open && !editing

  return (
    <BlockFrame kind="document" label={block.title}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <p className="text-[12px] leading-4 text-v2-text-secondary">{FORMS[block.form]}</p>
          <h3 className="mt-0.5 text-[15px] leading-[22px] font-medium tracking-[-0.01em] text-pretty">
            {block.title}
          </h3>
        </div>
        <TooltipProvider>
          <div className="-mt-1 -mr-[7px] flex shrink-0">
            {!editing && (
              <IconButton ref={edit} label="Edit" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" />
              </IconButton>
            )}
            <IconButton label={copied ? 'Copied' : 'Copy'} onClick={() => void copy()}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            </IconButton>
          </div>
        </TooltipProvider>
      </div>
      {head.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-y border-v2-hairline py-2 text-[14px] leading-5 [overflow-wrap:anywhere]">
          {head.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-v2-text-secondary">{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {editing ? (
        <Textarea
          ref={field}
          aria-label={`Text Of ${block.title}`}
          value={text}
          onChange={(event) => setEdited(event.target.value)}
          className="max-h-[420px] min-h-40 rounded-v2-sm border-v2-strong text-[16px] leading-6 text-v2-text focus-visible:border-v2-focus focus-visible:ring-2 focus-visible:ring-v2-focus md:text-[15px]"
        />
      ) : (
        // A fold never hides what the keyboard has reached.
        <div className={folded ? 'relative max-h-[420px] overflow-clip' : undefined} onFocus={() => setOpen(true)}>
          <div ref={body}>
            <AnswerText text={text} linkable={NO_LINKS} />
          </div>
          {folded && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-linear-to-t from-v2-surface to-transparent"
            />
          )}
        </div>
      )}
      {changed && <p className="text-[12px] leading-4 text-v2-text-secondary">Your Edits Are Not Saved</p>}
      {editing ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="rounded-full"
            disabled={!changed}
            onClick={() => setEdited(null)}
          >
            Undo Changes
          </Button>
          <Button type="button" size="sm" variant="outline" className="rounded-full" onClick={() => setEditing(false)}>
            Done
          </Button>
        </div>
      ) : (
        tall && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-expanded={open}
            className="self-center rounded-full"
            onClick={() => setOpen(!open)}
          >
            {open ? 'Show Less' : 'Show All'}
            <FoldChevron open={open} />
          </Button>
        )
      )}
    </BlockFrame>
  )
}
