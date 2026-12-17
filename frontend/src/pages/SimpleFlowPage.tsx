/**
 * The simple booking page (`/bookings/:id/flow`): one Do This Now card from papers to a signed SPA, a progress line,
 * the last three things Mortar did, and the old detail folded away. It sits beside the current booking page, which is
 * unchanged. The server decides the card and the actions this person may take.
 */
import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatRm } from '@/components/case/format'
import { PapersStatusBar } from '@/components/case-v2/PapersStatusBar'
import { CopyMissing } from '@/components/flow/CopyMissing'
import { FlowCardView } from '@/components/flow/FlowCardView'
import { MortarDidThis } from '@/components/flow/MortarDidThis'
import { ProgressLine } from '@/components/flow/ProgressLine'
import { Disclosure } from '@/components/ui/Disclosure'
import { EmptyState } from '@/components/ui/EmptyState'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { fetchFlowView, type FlowView } from '@/lib/api'
import { useCases, useSnapshot } from '@/lib/data'
import { PERSONA_STAFF } from '@mortar/core'
import { usePersona } from '@/lib/persona'

const plain = (error: unknown) => (error instanceof Error ? error.message : 'Something Went Wrong. Try Again.')

/** One page per booking: a new id starts with a clean view, error and forms. */
export function SimpleFlowPage() {
  const { id = '' } = useParams()
  return <FlowPage key={id} id={id} />
}

function FlowPage({ id }: { id: string }) {
  const { snapshot, refresh } = useSnapshot()
  const cases = useCases()
  const { persona, profile } = usePersona()
  const [view, setView] = useState<FlowView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [emails, setEmails] = useState(false)

  const load = useCallback(async () => {
    try {
      setView(await fetchFlowView(id))
    } catch (caught) {
      setError(plain(caught))
    } finally {
      setLoaded(true)
    }
  }, [id])
  useEffect(() => {
    let live = true
    fetchFlowView(id)
      .then((next) => {
        if (live) setView(next)
      })
      .catch((caught) => {
        if (live) setError(plain(caught))
      })
      .finally(() => {
        if (live) setLoaded(true)
      })
    return () => {
      live = false
    }
  }, [id])

  const run = useCallback(
    async <T,>(change: () => Promise<T>): Promise<T | undefined> => {
      let result: T | undefined
      setError(null)
      try {
        result = await change()
      } catch (caught) {
        setError(plain(caught))
      }
      await Promise.all([load(), refresh()])
      return result
    },
    [load, refresh]
  )

  const booking = snapshot?.bookings.find((entry) => entry.id === id)
  if (!loaded || !snapshot) return <Skeleton className="m-8 h-64" />
  if (!view || !booking) {
    // A booking this desk cannot open answers 404; the sentence is the server's own.
    return (
      <div className="p-8">
        <EmptyState
          title="This Booking Is Not Here"
          description={error ?? 'Check the link, or go back to the bookings list.'}
        />
        <Link className="mt-4 inline-block text-v2-link underline-offset-4 hover:underline" to="/bookings">
          Back To Bookings
        </Link>
      </div>
    )
  }

  const reviewer = profile?.name ?? PERSONA_STAFF[persona].name
  return (
    <div className="mx-auto max-w-[1100px] space-y-6 px-4 pb-24 pt-6 sm:pb-10 font-v2-sans sm:px-8">
      <header className="space-y-1">
        <h1 className="text-[28px] font-medium leading-9 text-v2-text">{booking.buyer.name}</h1>
        <p className="text-[14px] text-v2-text-secondary">
          {booking.unit} · {booking.project} · {formatRm(booking.priceRm)}
        </p>
        <Link className="text-[13px] text-v2-link underline-offset-4 hover:underline" to={`/bookings/${booking.id}`}>
          Open Full Booking Page
        </Link>
      </header>
      {error && <RefreshErrorBanner message={error} onRetry={() => void load()} />}
      <FlowCardView
        booking={booking}
        view={view}
        today={snapshot.meta.referenceDate}
        reviewer={reviewer}
        senderName={reviewer}
        signedProposalId={
          snapshot.events.find((e) => e.bookingId === id && e.kind === 'spa_signed' && e.status === 'provisional')?.id
        }
        emails={emails}
        setEmails={setEmails}
        run={run}
        summary={cases.find((entry) => entry.bookingId === id)}
        onError={(caught) => setError(plain(caught))}
      />
      <ProgressLine step={emails ? 'banks' : view.progressStep} />
      <MortarDidThis items={view.didThis} />
      <div className="space-y-3">
        <PapersStatusBar
          papers={view.papers}
          footer={
            view.papers.some((paper) => !paper.onFile) && (
              <CopyMissing
                booking={booking}
                missing={view.papers.filter((paper) => !paper.onFile).map((p) => p.document)}
              />
            )
          }
        />
        <Disclosure title="Banks">
          {view.banks.length === 0 ? (
            <p className="text-[14px] text-v2-text-secondary">No bank yet.</p>
          ) : (
            <ul className="space-y-1 text-[14px]">
              {view.banks.map((entry) => (
                <li key={entry.bank}>
                  {entry.bank}: {entry.status}
                </li>
              ))}
            </ul>
          )}
        </Disclosure>
        <Disclosure title="History">
          <p className="text-[14px] text-v2-text-secondary">
            The full history is on the{' '}
            <Link className="text-v2-link underline-offset-4 hover:underline" to={`/bookings/${booking.id}`}>
              full booking page
            </Link>
            .
          </p>
        </Disclosure>
      </div>
    </div>
  )
}
