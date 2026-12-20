/** The Option Deposit panel in the flow page's side column, and the Option Ends line the Option card shares. */
import { formatSen } from '@mortar/core'
import { formatDate } from '@/components/case/format'
import { DateField } from '@/components/bookings/DateField'
import { WidgetCard } from '@/components/v2/Card'
import { saveOption, type FlowView, type OptionView } from '@/lib/api'

/** The end date staff typed, with days left and Change Date. Mortar never works the date out. */
export function OptionEnds({
  bookingId,
  option,
  today,
  run,
  editable = false
}: {
  bookingId: string
  option: OptionView
  today: string
  editable?: boolean
  run: <T>(change: () => Promise<T>) => Promise<T | undefined>
}) {
  const left = option.daysLeft
  return (
    <div className="space-y-1.5 text-[14px]">
      <p>
        <span className="text-v2-text-muted">Option Ends </span>
        {option.endsOn ? (
          <>
            {formatDate(option.endsOn)}
            {left !== null && (
              <span className="text-v2-text-secondary">
                {' '}
                (
                {left < 0
                  ? `${-left} ${-left === 1 ? 'day' : 'days'} ago`
                  : `${left} ${left === 1 ? 'day' : 'days'} left`}
                )
              </span>
            )}
          </>
        ) : (
          <span className="text-v2-text-secondary">Not Set</span>
        )}
      </p>
      {editable && (
        <DateField
          id="option-ends-on"
          label="Change Date"
          value={option.endsOn ?? ''}
          today={today}
          onChange={(day) => void run(() => saveOption(bookingId, { endsOn: day }))}
        />
      )}
    </div>
  )
}

export function OptionPanel({
  bookingId,
  option,
  today,
  run
}: {
  bookingId: string
  option: NonNullable<FlowView['option']>
  today: string
  run: <T>(change: () => Promise<T>) => Promise<T | undefined>
}) {
  return (
    <WidgetCard title="Option Deposit" index={1}>
      <div className="space-y-3 font-v2-sans text-[14px]">
        <p className="font-medium">
          {option.paidSen === null
            ? 'Deposit Amount Needed'
            : `${formatSen(option.paidSen)} of ${formatSen(option.limitSen)}`}
        </p>
        <p className="text-v2-text-secondary">
          {option.confirmed && option.confirmedBy
            ? `Confirmed by ${option.confirmedBy}${option.confirmedAt ? ` on ${formatDate(option.confirmedAt)}` : ''}`
            : 'Waiting For Confirmation'}
        </p>
        <OptionEnds bookingId={bookingId} option={option} today={today} run={run} editable />
      </div>
    </WidgetCard>
  )
}
