import type { DocumentKind } from './types'
import { DOCUMENT_LABELS } from './sim/cases'

/** What one WhatsApp batch did, as counts and paper kinds only: never a name, an IC, an amount or a file name. */
export interface WhatsappOutcome {
  /** Files in the batch that were new to Mortar. */
  files: number
  filed: DocumentKind[]
  alreadyOnFile: DocumentKind[]
  /** Files left for staff: not matched, kept for a missing step, or waiting for a check. */
  held: number
  /** Files that are not a PDF, JPG, PNG or Word file. */
  refused: number
  /** The usual papers the buyer still has to send, not counting any that wait for a check. */
  needed: DocumentKind[]
  /** All six usual papers are confirmed received. */
  allReceived: boolean
  /** The bot was mentioned, or one of its messages was quoted. */
  mention: boolean
  /** The buyer wrote text in the batch. */
  text: boolean
  closed: boolean
}

const names = (kinds: DocumentKind[]) => kinds.map((k) => DOCUMENT_LABELS[k]).join(', ')
const files = (n: number) => `${n} file${n === 1 ? '' : 's'}`

/** The ready sentence for a batch, or `null` for silence. Rules own the facts; a model outside Mortar may reword it. */
export function whatsappReply(o: WhatsappOutcome): string | null {
  if (o.closed) return null
  const sent = o.files > 0
  if (!sent && !o.mention) return null
  if (!sent && o.text) return "I can only help with this booking's papers."
  const parts: string[] = []
  if (o.filed.length === 1) parts.push(`Got your ${names(o.filed)}.`)
  else if (o.filed.length > 1) {
    const every = o.filed.length === o.files
    parts.push(every ? `Got all ${o.filed.length}: ${names(o.filed)}.` : `Got ${o.filed.length}: ${names(o.filed)}.`)
  }
  if (o.alreadyOnFile.length > 0) parts.push(`I already have your ${names(o.alreadyOnFile)}.`)
  if (o.held > 0) parts.push(`Our team will check ${files(o.held)}.`)
  if (o.refused > 0) parts.push(`I can't open ${files(o.refused)}. Please send a PDF or a photo.`)
  if (o.needed.length > 0) parts.push(`Still needed: ${names(o.needed)}.`)
  else if (o.allReceived) parts.push('That is all 6 papers. Our loan team takes it from here.')
  else parts.push('Nothing more is needed from you for now.')
  if (sent && o.mention && o.text) parts.push("I can only help with this booking's papers.")
  return parts.join(' ')
}
