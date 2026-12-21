/**
 * The Documents card on the booking page: every file filed against the booking, who added it
 * and an Open link to the file route (the browser sends the session cookie). Data from
 * `fetchBookingDocuments`; the server only answers for bookings the viewer may open.
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { fetchBookingDocuments, documentFileUrl, undoDocument, type BookingDocument } from '@/lib/api'

export const DOC_TYPE_LABELS: Record<string, string> = {
  signed_spa: 'Signed SPA',
  letter_of_offer: 'Letter Of Offer',
  payslip: 'Payslip',
  epf_statement: 'EPF Statement',
  bank_statement: 'Bank Statement',
  ic_copy: 'IC Copy',
  employment_letter: 'Employment Letter',
  tax_form: 'Tax Form',
  loan_agreement_signed: 'Signed Loan Agreement',
  spa_appointment_letter: 'SPA Appointment Letter'
}

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function addedBy(doc: BookingDocument): string {
  if (doc.outcome === 'removed') return 'Removed'
  // A WhatsApp paper's sender already says so; the lines that drop the sender say it themselves.
  const via = doc.uploadedBy.endsWith(' through WhatsApp') ? ' · WhatsApp' : ''
  if (doc.undoneAt) return `${day(doc.uploadedAt)} · Undone${via}`
  if (doc.outcome === 'proposal') return `${day(doc.uploadedAt)} · Pending your check${via}`
  return `${day(doc.uploadedAt)} · ${doc.outcome === 'auto' ? `Auto${via}` : doc.uploadedBy}`
}

const undoOpen = (doc: BookingDocument) =>
  doc.outcome === 'auto' && !doc.undoneAt && !!doc.undoUntil && new Date(doc.undoUntil).getTime() > Date.now()

/** `refreshKey` changes when the booking's events do, so the list is read again. */
export function DocumentsList({
  bookingId,
  refreshKey,
  onChanged
}: {
  bookingId: string
  refreshKey?: string | number
  onChanged?: () => void | Promise<void>
}) {
  const [reload, setReload] = useState(0)
  const [undoing, setUndoing] = useState<string | null>(null)
  const [undoError, setUndoError] = useState<string | null>(null)
  // Tagged with its booking, so a booking change shows Loading without a reset inside the effect.
  const [loaded, setLoaded] = useState<{ id: string; documents: BookingDocument[] | null } | null>(null)

  useEffect(() => {
    let current = true
    fetchBookingDocuments(bookingId)
      .then((r) => current && setLoaded({ id: bookingId, documents: r.documents }))
      .catch(() => current && setLoaded({ id: bookingId, documents: null }))
    return () => {
      current = false
    }
  }, [bookingId, refreshKey, reload])

  const settled = loaded?.id === bookingId ? loaded : null
  const documents = settled?.documents ?? null
  const failed = settled !== null && settled.documents === null

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4 md:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold tracking-[-0.01em]">Documents</h2>
          <Button asChild variant="secondary" size="sm">
            <Link to="/documents/upload">Upload A Document</Link>
          </Button>
        </div>
        {failed ? (
          <p className="text-[13px] text-v2-danger-fg">Could not load the list. Refresh to try again.</p>
        ) : documents === null ? (
          <p className="text-[13px] text-v2-text-muted">Loading…</p>
        ) : documents.length === 0 ? (
          <p className="text-[13px] text-v2-text-secondary">
            No Documents Yet. Upload one and Mortar will file it here.
          </p>
        ) : (
          <ul className="divide-y divide-v2-hairline">
            {undoError ? <li className="py-2 text-[13px] text-v2-danger-fg">{undoError}</li> : null}
            {documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                <span className="min-w-0 flex-1 basis-48 truncate text-sm font-medium">{doc.fileName}</span>
                <span className="w-40 text-[13px] text-v2-text-muted">
                  {doc.docType ? (DOC_TYPE_LABELS[doc.docType] ?? 'Document') : 'Document'}
                </span>
                <span className="w-40 text-[13px] text-v2-text-muted tabular-nums">{addedBy(doc)}</span>
                {undoOpen(doc) ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={undoing !== null}
                    onClick={async () => {
                      setUndoing(doc.id)
                      setUndoError(null)
                      try {
                        await undoDocument(doc.id)
                        await onChanged?.()
                        setReload((n) => n + 1)
                      } catch (e) {
                        setUndoError(e instanceof Error ? e.message : 'Something Went Wrong. Try Again.')
                      } finally {
                        setUndoing(null)
                      }
                    }}
                  >
                    Undo
                  </Button>
                ) : null}
                <span className="w-14 text-right">
                  {doc.canOpen && doc.outcome !== 'removed' ? (
                    <a
                      href={documentFileUrl(doc.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-medium text-v2-link hover:underline"
                    >
                      Open
                    </a>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
