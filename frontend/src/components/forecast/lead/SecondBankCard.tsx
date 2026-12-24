import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DEMO_PROFILES, PER_BOOKINGS, type InsightBooking, type SecondBankScenario } from '@mortar/core'
import { formatDays, formatRm } from '@/components/case/format'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { Button } from '@/components/ui/button'
import { FoldRow } from '@/components/ui/fold'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { AskButton } from '../AskButton'
import { HowThisIsCounted } from './ForecastRate'

const TABLE_TITLE = 'mb-1 text-[14px] leading-5 font-medium tracking-[-0.005em]'
const HEAD = 'px-1.5 leading-4 tracking-normal normal-case whitespace-normal'
const HEADER_ROW =
  'in-[thead]:border-b in-[thead]:bg-transparent in-[thead]:hover:bg-transparent @4xl:[@media(max-height:859px)]:in-[thead]:h-9'
// Rows give a taller window its height back, and never fall under the 48 px of a table row.
const ROW = 'h-[clamp(48px,16vh-88px,80px)]'
const CELL = 'px-1.5 py-1 text-[15px] leading-[22px] tabular-nums'

const upToTwoDecimals = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 2 })

/** As many as the lift table beside it has rows, so the card fits the first view. */
const SHOWN = 3

export function SecondBankCard({ scenario }: { scenario: SecondBankScenario }) {
  const { attempted, signed, resolved, pending, eligible, sensitivity } = scenario
  const [all, setAll] = useState(false)
  const observed = [
    { label: 'Went To A Second Bank', count: attempted },
    { label: 'Signed', count: signed },
    { label: 'Cancelled Or Lapsed', count: resolved - signed },
    { label: 'Still Open', count: pending }
  ]

  return (
    <section
      id="what-to-change"
      data-tour="forecast-what-to-change"
      aria-label="What To Change"
      className={cn(
        CARD,
        'flex flex-1 flex-col justify-between gap-4 p-6 font-v2-sans text-v2-text @4xl:[@media(max-height:859px)]:gap-3 @4xl:[@media(max-height:859px)]:p-4'
      )}
    >
      <header className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-[34px] leading-10 tracking-[-0.04em]">What To Change</h2>
            <AskButton card="second_bank" about="What To Change" />
          </div>
          <h3 className="text-[17px] leading-6 font-medium tracking-[-0.01em]">Second Bank After A Rejection</h3>
        </div>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 min-[320px]:grid-cols-2 @3xl:flex @3xl:gap-x-10">
          {observed.map(({ label, count }) => (
            <div key={label} className="space-y-1">
              <dt className="text-[12px] leading-4 text-v2-text-muted">{label}</dt>
              <dd className="text-[30px] leading-[34px] tracking-[-0.04em] tabular-nums">{count}</dd>
            </div>
          ))}
        </dl>
      </header>
      <div className="grid grid-cols-1 gap-6 @3xl:grid-cols-2 @3xl:gap-8 @5xl:gap-12">
        <div className="min-w-0">
          <div className="flex items-start justify-between">
            <h4 className={TABLE_TITLE}>Eligible Now</h4>
            {eligible.length > SHOWN && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-expanded={all}
                onClick={() => setAll(!all)}
                className="-my-0.5 h-6 px-2"
              >
                {all ? 'Show Fewer' : `Show All ${eligible.length}`}
              </Button>
            )}
          </div>
          {eligible.length > 0 ? (
            <Table aria-label="Eligible Now" className="table-fixed">
              <TableHeader>
                <TableRow className={HEADER_ROW}>
                  <TableHead scope="col" className={cn(HEAD, 'w-[21%] pl-0 @3xl:w-[26%]')}>
                    Unit
                  </TableHead>
                  <TableHead scope="col" className={cn(HEAD, 'w-[16%]')}>
                    Waiting
                  </TableHead>
                  <TableHead scope="col" className={cn(HEAD, 'w-[30%] @3xl:w-[31%]')}>
                    Owner
                  </TableHead>
                  <TableHead scope="col" className={cn(HEAD, 'w-[33%] pr-0 text-right @3xl:w-[27%]')}>
                    Value
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {eligible.map((row, index) => (
                  <EligibleBooking key={row.bookingId} row={row} open={index < SHOWN || all} folds={index >= SHOWN} />
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-[13px] leading-[18px] text-v2-text-secondary">
              No bookings are eligible for a second bank now.
            </p>
          )}
        </div>
        <div className="min-w-0">
          <h4 className={TABLE_TITLE}>If The Second-Bank Rate Lifts</h4>
          <Table aria-label="If The Second-Bank Rate Lifts" className="table-fixed">
            <TableHeader>
              <TableRow className={HEADER_ROW}>
                <TableHead scope="col" className={cn(HEAD, 'w-[30%] pl-0')}>
                  Lift
                </TableHead>
                <TableHead scope="col" className={cn(HEAD, 'w-[35%] text-right')}>
                  Per {PER_BOOKINGS} Eligible
                </TableHead>
                <TableHead scope="col" className={cn(HEAD, 'w-[35%] pr-0 text-right')}>
                  For The {eligible.length} Eligible Now
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sensitivity.map(({ points, perTwenty, forEligible }) => (
                <TableRow key={points} className={cn(ROW, 'in-[tbody]:hover:bg-transparent')}>
                  <TableCell className={cn(CELL, 'pl-0')}>+{points} points</TableCell>
                  <TableCell className={cn(CELL, 'text-right')}>
                    {perTwenty} more {perTwenty === 1 ? 'SPA' : 'SPAs'}
                  </TableCell>
                  <TableCell className={cn(CELL, 'pr-0 text-right')}>
                    {upToTwoDecimals.format(forEligible)} more
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
      <footer className="grid grid-cols-1 items-center gap-x-8 gap-y-2 @3xl:grid-cols-2 @5xl:gap-x-12 [&>div]:order-last [&>div]:col-span-full">
        <HowThisIsCounted method="Went To A Second Bank counts bookings with a confirmed submission to a different bank after a rejection, and how each ended. Eligible Now lists open bookings rejected with no later submission and no bank still deciding. Each lift row is the eligible count times the points of lift, so 5 more points on 20 bookings is 1 more SPA by day 30. No lift has been measured; a pilot measures it." />
        <p className="v2-body text-v2-text-secondary">The lift is a planning assumption that a pilot measures.</p>
      </footer>
    </section>
  )
}

function EligibleBooking({ row, open, folds }: { row: InsightBooking; open: boolean; folds: boolean }) {
  const { bookingId, unit, daysInStage, assigneeName, priceRm } = row
  const profile = DEMO_PROFILES.find(({ name }) => name === assigneeName)

  const cells = [
    {
      className: 'pl-0 text-[13px] leading-[18px]',
      content: (
        <Link
          to={`/bookings/${encodeURIComponent(bookingId)}`}
          className="inline-flex flex-col gap-0.5 font-v2-mono outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-v2-focus focus-visible:after:ring-inset"
        >
          <span className="font-medium">{unit}</span>
          <span className="text-[12px] leading-4 text-v2-text-muted">{bookingId}</span>
        </Link>
      )
    },
    { content: daysInStage === null ? 'No Date' : formatDays(daysInStage) },
    {
      className: 'text-[13px] leading-[18px]',
      content: (
        <span className="flex min-w-0 items-center gap-2">
          {profile ? <AvatarPhoto profile={profile} size={24} className="@max-3xl:hidden" /> : null}
          <span className="min-w-0 truncate">{assigneeName ?? 'Unassigned'}</span>
        </span>
      )
    },
    { className: 'pr-0 text-right', content: formatRm(priceRm) }
  ]
  if (folds) {
    return (
      <FoldRow
        open={open}
        className="relative isolate border-b border-v2-hairline last:border-b-0 hover:bg-v2-hover focus-within:bg-v2-hover"
        cells={cells.map(({ content, className }) => ({
          className: cn(ROW, CELL, 'flex flex-col justify-center', className),
          content: <div>{content}</div>
        }))}
      />
    )
  }
  return (
    <TableRow className={cn(ROW, 'relative isolate focus-within:bg-v2-hover')}>
      {cells.map(({ content, className }, index) => (
        <TableCell key={index} className={cn(CELL, className)}>
          {content}
        </TableCell>
      ))}
    </TableRow>
  )
}
