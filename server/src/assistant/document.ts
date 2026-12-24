/**
 * `show_document`: a piece of writing the person will use elsewhere, on a card of its own that they can edit and copy.
 * Its words are the model's, as an answer's are, and pass the same gate. Nothing is sent or saved outside the thread.
 */
import { createAnswerGate } from './answer-stream'
import { refuse, Refused, type Compose } from './figures'

export const DOCUMENT_FORMS = [
  'email',
  'message',
  'memo',
  'report',
  'checklist',
  'agenda',
  'minutes',
  'procedure'
] as const
export type DocumentForm = (typeof DOCUMENT_FORMS)[number]

export type DocumentBlock = {
  kind: 'document'
  form: DocumentForm
  title: string
  /** Who an email or a memo is for, in words; never an address. */
  to: string | null
  /** An email's subject line. */
  subject: string | null
  /** In the shapes an answer may take: paragraphs, headings, lists, checklists, quotes, tables and bold. */
  body: string
  drawnAt: string
}

export const DOCUMENT_LIMITS = { title: 60, to: 60, subject: 100, body: 6_000 } as const

const text = (description: string) => ({ type: 'string', description })

export const DOCUMENT_DECLARATION = {
  name: 'show_document',
  description:
    'Write a document the person will use elsewhere, on its own card with Edit and Copy: an email, a message, a memo, a ' +
    'report, a checklist, an agenda, minutes or a procedure. Look its facts up first. Write it whole and ready to use, ' +
    'with no gaps to fill unless a fact is missing. One for each answer. Not for the message that asks a buyer for ' +
    'missing papers: that is show_buyer_message.',
  parameters: {
    type: 'object',
    properties: {
      form: { type: 'string', enum: [...DOCUMENT_FORMS] },
      title: text(`What it is, at most ${DOCUMENT_LIMITS.title} characters, such as Handover Note For BK-0042`),
      to: text('Optional, for an email or a memo: who it is for, in words'),
      subject: text(`For an email: its subject line, at most ${DOCUMENT_LIMITS.subject} characters`),
      body: text(
        'The document itself, without repeating its title. Paragraphs, "### " headings, "- " and "1. " lists with one ' +
          'level nested by two spaces, "- [ ] " checklists, "> " quotes, pipe tables and **bold**. No links, HTML or code.'
      )
    },
    required: ['form', 'title', 'body']
  }
} as const

/** What a body may not hold, with what to write instead. */
const BARRED: readonly [RegExp, string][] = [
  [/<\/?[a-z][^<>]*>|<!/i, 'HTML. Use headings, lists, tables and **bold**, and words in place of <placeholders>'],
  [/\[[^\]\n]*\]\([^)\n]*\)|\bhttps?:\/\/|\bwww\.|\bmailto:/i, 'a link. Name the page or the booking in words'],
  [/```|~~~/, 'a code fence. Write it as a list or a quote']
]
/** Control and format characters; a body keeps its new lines. */
const UNSEEN = /[\p{C}\u2028\u2029]/u

const SHOWN =
  'The document is on a card under your words. In one sentence, say what it is and what to check, and repeat none of it.'

/** The document, or null with a reason the model can act on. `args` are the model's own, still masked. */
export const composeDocument: Compose<DocumentBlock> = (args, _ledger, mask, mayName, now) => {
  /** The words as a person sees them, or '' when there are none. */
  const words = (field: keyof typeof DOCUMENT_LIMITS): string => {
    const raw = args[field] ?? ''
    if (typeof raw !== 'string') return refuse(`${field} must be words.`)
    const written = raw.normalize('NFKC').replace(/\r\n/g, '\n').trim()
    const lines = field === 'body' ? written.split('\n') : [written]
    if (lines.some((line) => UNSEEN.test(line)))
      refuse(`${field} must be plain text${field === 'body' ? ', with no tabs or hidden characters' : ' on one line'}.`)
    if (written.length > DOCUMENT_LIMITS[field])
      refuse(`${field} is over ${DOCUMENT_LIMITS[field]} characters. Shorten it.`)
    const barred = field === 'body' && BARRED.find(([pattern]) => pattern.test(written))
    if (barred) refuse(`body holds ${barred[1]}.`)
    const gate = createAnswerGate(mask.restore, mayName)
    return (gate.push(written) + gate.flush()).trim()
  }

  try {
    const form = DOCUMENT_FORMS.find((known) => known === args.form)
    if (!form) return refuse(`form is one of ${DOCUMENT_FORMS.join(', ')}.`)
    const title = words('title')
    const body = words('body')
    const to = words('to') || null
    const subject = words('subject') || null
    if (!title) refuse('A document needs a title.')
    if (!body) refuse('A document needs a body.')
    if (to && form !== 'email' && form !== 'memo') refuse('Only an email or a memo takes to. Leave it out.')
    if (subject && form !== 'email') refuse('Only an email takes a subject. Leave it out.')
    if (!subject && form === 'email') refuse('An email needs a subject.')
    return { block: { kind: 'document', form, title, to, subject, body, drawnAt: now.toISOString() }, text: SHOWN }
  } catch (error) {
    if (!(error instanceof Refused)) throw error
    return { block: null, text: `Not shown. ${error.message}` }
  }
}
