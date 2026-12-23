/** The finished bank email of a booking whose papers are all in, as the records have it now. Nothing is sent from here. */
import { Link } from 'react-router-dom'
import { EmailFrame } from '@/components/flow/EmailFrame'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { BankEmailBlock as BankEmailBlockData } from '@/lib/api'
import { BlockFooter, BlockFrame } from './DrawingBlock'
import { useBrief } from './useBrief'

export function BankEmailBlock({ block, onNavigate }: { block: BankEmailBlockData; onNavigate?: () => void }) {
  const { bookingId } = block
  const { brief, failed, retry } = useBrief(true)
  const ready = brief?.ready.find((r) => r.bookingId === bookingId)
  const booking = `/bookings/${encodeURIComponent(bookingId)}`
  return (
    <BlockFrame kind="bank_email" label={`Bank Email For ${bookingId}`}>
      {ready ? (
        <>
          <p className="text-[17px] font-medium leading-6 tracking-[-0.01em]">
            {!ready.email ? ready.sentence : ready.banks > 1 ? `To ${ready.banks} Banks` : `To ${ready.bank}`}
          </p>
          {ready.email && (
            <EmailFrame
              draft={ready.email}
              notAttached={ready.notAttached}
              className="pt-2"
              bodyClassName="max-h-60 overflow-y-auto"
            />
          )}
          <Button asChild size="sm" className="self-start">
            <Link to={`${booking}/flow?email=1`} onClick={onNavigate}>
              Check And Send
            </Link>
          </Button>
        </>
      ) : brief ? (
        <p className="text-[14px] leading-5 text-v2-text-secondary">This email is no longer waiting to be sent.</p>
      ) : failed ? (
        <div className="flex flex-wrap items-center gap-3 text-[14px] leading-5">
          <p className="text-v2-danger-fg">Could not load the email.</p>
          <Button type="button" size="sm" variant="outline" onClick={retry}>
            Try Again
          </Button>
        </div>
      ) : (
        <Skeleton className="h-48 rounded-v2-md" />
      )}
      <BlockFooter to={booking} linkLabel="Open Booking" onNavigate={onNavigate} />
    </BlockFrame>
  )
}
