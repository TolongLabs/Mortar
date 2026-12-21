/**
 * The Option To Purchase card: the deposit slip Mortar read, a bar of paid against the 5% limit, and one person's
 * Confirm Deposit Received. Mortar never moves or holds money, so there is no Pay button and no payment form.
 * With no option record yet (`?option=new`) it is the empty state: a drop zone and Enter Amount By Hand.
 */
import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { formatSen, type Booking } from '@mortar/core'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CARD, StatusPill } from '@/components/v2/Card'
import { confirmDeposit, saveOption, uploadOptionSlip, type FlowView } from '@/lib/api'
import { usePersona } from '@/lib/persona'
import { OptionEnds } from './OptionPanel'

export const OPTION_CARD_IDS = ['option_needs_amount', 'option_waiting', 'option_over_limit']

/** "12,000.50" or "RM 12000" to whole sen; null when it is not an amount above zero. */
const toSen = (text: string): number | null => {
  const match = /^(?:RM\s*)?(\d+)(?:\.(\d{1,2}))?$/i.exec(text.trim().replace(/,/g, ''))
  if (!match) return null
  const sen = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0') || 0)
  return sen > 0 ? sen : null
}

export function OptionCard({
  booking,
  view,
  today,
  run
}: {
  booking: Booking
  view: FlowView
  today: string
  run: <T>(change: () => Promise<T>) => Promise<T | undefined>
}) {
  const { card, option } = view
  // Only the desks the server lets record a deposit get the slip drop and hand entry.
  const { persona } = usePersona()
  const mayRecord = persona === 'sales-admin' || persona === 'manager'
  const files = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [typing, setTyping] = useState(false)
  const [amount, setAmount] = useState('')
  const [badAmount, setBadAmount] = useState(false)
  const isOptionCard = OPTION_CARD_IDS.includes(card.id)
  const main = view.actions.find((entry) => entry.id === 'confirm_deposit' && entry.main)
  const byHandMain = view.actions.some((entry) => entry.id === 'record_option' && entry.main)
  const over = card.id === 'option_over_limit'
  const percent =
    option && option.paidSen !== null ? Math.min(100, Math.round((option.paidSen / option.limitSen) * 100)) : 0

  const dropFiles = async (list: FileList | File[]) => {
    setReading(true)
    await run(async () => {
      for (const file of Array.from(list)) await uploadOptionSlip(booking.id, file)
    })
    setReading(false)
  }
  const saveAmount = () => {
    const sen = toSen(amount)
    setBadAmount(sen === null)
    if (sen === null) return
    setTyping(false)
    setAmount('')
    void run(() => saveOption(booking.id, { paidSen: sen }))
  }

  return (
    <section
      tabIndex={-1}
      data-testid="flow-card"
      aria-label="Do This Now"
      className={`${CARD} space-y-5 p-6 font-v2-sans text-v2-text outline-none`}
    >
      <p className="text-[13px] leading-[18px] text-v2-text-muted">Do This Now</p>
      <p className="v2-lead font-medium">
        {isOptionCard ? card.sentence : 'Record the option deposit: drop the bank slip, or enter the amount by hand.'}
      </p>

      {option && option.paidSen !== null && (
        <div className="space-y-1.5">
          <div
            role="img"
            aria-label={`${formatSen(option.paidSen)} paid of ${formatSen(option.limitSen)}`}
            className="h-1.5 w-full rounded-full bg-v2-surface-muted"
          >
            <div
              className={`h-1.5 rounded-full ${over ? 'bg-v2-danger-fg' : 'bg-v2-inverse'}`}
              style={{ width: `${percent}%` }}
            />
          </div>
          <p className="text-[13px] text-v2-text-secondary">
            {formatSen(option.paidSen)} of {formatSen(option.limitSen)}
          </p>
        </div>
      )}

      {option && (
        <div className="space-y-1">
          <p className="text-[13px] text-v2-text-muted">Bank Slip Mortar Read</p>
          <dl className="space-y-1 text-[14px]">
            <div className="flex gap-2">
              <dt className="text-v2-text-muted">Amount</dt>
              <dd>{option.paidSen === null ? 'Not Found' : formatSen(option.paidSen)}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-v2-text-muted">Date</dt>
              <dd>{option.slipDate ? formatDate(option.slipDate) : 'Not Found'}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-v2-text-muted">Reference</dt>
              <dd className="min-w-0 break-words">{option.reference ?? 'Not Found'}</dd>
            </div>
          </dl>
        </div>
      )}

      {over && option && option.paidSen !== null && (
        <p className="rounded-v2-md bg-v2-danger-bg p-3 text-[14px] text-v2-danger-fg">
          The slip says {formatSen(option.paidSen)}. The limit is {formatSen(option.limitSen)}.
        </p>
      )}

      {card.id === 'option_waiting' && !main && <StatusPill tone="warning">Waiting For Confirmation</StatusPill>}

      {option && <OptionEnds bookingId={booking.id} option={option} today={today} run={run} />}

      {!option && mayRecord && (
        <div
          className="rounded-v2-md border border-dashed border-v2-strong p-5 text-center text-[14px] text-v2-text-secondary"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            void dropFiles(event.dataTransfer.files)
          }}
        >
          {reading
            ? 'Reading the slip...'
            : 'Drop the bank slip here. PDF, JPG, PNG or Word (.docx). Up to 15\u00a0MB each.'}
        </div>
      )}

      {typing && mayRecord && (
        <div className="space-y-2">
          <Label htmlFor="option-amount">Amount In RM</Label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="option-amount"
              inputMode="decimal"
              placeholder="12,000.00"
              value={amount}
              aria-invalid={badAmount}
              onChange={(event) => setAmount(event.target.value)}
              className="h-9 w-40"
            />
            <Button type="button" variant="secondary" onClick={saveAmount}>
              Save Amount
            </Button>
          </div>
          {badAmount && (
            <p className="text-[13px] text-v2-danger-fg">Type the amount in ringgit, for example 12,000.50.</p>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {main && (
          <Button
            type="button"
            variant="accent"
            data-flow-main=""
            disabled={reading || !option || option.paidSen === null}
            onClick={() => {
              if (option && option.paidSen !== null) {
                const seen = { optionId: option.id, paidSen: option.paidSen }
                void run(() => confirmDeposit(booking.id, seen))
              }
            }}
          >
            {main.label}
          </Button>
        )}
        {over && (
          <Button type="button" variant="accent" disabled>
            Confirm Deposit Received
          </Button>
        )}
        {mayRecord && (
          <>
            <Button type="button" variant="secondary" disabled={reading} onClick={() => files.current?.click()}>
              <Upload aria-hidden="true" /> Choose Files
            </Button>
            <Button
              type="button"
              variant={byHandMain ? 'accent' : 'secondary'}
              {...(byHandMain ? { 'data-flow-main': '' } : {})}
              onClick={() => setTyping(true)}
            >
              Enter Amount By Hand
            </Button>
          </>
        )}
      </div>
      <input
        ref={files}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose files"
        accept=".pdf,.jpg,.jpeg,.png,.docx,.heic"
        onChange={(event) => {
          if (event.target.files?.length) void dropFiles(event.target.files)
          event.target.value = ''
        }}
      />

      <p className="text-[13px] text-v2-text-muted">
        The deposit goes into the developer's Housing Development Account. Mortar never moves or holds money.
      </p>
    </section>
  )
}
