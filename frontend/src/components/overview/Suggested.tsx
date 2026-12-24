import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  type Booking,
  type CaseSummary,
  type Snapshot,
  type StaffProfile,
  type NextActionSuggestion
} from '@mortar/core'
import { DECISION_TOASTS, waitingReadings } from '@/components/bookings/MessagesPanel'
import { documentStepLabel } from '@/components/chase/chase'
import { matchesSuggestedTask } from '@/components/chase/today'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import type { CaseNextStep, NextStep } from '@/components/case/nextStep'
import { SuggestionCard, StatusPill } from '@/components/v2/Card'
import { Swap } from '@/components/ui/arrive'
import { Button } from '@/components/ui/button'
import { ApiError, reviewEvent } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'
import { daysTitle } from '@/components/chase/worklist'
import type { OverdueCase } from '@/components/manager/managerQueue'
import { OverviewErrorToast } from './Overview'
import { OVERDUE_DAYS } from './queue'

/** On a desk the Suggestion Card is a card of the page, its actions at the bottom. */
const TILE =
  'rounded-v2-lg p-5 shadow-v2-card xl:[@media(max-height:959px)]:gap-2 xl:[@media(max-height:959px)]:p-4 xl:[@media(max-height:895px)]:gap-1.5 xl:[@media(max-height:895px)]:[&>p]:text-[14px] xl:[@media(max-height:895px)]:[&>p]:leading-5 [&>div:last-child]:mt-auto'
/** As one slim line across the page; on a phone its reason and actions stack like the card's. */
const ROW =
  'rounded-v2-lg px-5 shadow-v2-card max-sm:gap-y-3 max-sm:py-5 max-sm:[&>p>span]:mt-3 max-sm:[&>p>span]:ml-0 max-sm:[&>p>span]:block'

export function ManagerSuggested({
  item,
  busy,
  onSend
}: {
  item?: OverdueCase
  busy: boolean
  onSend: (item: OverdueCase) => Promise<string[]>
}) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  if (!item?.recipient || hidden.has(item.booking.id)) {
    return (
      <Swap id={hidden.size} className="grid min-w-0">
        <SuggestionCard suggestion="No Follow-Up Suggested" />
      </Swap>
    )
  }

  const dismiss = () => {
    setHidden((ids) => new Set([...ids, item.booking.id]))
    document.getElementById('overview-queue')?.focus()
  }
  const send = async () => {
    const sent = await onSend(item)
    if (sent.includes(item.booking.id)) dismiss()
  }
  // Lower case reads as a sentence; acronyms such as SPA and LO keep their capitals.
  const step = documentStepLabel(item.step.label, item.step.document)
    .split(' ')
    .map((word) => (/^[A-Z]{2,}$/.test(word) ? word : word.toLowerCase()))
    .join(' ')
  return (
    <Swap id={hidden.size} className="grid min-w-0">
      <SuggestionCard
        suggestion={
          <>
            Ask {item.recipient.name} to <strong className="font-medium">{step}</strong>{' '}
            {item.step.learned ? 'for' : 'about'} {item.booking.unit}.
          </>
        }
        reason={item.step.learned && <LearnedByMortar />}
        actions={
          <>
            <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => void send()}>
              Send Follow-Up
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={dismiss}>
              Dismiss
            </Button>
          </>
        }
      />
    </Swap>
  )
}

export function OverviewSuggested({
  snapshot,
  cases,
  steps,
  readings,
  suggestions,
  profile,
  onCreate,
  onChanged,
  learnedLinkOn = null,
  variant = 'card'
}: {
  /** One slim line, for a desk whose page has no column for the card. */
  variant?: 'card' | 'row'

  /** The booking whose Learned By Mortar link is already on the page, so this card does not repeat it. */
  learnedLinkOn?: string | null
  snapshot: Snapshot | null
  cases: readonly CaseSummary[]
  steps: ReadonlyMap<string, CaseNextStep>
  readings: ReadonlyMap<string, number>
  suggestions: ReadonlyMap<string, NextActionSuggestion>
  profile: StaffProfile
  onCreate: (booking: Booking, step: NextStep) => Promise<void>
  onChanged: () => Promise<void>
}) {
  const tile = variant === 'row' ? ROW : TILE
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ id: string; message: string; retry: boolean } | null>(null)
  const byId = new Map(cases.map((summary) => [summary.bookingId, summary]))
  const reading = waitingReadings(snapshot)
    .sort(
      ({ message: a }, { message: b }) =>
        (byId.get(b.bookingId)?.daysSinceEvidence ?? 0) - (byId.get(a.bookingId)?.daysSinceEvidence ?? 0) ||
        b.sentAt.localeCompare(a.sentAt)
    )
    .flatMap(({ message, event, label }) => {
      const summary = byId.get(message.bookingId)
      if (!summary || !readings.has(message.bookingId) || hidden.has(event.id)) return []
      return [{ event, label, quietDays: summary.daysSinceEvidence }]
    })[0]
  const suggestion = snapshot?.bookings
    .flatMap((booking) => {
      const summary = byId.get(booking.id)
      const next = steps.get(booking.id)
      const ai = suggestions.get(booking.id)
      if (!summary || !next || next.waitingOnNobody || !ai || ai.meta.source === 'unavailable' || ai.meta.stale)
        return []
      // A step What Works kept leads here as it does on the case, even when Mortar AI suggests another.
      const step = next.defaultStep.learned ? next.defaultStep : (next.alternativeStep ?? next.defaultStep)
      if (
        hidden.has(booking.id) ||
        snapshot.tasks.some((task) => task.status === 'open' && matchesSuggestedTask(task, booking, step))
      )
        return []
      return [{ booking, step, since: summary.daysSinceEvidence }]
    })
    .sort((a, b) => b.since - a.since)[0]

  const dismiss = (id: string) => setHidden((ids) => new Set([...ids, id]))
  const save = async (id: string, run: () => Promise<void>, message: string) => {
    if (busy) return
    setBusy(true)
    setFailure(null)
    try {
      await run()
      dismiss(id)
    } catch (error) {
      if (error instanceof ApiError && (error.status === null || error.status >= 500)) {
        await onChanged()
        setFailure({ id, message: 'Could Not Confirm The Save. Check The Booking Before Trying Again.', retry: false })
      } else {
        setFailure({ id, message, retry: true })
      }
    } finally {
      setBusy(false)
    }
  }

  const dismissReading = reading
    ? () =>
        void save(
          reading.event.id,
          async () => {
            await reviewEvent(reading.event.id, { decision: 'dismiss', reviewer: profile.name })
            notify.success(DECISION_TOASTS.dismiss, { href: `/bookings/${reading.event.bookingId}` })
            await onChanged()
          },
          'Could Not Dismiss The Reading.'
        )
    : undefined
  const confirmSuggestion = suggestion
    ? () =>
        void save(
          suggestion.booking.id,
          () => onCreate(suggestion.booking, suggestion.step),
          'Could Not Save The Task.'
        )
    : undefined
  const currentId = reading?.event.id ?? suggestion?.booking.id
  const retry = failure?.retry && failure.id === currentId ? (dismissReading ?? confirmSuggestion) : undefined

  return (
    <>
      {/* Counts what this person settled, so only their own press moves the card, not a change from another window. */}
      <Swap id={hidden.size} className="grid min-w-0">
        {reading ? (
          <SuggestionCard
            variant={variant}
            className={tile}
            suggestion={
              <>
                <strong className="font-medium">{reading.label}</strong> For {reading.event.bookingId}
              </>
            }
            reason={
              reading.quietDays > 0 && (
                <StatusPill tone={reading.quietDays >= OVERDUE_DAYS ? 'danger' : 'neutral'}>
                  No Update For {daysTitle(reading.quietDays)}
                </StatusPill>
              )
            }
            actions={
              <>
                <Button asChild variant="secondary" size="sm">
                  <Link to={`/bookings/${reading.event.bookingId}?view=messages`}>Review Reading</Link>
                </Button>
                <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={dismissReading}>
                  Dismiss
                </Button>
              </>
            }
          />
        ) : suggestion ? (
          <SuggestionCard
            variant={variant}
            className={tile}
            suggestion={`${documentStepLabel(suggestion.step.label, suggestion.step.document)} for ${suggestion.booking.unit}, ${suggestion.booking.buyer.name}.`}
            reason={suggestion.step.learned && suggestion.booking.id !== learnedLinkOn && <LearnedByMortar />}
            actions={
              <>
                <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={confirmSuggestion}>
                  Confirm
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    setFailure(null)
                    dismiss(suggestion.booking.id)
                  }}
                >
                  Dismiss
                </Button>
              </>
            }
          />
        ) : (
          <SuggestionCard variant={variant} className={tile} suggestion="Nothing needs a decision today." />
        )}
      </Swap>
      <OverviewErrorToast show={!!failure} message={failure?.message ?? ''} onRetry={retry} />
    </>
  )
}
