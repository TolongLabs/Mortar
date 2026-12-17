import { isClosed } from './caseRules'
import type { Booking, CaseEvent, CaseSummary, DocumentKind } from './types'

export type UsualPaper = { document: DocumentKind; state: 'needed' | 'to_send' | 'on_file'; banks: string[] }

/** The order of the `DocumentKind` union in `types.ts`. */
export const USUAL_PAPERS: DocumentKind[] = [
  'payslip',
  'epf_statement',
  'bank_statement',
  'ic_copy',
  'employment_letter',
  'tax_form'
]
const STATE_RANK = { needed: 0, to_send: 1, on_file: 2 } as const

/** The six usual papers and where each stands, needed first; `[]` when no paper can still matter. */
export function usualPapers(booking: Booking, summary: CaseSummary, events: CaseEvent[]): UsualPaper[] {
  if (summary.spaSigned || summary.buyerWithdrew || isClosed(summary)) return []
  if (booking.financing === 'cash' && summary.applications.length === 0) return []

  const approved = summary.applications.some((a) => a.status === 'approved')
  const receivedKinds = new Set(
    events.filter((e) => e.kind === 'documents_received' && e.status === 'confirmed').map((e) => e.document)
  )
  const rows = USUAL_PAPERS.flatMap((document): UsualPaper[] => {
    if (summary.outstandingDocuments.includes(document)) return [{ document, state: 'needed', banks: [] }]
    const banks = (summary.papersToSend ?? []).filter((p) => p.document === document).map((p) => p.bank)
    if (banks.length > 0) return [{ document, state: 'to_send', banks }]
    if (approved) return []
    const onFile = (summary.papersOnFile ?? []).some((p) => p.document === document) || receivedKinds.has(document)
    return [{ document, state: onFile ? 'on_file' : 'needed', banks: [] }]
  })
  // Array.sort is stable, so each state keeps the canonical kind order.
  return rows.sort((a, b) => STATE_RANK[a.state] - STATE_RANK[b.state])
}
