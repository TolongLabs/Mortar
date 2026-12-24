/**
 * Snooze: the person picks why and for how long. The case leaves the list and
 * comes back on the day they pick (a task due that day, raised by the caller).
 */

import { useEffect, useId, useRef, useState } from 'react'
import { DateField } from '@/components/bookings/DateField'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Fold } from '@/components/ui/fold'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { addDays } from './chase'

export const SNOOZE_REASONS = ['Tried, no answer', 'Waiting on someone', 'Other'] as const
type Reason = (typeof SNOOZE_REASONS)[number]
type When = 'tomorrow' | 'week' | 'pick'

export function SnoozePanel({
  name,
  today,
  busy,
  error = null,
  onSnooze,
  onCancel
}: {
  /** Who the case is for, in the heading. */
  name: string
  /** The desks' today. */
  today: string
  busy: boolean
  /** Why the last try failed, in plain words. */
  error?: string | null
  onSnooze: (reason: string, dueOn: string) => void
  onCancel: () => void
}) {
  const uid = useId()
  const panel = useRef<HTMLElement>(null)
  // Focus lands on the chosen reason, so the arrow keys work at once.
  // Escape closes the panel wherever focus is, unless it was just closing the date calendar.
  const close = useRef(onCancel)
  useEffect(() => {
    close.current = onCancel
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) close.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus()
  }, [])
  const [reason, setReason] = useState<Reason>(SNOOZE_REASONS[0])
  const [when, setWhen] = useState<When>('tomorrow')
  const tomorrow = addDays(today, 1)
  const nextWeek = addDays(today, 7)
  const [picked, setPicked] = useState(tomorrow)
  const dueOn = when === 'tomorrow' ? tomorrow : when === 'week' ? nextWeek : picked

  return (
    <section ref={panel} aria-label={`Snooze ${name}`} className={cn(CARD, 'flex flex-col gap-4 p-5')}>
      <div>
        <h3 className="text-[17px] font-medium leading-6">Snooze {name}</h3>
        <p className="text-[14px] text-v2-text-secondary">
          The case leaves your list and comes back on the day you pick.
        </p>
      </div>
      <RadioGroup
        aria-label="Reason"
        value={reason}
        disabled={busy}
        onValueChange={(value) => setReason(value as Reason)}
        orientation="vertical"
        className="gap-2"
      >
        {SNOOZE_REASONS.map((option, i) => (
          <div key={option} className="flex items-center gap-2">
            <RadioGroupItem value={option} id={`${uid}-r-${i}`} />
            <Label htmlFor={`${uid}-r-${i}`} className="text-sm font-normal">
              {option}
            </Label>
          </div>
        ))}
      </RadioGroup>
      <RadioGroup
        aria-label="Comes back"
        value={when}
        disabled={busy}
        onValueChange={(value) => setWhen(value as When)}
        orientation="vertical"
        className="gap-2"
      >
        <div className="flex items-center gap-2">
          <RadioGroupItem value="tomorrow" id={`${uid}-w-tomorrow`} />
          <Label htmlFor={`${uid}-w-tomorrow`} className="text-sm font-normal">
            Tomorrow ({formatDate(tomorrow)})
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="week" id={`${uid}-w-week`} />
          <Label htmlFor={`${uid}-w-week`} className="text-sm font-normal">
            In a week ({formatDate(nextWeek)})
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="pick" id={`${uid}-w-pick`} />
          <Label htmlFor={`${uid}-w-pick`} className="text-sm font-normal">
            Pick a date
          </Label>
        </div>
      </RadioGroup>
      <Fold open={when === 'pick'} className="-mt-4">
        <div className="w-44 pt-4">
          <DateField
            id={`${uid}-date`}
            label="Comes Back On"
            value={picked}
            min={tomorrow}
            today={today}
            onChange={setPicked}
          />
        </div>
      </Fold>
      {error ? (
        <p role="alert" className="text-[14px] text-v2-danger-fg">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="primary" disabled={busy || !dueOn} onClick={() => onSnooze(reason, dueOn)}>
          {busy ? 'Snoozing…' : `Snooze Until ${formatDate(dueOn)}`}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          className="px-2 text-v2-text-secondary underline underline-offset-4 hover:bg-transparent hover:text-v2-text"
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </section>
  )
}
