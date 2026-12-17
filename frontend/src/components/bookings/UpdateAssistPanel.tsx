import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { UpdateAssist } from '@/lib/api'
import { formatDate } from '@/components/case/format'
import { DateField } from './DateField'

type DatePick = 'suggested' | 'tomorrow' | 'other'
const BLOCK = 'grid gap-2 rounded-v2-lg bg-v2-tint-lavender p-4'
const AI = 'text-[12px] font-medium leading-4 text-v2-link'

/**
 * Mortar AI's read of a note, shown before anything is saved. Keep Rewrite or Keep Mine saves the update; the
 * follow-up creates a task only on Keep, and Skip does nothing. The panel only reports the person's choice.
 */
export function UpdateAssistPanel({
  note,
  assist,
  nowSentence,
  today,
  tomorrow,
  saved,
  followDone,
  busy,
  onSave,
  onKeepFollowUp,
  onSkipFollowUp
}: {
  note: string
  assist: UpdateAssist
  /** What the case says to do now, for the before and after lines. */
  nowSentence?: string
  today: string
  tomorrow: string
  /** The update is already recorded (the rewrite choice has been made). */
  saved: boolean
  /** The follow-up has been kept or skipped. */
  followDone: boolean
  busy: boolean
  onSave: (text: string) => void
  onKeepFollowUp: (dueOn: string) => void
  onSkipFollowUp: () => void
}) {
  const { rewrite, followUp, nextSentence } = assist
  const suggested = followUp?.dueOn ?? today
  const [pick, setPick] = useState<DatePick>('suggested')
  const [other, setOther] = useState('')
  const dueOn = pick === 'suggested' ? suggested : pick === 'tomorrow' ? tomorrow : other
  const chips: [DatePick, string][] = [['suggested', formatDate(suggested)]]
  if (tomorrow !== suggested) chips.push(['tomorrow', `Tomorrow (${formatDate(tomorrow)})`])
  chips.push(['other', 'Pick a date'])
  return (
    <div className="grid gap-3" aria-label="Mortar AI read of this update">
      <div role="group" aria-label="Clearer note" className={BLOCK}>
        {rewrite ? (
          <>
            <p className={AI}>Mortar AI offers a clearer note</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-v2-md bg-v2-surface p-3 text-[14px] leading-5">
                <small className="block text-[11px] font-semibold tracking-[0.05em] text-v2-text-muted uppercase">
                  Yours
                </small>
                {note}
              </div>
              <div className="rounded-v2-md bg-v2-surface p-3 text-[14px] leading-5 ring-2 ring-v2-text">
                <small className="block text-[11px] font-semibold tracking-[0.05em] text-v2-text-muted uppercase">
                  Rewrite
                </small>
                {rewrite}
              </div>
            </div>
          </>
        ) : (
          <p className="text-[14px] leading-5">{note}</p>
        )}
        {saved ? (
          <p className="text-[13px] font-medium text-v2-positive-fg">Update recorded.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {rewrite ? (
              <>
                <Button type="button" variant="primary" disabled={busy} onClick={() => onSave(rewrite)}>
                  Keep Rewrite
                </Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => onSave(note)}>
                  Keep Mine
                </Button>
              </>
            ) : (
              <Button type="button" variant="primary" disabled={busy} onClick={() => onSave(note)}>
                Save Update
              </Button>
            )}
          </div>
        )}
      </div>
      {followUp && (
        <div role="group" aria-label="What changes" className={BLOCK}>
          <p className={AI}>What to do changes because of your note</p>
          {nextSentence && (
            <div className="grid gap-1 text-[14px] leading-5">
              {nowSentence && <p className="text-v2-text-muted line-through">Now: {nowSentence}</p>}
              <p className="font-semibold">Next: {nextSentence}</p>
            </div>
          )}
          <h3 className="text-[16px] leading-6 font-semibold">Follow-up: {followUp.title}</h3>
          <p className="text-[13px] leading-[18px] text-v2-text-secondary">
            {followUp.reason} Nothing is set until you press Keep.
          </p>
          {followDone ? (
            <p className="text-[13px] text-v2-text-muted">Done.</p>
          ) : (
            <>
              <div role="radiogroup" aria-label="Date" className="flex flex-wrap gap-2">
                {chips.map(([value, label]) => (
                  <label
                    key={value}
                    className="flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border-2 border-v2-strong bg-v2-surface px-3.5 text-[14px] font-semibold has-checked:border-v2-text"
                  >
                    <input
                      type="radio"
                      name="follow-up-date"
                      checked={pick === value}
                      onChange={() => setPick(value)}
                      className="accent-v2-text"
                    />
                    {label}
                  </label>
                ))}
              </div>
              {pick === 'other' && (
                <DateField
                  id="follow-up-date"
                  label="Follow-up date"
                  value={other}
                  onChange={setOther}
                  min={today}
                  today={today}
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="accent" disabled={busy || !dueOn} onClick={() => onKeepFollowUp(dueOn)}>
                  Keep: {followUp.title}
                </Button>
                <Button type="button" variant="ghost" disabled={busy} onClick={onSkipFollowUp}>
                  Skip
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
