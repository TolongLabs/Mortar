/**
 * `show_document`: a piece of writing the person will use elsewhere, on a card of its own that they can edit and copy.
 * Its words are the model's, as an answer's are, and pass the same gate. Nothing is sent or saved outside the thread.
 */
import type { Compose } from './figures'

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

/** The document, or null with a reason the model can act on. `args` are the model's own, still masked. */
export const composeDocument: Compose<DocumentBlock> = () => ({ block: null, text: 'Not shown.' })
