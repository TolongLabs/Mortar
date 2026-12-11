import { Link } from 'react-router-dom'
import { DEMO_PROFILES, PER_BOOKINGS, type InsightBooking, type SecondBankScenario } from '@mortar/core'
import { formatDays, formatRm } from '@/components/case/format'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { HowThisIsCounted } from './ForecastRate'

const TABLE_TITLE = 'mb-2 text-[14px] leading-5 font-medium tracking-[-0.005em]'
const HEAD =
  'h-10 px-2 text-[12px] leading-4 font-medium tracking-normal normal-case whitespace-normal text-v2-text-muted'
const HEADER_ROW = 'border-v2-hairline hover:bg-transparent'
const ROW = 'h-14 border-v2-hairline hover:bg-transparent'
const CELL = 'px-2 py-1 tabular-nums'

const upToTwoDecimals = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 2 })

export function SecondBankCard({ scenario }: { scenario: SecondBankScenario }) {
  const { attempted, signed, resolved, pending, eligible, sensitivity } = scenario
  const observed = [
    { label: 'Went To A Second Bank', count: attempted },
    { label: 'Signed', count: signed },
    { label: 'Cancelled Or Lapsed', count: resolved - signed },
    { label: 'Still Open', count: pending }
  ]

  return (
    <WidgetCard title="Second Bank After A Rejection" className="gap-6 @3xl:p-8" bodyClassName="space-y-6">
      <dl className="grid grid-cols-1 gap-x-12 gap-y-4 min-[320px]:grid-cols-2 @3xl:flex @3xl:flex-wrap">
        {observed.map(({ label, count }) => (
          <div key={label} className="space-y-1">
            <dt className="text-[12px] leading-4 text-v2-text-muted">{label}</dt>
            <dd className="text-[30px] leading-[34px] tracking-[-0.04em] tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-1 gap-6 border-t border-v2-hairline pt-6 @3xl:grid-cols-2 @3xl:gap-8 @5xl:gap-12">
        <div className="min-w-0">
          <h3 className={TABLE_TITLE}>Eligible Now</h3>
          {eligible.length > 0 ? (
            <Table aria-label="Eligible Now" className="table-fixed text-[13px] leading-[18px]">
              <TableHeader className="bg-transparent [&_tr]:border-v2-hairline">
                <TableRow className={HEADER_ROW}>
                  <TableHead scope="col" className={cn(HEAD, 'w-[28%] pl-0')}>
                    Unit
                  </TableHead>
                  <TableHead scope="col" className={cn(HEAD, 'w-[16%]')}>
                    Waiting
                  </TableHead>
                  <TableHead scope="col" className={cn(HEAD, 'w-[32%]')}>
                    Owner
                  </TableHead>
                  <TableHead scope="col" className={cn(HEAD, 'w-[24%] pr-0 text-right')}>
                    Value
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {eligible.map((row) => (
                  <EligibleBooking key={row.bookingId} row={row} />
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
          <h3 className={TABLE_TITLE}>If The Second-Bank Rate Lifts</h3>
          <Table aria-label="If The Second-Bank Rate Lifts" className="table-fixed text-[15px] leading-[22px]">
            <TableHeader className="bg-transparent [&_tr]:border-v2-hairline">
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
                <TableRow key={points} className={ROW}>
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
      <p className="v2-body text-v2-text-secondary">The lift is a planning assumption that a pilot measures.</p>
      <div>
        <HowThisIsCounted method="Went To A Second Bank counts bookings with a confirmed submission to a different bank after a rejection, and how each ended. Eligible Now lists open bookings rejected with no later submission and no bank still deciding. Each lift row is the eligible count times the points of lift, so 5 more points on 20 bookings is 1 more SPA by day 30. No lift has been measured; a pilot measures it." />
      </div>
    </WidgetCard>
  )
}

function EligibleBooking({ row }: { row: InsightBooking }) {
  const { bookingId, unit, daysInStage, assigneeName, priceRm } = row
  const profile = DEMO_PROFILES.find(({ name }) => name === assigneeName)

  return (
    <TableRow className={cn(ROW, 'relative isolate focus-within:bg-v2-hover hover:bg-v2-hover')}>
      <TableCell className={cn(CELL, 'pl-0')}>
        <Link
          to={`/bookings/${encodeURIComponent(bookingId)}`}
          className="inline-flex flex-col gap-0.5 font-v2-mono outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-v2-focus focus-visible:after:ring-inset"
        >
          <span className="font-medium">{unit}</span>
          <span className="text-[12px] leading-4 text-v2-text-muted">{bookingId}</span>
        </Link>
      </TableCell>
      <TableCell className={cn(CELL, 'text-[15px] leading-[22px]')}>
        {daysInStage === null ? 'No Date' : formatDays(daysInStage)}
      </TableCell>
      <TableCell className={CELL}>
        <span className="flex min-w-0 items-center gap-2">
          {profile ? <AvatarPhoto profile={profile} size={24} /> : null}
          <span className="min-w-0 truncate">{assigneeName ?? 'Unassigned'}</span>
        </span>
      </TableCell>
      <TableCell className={cn(CELL, 'pr-0 text-right text-[15px] leading-[22px]')}>{formatRm(priceRm)}</TableCell>
    </TableRow>
  )
}
