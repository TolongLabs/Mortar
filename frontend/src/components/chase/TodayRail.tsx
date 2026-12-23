/**
 * Today's overview and view bodies.
 *
 * The overview is one strip: two workload figures (the first clears the
 * worklist's filters) and a compact third cell, Your Tasks' due shortcut for
 * admins or the busiest desk for the Manager. Below the tabs, each view holds
 * one complete list: Your Tasks, Recent Bookings, or the Manager's Follow-Ups
 * You Sent. No list folds behind a Show More.
 */

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, ChevronRight, Clock, ListChecks, Send } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Booking, CaseSummary, StaffProfile, Task, TeamRow } from '@mortar/core'
import { canManageTaskStatus } from '@mortar/core'
import { OWNER_ROLE_LABELS, RiskChip, STAGE_LABELS, formatDate, formatRm, formatRmCompact } from '@/components/case'
import { DESK_OF_PERSONA, DESK_OF_ROLE, RoleLabel } from '@/components/people/RoleLabel'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Pagination, usePagination } from '@/components/ui/Pagination'
import {
  SelectionIsland,
  bulkFailureMessage,
  focusNextCheckboxOrHeading,
  islandActionClassName,
  runBulk,
  useRowSelection
} from '@/components/ui/RowSelection'
import { notify } from '@/components/ui/toastConfig'
import { PILL_OPTION, PILL_TRACK, SlidingPill } from '@/components/ui/tabs'
import { StatusPill } from '@/components/ui/status-pill'
import { postTask } from '@/lib/api'
import { stepToTask, type CaseNextStep } from '@/components/case/nextStep'
import { cn } from '@/lib/utils'
import type { ManagerCase } from '@/components/manager/managerQueue'
import type { TaskCloseOut as TaskCloseOutValue } from '@/lib/api'
import { actionIcon, blockerIcon, documentStepLabel } from './chase'
import { TaskCloseOut } from './TaskCloseOut'
import { dueOrOverduePhrase, headlineBlocker } from './today'
import { RowBlocker, RowDetails, RowIdentity, Worklist, WorklistRow, daysTitle } from './worklist'

export const EYEBROW = 'text-[11px] font-medium uppercase leading-[14px] tracking-[0.08em] text-v2-text-muted'

/**
 * What the money beside a person's name is, and is not: one hover away
 * wherever the two meet, on Today and on Team.
 */
export const STALLED_VALUE_DEFINITION =
  'Full booking prices of stalled bookings, not a loss estimate. The named person owns the chase, not necessarily the delay.'

const SURFACE = 'rounded-v2-lg bg-v2-surface shadow-v2-card'
const LABEL = 'text-xs leading-4 text-v2-text-muted'

export type TodayFigureCell = {
  label: string
  icon: LucideIcon
  value: string
  /** The scope the number covers, under it. */
  caption: string
  /** The exact figure, for a rounded one. */
  exact?: string
  info?: string
  tone?: 'default' | 'alert'
  /** Applies the filter behind the number. */
  onClick?: () => void
  /** Accessible name for the click, when the number does something. */
  action?: string
  to?: string
}

/** One strip: two figures, then the third cell (spanning both below 1024px). */
export function TodayOverview({ figures, third }: { figures: [TodayFigureCell, TodayFigureCell]; third: ReactNode }) {
  return (
    <section
      aria-label="Today's figures"
      className={cn(
        SURFACE,
        'grid grid-cols-2 lg:grid-cols-[minmax(0,240px)_minmax(0,320px)_minmax(0,1fr)] [&>*]:min-w-0'
      )}
    >
      {figures.map((f, i) => {
        const body = (
          <>
            <span className="flex items-center gap-1.5">
              <f.icon aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
              <span className="text-[13px] leading-[18px] text-v2-text-muted">{f.label}</span>
            </span>
            <span
              title={f.exact}
              className={cn(
                'whitespace-nowrap text-2xl leading-8 tracking-[-0.04em] tabular-nums sm:text-[30px] sm:leading-[34px]',
                f.tone === 'alert' ? 'text-v2-danger-fg' : 'text-v2-text'
              )}
            >
              {f.value}
              {f.exact ? <span className="sr-only">, exactly {f.exact}</span> : null}
            </span>
            <span className={LABEL}>{f.caption}</span>
          </>
        )
        const className = cn(
          'flex grow flex-col items-start gap-1 text-left',
          (f.onClick || f.to) &&
            'rounded-v2-xs outline-none transition-colors duration-[var(--motion-fast)] hover:text-v2-link focus-visible:ring-2 focus-visible:ring-v2-focus'
        )
        return (
          <div
            key={i}
            className={cn(
              'flex min-w-0 items-start gap-1 px-4 py-3 sm:px-5',
              i === 0 ? 'border-r border-v2-hairline' : 'lg:border-r lg:border-v2-hairline'
            )}
          >
            {f.to ? (
              <Link to={f.to} aria-label={f.action} className={className}>
                {body}
              </Link>
            ) : f.onClick ? (
              <button type="button" onClick={f.onClick} aria-label={f.action} className={className}>
                {body}
              </button>
            ) : (
              <div className={className}>{body}</div>
            )}
            {f.info ? (
              <span className="shrink-0">
                <InfoTooltip text={f.info} />
              </span>
            ) : null}
          </div>
        )
      })}
      <div className="col-span-2 min-w-0 border-t border-v2-hairline px-4 py-3 sm:px-5 lg:col-span-1 lg:border-t-0">
        {third}
      </div>
    </section>
  )
}

/** The admin third cell: a direct way into Your Tasks, counting overdue ones honestly. */
export function TasksShortcut({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="flex items-center gap-1.5">
        <ListChecks aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
        <span className="text-[13px] leading-[18px] text-v2-text-muted">Your Tasks</span>
      </span>
      <Button
        type="button"
        variant="link"
        onClick={onOpen}
        className="-mx-1 flex max-w-full items-center gap-1 px-1 text-sm font-medium leading-6"
      >
        <span className="truncate">{dueOrOverduePhrase(count)}</span>
        <ChevronRight aria-hidden="true" className="size-4" />
      </Button>
      <span className={LABEL}>Assigned To You</span>
    </div>
  )
}

/** The Manager's third cell: the desk holding the most overdue work, with a way to Team. */
export function BusiestDesk({ row }: { row: TeamRow | undefined }) {
  if (!row)
    return (
      <div className="flex flex-col gap-1">
        <span className="text-[13px] leading-[18px] text-v2-text-muted">Busiest Desk</span>
        <span className="text-sm text-v2-text-muted">No Desk Has Stalled Work</span>
      </div>
    )
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[13px] leading-[18px] text-v2-text-muted">Busiest Desk</span>
        <span className="flex min-w-0 items-center gap-2">
          <RoleLabel desk={DESK_OF_PERSONA[row.persona]} />
          <span className="min-w-0 truncate text-sm font-medium">{row.name}</span>
        </span>
        <span className={LABEL}>
          {row.stalled} Stalled ·{' '}
          <span className="tabular-nums" title={formatRm(row.valueAtRisk)}>
            {formatRmCompact(row.valueAtRisk)}
          </span>
          <InfoTooltip text={`Stalled booking value. ${STALLED_VALUE_DEFINITION}`} />
        </span>
      </div>
      <Link
        to="/team"
        className="group flex items-center gap-1 rounded-v2-xs text-[13px] font-medium outline-none hover:text-v2-link focus-visible:ring-2 focus-visible:ring-v2-focus"
      >
        Open Team
        <ArrowRight aria-hidden="true" className="size-3.5 transition-transform group-hover:translate-x-0.5" />
      </Link>
    </div>
  )
}

/** A view's heading: Title Case section title, a muted count line, and controls on the right. */
export function ViewHeader({
  title,
  headingId,
  detail,
  info,
  children
}: {
  title: string
  /** Lets focus land on the heading when the list under it empties. */
  headingId?: string
  detail?: string
  info?: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2
          id={headingId}
          tabIndex={headingId ? -1 : undefined}
          className="flex items-center gap-1 text-[17px] font-medium leading-6 tracking-[-0.01em] text-v2-text outline-none"
        >
          {title}
          {info ? <InfoTooltip text={info} /> : null}
        </h2>
        {detail ? <p className="text-[13px] leading-[18px] text-v2-text-muted">{detail}</p> : null}
      </div>
      {children}
    </div>
  )
}

/** A task's due date as one pill: overdue, due today, or the date. */
function DuePill({ dueOn, referenceDate }: { dueOn: string; referenceDate: string }) {
  if (dueOn < referenceDate) return <StatusPill tone="danger">Overdue</StatusPill>
  if (dueOn === referenceDate) return <StatusPill tone="warning">Due Today</StatusPill>
  return <StatusPill tone="neutral">Due {formatDate(dueOn)}</StatusPill>
}

const TEXT_LINK =
  'relative rounded-v2-xs font-medium text-v2-text underline underline-offset-4 outline-none after:absolute after:-inset-y-[3px] after:inset-x-0 hover:text-v2-link focus-visible:ring-2 focus-visible:ring-v2-focus'

const LINK_AFTER = 'relative after:absolute after:-inset-y-[3px] after:inset-x-0'

/**
 * Your Tasks: every open task in scope, Manager follow-ups first, then by due
 * date, with a Mine/Everyone switch. Rows expand for task and case details;
 * Complete Tasks on the bulk-action island opens one close-out dialog for every
 * selected task. The booking identity opens the case page.
 */
export function YourTasks({
  mine,
  everyone,
  mineOnly,
  onMineOnly,
  profile,
  referenceDate,
  completing,
  onComplete,
  onRefresh,
  bookings,
  cases,
  active = true
}: {
  mine: readonly Task[]
  everyone: readonly Task[]
  mineOnly: boolean
  onMineOnly: (mineOnly: boolean) => void
  profile: StaffProfile
  referenceDate: string
  completing: ReadonlySet<string>
  /** Saves the close-out; returns `true` once the task is closed (or throws on error). */
  onComplete: (task: Task, closeOut: TaskCloseOutValue) => Promise<boolean>
  onRefresh?: () => Promise<void> | void
  bookings?: ReadonlyMap<string, Booking>
  cases?: ReadonlyMap<string, CaseSummary>
  active?: boolean
}) {
  const whosePill = useId()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [closingBatch, setClosingBatch] = useState(false)
  const [submittedTasks, setSubmittedTasks] = useState<Task[] | null>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const completeButtonRef = useRef<HTMLButtonElement>(null)
  const focusAfterCloseRef = useRef<(() => void) | null>(null)
  const tasks = useMemo(
    () =>
      [...(mineOnly ? mine : everyone)].sort(
        (a, b) =>
          Number(!!b.managerFlaggedBy) - Number(!!a.managerFlaggedBy) ||
          a.dueOn.localeCompare(b.dueOn) ||
          a.title.localeCompare(b.title)
      ),
    [mine, everyone, mineOnly]
  )
  const { pageRows, pagination } = usePagination(tasks)
  const { selectedIds: rawSelectedIds, toggle, toggleAll, clear } = useRowSelection()

  const [prevActive, setPrevActive] = useState(active)
  if (prevActive !== active) {
    setPrevActive(active)
    if (!active && rawSelectedIds.length > 0) clear()
    if (!active && dialogOpen) setDialogOpen(false)
  }

  const selectableIds = useMemo(
    () => new Set(tasks.filter((t) => canManageTaskStatus(t, profile)).map((t) => t.id)),
    [tasks, profile]
  )
  const selectedIds = useMemo(
    () => rawSelectedIds.filter((id) => selectableIds.has(id)),
    [rawSelectedIds, selectableIds]
  )
  const selectedTasks = useMemo(() => tasks.filter((t) => selectedIds.includes(t.id)), [tasks, selectedIds])
  const pageSelectableIds = useMemo(
    () => pageRows.filter((t) => canManageTaskStatus(t, profile)).map((t) => t.id),
    [pageRows, profile]
  )
  const allSelected = pageSelectableIds.length > 0 && pageSelectableIds.every((id) => selectedIds.includes(id))
  const someSelected = !allSelected && pageSelectableIds.some((id) => selectedIds.includes(id))

  if (dialogOpen && !closingBatch && selectedTasks.length === 0) {
    setDialogOpen(false)
  }

  const dialogTasks = submittedTasks ?? selectedTasks

  const closeDialog = () => {
    if (closingBatch) return
    setDialogOpen(false)
    completeButtonRef.current?.focus()
  }

  const completeSelected = async (closeOut: TaskCloseOutValue) => {
    if (closingBatch || selectedTasks.length === 0) return
    const batch = [...selectedTasks]
    const pageIdsBefore = [...pageSelectableIds]
    setClosingBatch(true)
    setSubmittedTasks(batch)
    let failure: unknown = null
    try {
      const { done, failed, unknown } = await runBulk(
        batch,
        async (task) => {
          const ok = await onComplete(task, closeOut)
          if (!ok) throw new Error('')
        },
        (error) => {
          failure = error
        }
      )
      const doneIds = done.map((t) => t.id)
      if (doneIds.length > 0) toggleAll(doneIds, false)
      if (doneIds.length > 0 || unknown) await onRefresh?.()
      if (!failed) {
        if (done.length === 1) {
          const closed = done[0]!
          notify.success(
            closeOut.followUpOn
              ? `Completed: ${closed.title}. Follow-up due ${formatDate(closeOut.followUpOn)}.`
              : `Completed: ${closed.title}`,
            { href: `/bookings/${closed.bookingId}` }
          )
        } else {
          const bookings = [...new Set(done.map((t) => t.bookingId))]
          notify.success(`Closed ${done.length} tasks.`, {
            href: bookings.length === 1 ? `/bookings/${bookings[0]}` : '/bookings'
          })
        }
        focusAfterCloseRef.current = () =>
          focusNextCheckboxOrHeading(sectionRef.current, pageIdsBefore, doneIds, 'today-tasks-heading')
        setDialogOpen(false)
      } else {
        const reason = failure instanceof Error ? failure.message : ''
        notify.error(
          bulkFailureMessage({
            verb: 'Closed',
            singular: 'task',
            plural: 'tasks',
            doneCount: done.length,
            total: batch.length,
            unknown,
            reason: unknown ? undefined : reason
          })
        )
        if (unknown) {
          focusAfterCloseRef.current = () => {
            if (completeButtonRef.current) completeButtonRef.current.focus()
            else document.getElementById('today-tasks-heading')?.focus()
          }
          setDialogOpen(false)
        }
      }
    } finally {
      setClosingBatch(false)
      setSubmittedTasks(null)
    }
  }

  return (
    <section ref={sectionRef} aria-label="Your tasks" className="flex flex-col gap-3">
      <ViewHeader
        title="Your Tasks"
        headingId="today-tasks-heading"
        detail={`${tasks.length} Open · Manager Follow-Ups First, Then Due Date`}
      >
        <div role="group" aria-label="Whose tasks" className={PILL_TRACK}>
          {[
            { label: 'Mine', on: mineOnly, value: true },
            { label: 'Everyone', on: !mineOnly, value: false }
          ].map((option) => (
            <button
              key={option.label}
              type="button"
              aria-pressed={option.on}
              disabled={closingBatch}
              onClick={() => {
                onMineOnly(option.value)
                pagination.onPageChange(1)
                clear()
              }}
              className={cn(PILL_OPTION, option.on ? 'text-v2-text' : 'text-v2-text-secondary hover:text-v2-text')}
            >
              {option.on && <SlidingPill id={whosePill} chosen={mineOnly} />}
              {option.label}
            </button>
          ))}
        </div>
      </ViewHeader>
      {tasks.length === 0 ? (
        <div className={cn(SURFACE, 'px-4 py-6 text-center')}>
          <p className="text-sm font-medium text-v2-text">{mineOnly ? 'No Open Tasks For You' : 'No Open Tasks'}</p>
          {mineOnly ? (
            <p className="mt-1 text-[13px] text-v2-text-muted">Recommended Actions Are Ready When You Are</p>
          ) : null}
        </div>
      ) : (
        <Worklist
          label="Your tasks"
          selection={{
            allSelected,
            someSelected,
            disabled: closingBatch || pageSelectableIds.length === 0,
            onToggleAll: (checked) => {
              if (!closingBatch) toggleAll(pageSelectableIds, checked)
            }
          }}
          footer={<Pagination {...pagination} />}
        >
          {pageRows.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              booking={bookings?.get(task.bookingId)}
              caseSummary={cases?.get(task.bookingId)}
              mineOnly={mineOnly}
              selectable={canManageTaskStatus(task, profile)}
              selected={selectedIds.includes(task.id)}
              onToggleSelected={() => {
                if (!closingBatch) toggle(task.id)
              }}
              referenceDate={referenceDate}
              busy={completing.has(task.id)}
            />
          ))}
        </Worklist>
      )}
      {active ? (
        <SelectionIsland
          count={selectedTasks.length}
          label="Selected tasks actions"
          disabled={closingBatch}
          onClear={() => {
            if (!closingBatch) clear()
          }}
        >
          <Button
            ref={completeButtonRef}
            type="button"
            size="sm"
            variant="ghost"
            className={islandActionClassName}
            disabled={closingBatch}
            onClick={() => setDialogOpen(true)}
          >
            <Check aria-hidden="true" />
            Complete Tasks
          </Button>
        </SelectionIsland>
      ) : null}
      <Dialog
        open={dialogOpen && dialogTasks.length > 0}
        onOpenChange={(open) => {
          if (!open) closeDialog()
        }}
      >
        <DialogContent
          onEscapeKeyDown={(event) => {
            if (closingBatch) event.preventDefault()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const pendingFocus = focusAfterCloseRef.current
            focusAfterCloseRef.current = null
            if (pendingFocus) {
              pendingFocus()
              return
            }
            completeButtonRef.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {dialogTasks.length === 1 ? 'Complete Task' : `Complete ${dialogTasks.length} Tasks`}
            </DialogTitle>
            <DialogDescription>
              {dialogTasks.length === 1 ? dialogTasks[0].title : 'Record what happened to close every selected task.'}
            </DialogDescription>
          </DialogHeader>
          {dialogTasks.length > 0 ? (
            <TaskCloseOut
              task={dialogTasks.length === 1 ? dialogTasks[0] : undefined}
              title={dialogTasks.length === 1 ? undefined : `Close Out ${dialogTasks.length} Tasks`}
              referenceDate={referenceDate}
              busy={closingBatch}
              embedded
              onClose={(closeOut) => void completeSelected(closeOut)}
              onCancel={closeDialog}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}

function TaskRow({
  task,
  booking,
  caseSummary,
  mineOnly,
  selectable,
  selected,
  onToggleSelected,
  referenceDate,
  busy
}: {
  task: Task
  booking?: Booking
  caseSummary?: CaseSummary
  mineOnly: boolean
  selectable: boolean
  selected: boolean
  onToggleSelected: () => void
  referenceDate: string
  busy: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const label = booking ? `${booking.unit} · ${task.title}` : `${task.bookingId} · ${task.title}`

  return (
    <WorklistRow
      testId={`task-row-${task.id}`}
      rowId={task.id}
      label={label}
      selected={selected}
      onToggleSelected={onToggleSelected}
      selectable={selectable}
      expanded={expanded}
      onToggleExpanded={() => setExpanded((v) => !v)}
      identity={
        <Link
          to={`/bookings/${task.bookingId}`}
          aria-label={
            booking ? `Open ${booking.unit}: ${booking.id} · ${booking.buyer.name}` : `Open ${task.bookingId}`
          }
          className="-mx-1 flex max-w-full flex-col items-start rounded-v2-xs px-1 py-0.5 text-left transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover"
        >
          {booking ? (
            <>
              <span className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-v2-mono text-[13px] font-medium leading-[18px] text-v2-text underline decoration-v2-hairline underline-offset-4">
                  {booking.unit}
                </span>
                <span className="text-sm leading-5 text-v2-text">{booking.buyer.name}</span>
              </span>
              <span className="font-v2-mono text-[13px] leading-[18px] text-v2-text-muted">{task.bookingId}</span>
            </>
          ) : (
            <span className="font-v2-mono text-[13px] font-medium leading-[18px] text-v2-text underline decoration-v2-hairline underline-offset-4">
              {task.bookingId}
            </span>
          )}
        </Link>
      }
      blocker={<RowBlocker icon={actionIcon(task.action)} text={busy ? 'Completing…' : task.title} generic={false} />}
      action={
        <div className="flex min-w-0 flex-col items-start gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <DuePill dueOn={task.dueOn} referenceDate={referenceDate} />
            {task.managerFlaggedBy ? (
              <span className="text-xs text-v2-text-muted">From {task.managerFlaggedBy}</span>
            ) : null}
          </div>
          {!mineOnly ? (
            <RoleLabel desk={DESK_OF_ROLE[task.ownerRole]} className="w-fit">
              {OWNER_ROLE_LABELS[task.ownerRole]} · {task.ownerName}
            </RoleLabel>
          ) : null}
        </div>
      }
      details={
        expanded ? (
          <RowDetails
            facts={[
              { label: 'Booking', value: task.bookingId },
              { label: 'Due', value: formatDate(task.dueOn) },
              { label: 'Owner', value: `${OWNER_ROLE_LABELS[task.ownerRole]} · ${task.ownerName}` },
              { label: 'Created', value: formatDate(task.createdAt) }
            ]}
            blockers={caseSummary ? caseSummary.stallReasons : ['No Blocker Recorded']}
            step={
              <div className="flex flex-col items-start gap-1.5">
                <span className="font-medium text-v2-text">{task.title}</span>
                <Link to={`/bookings/${task.bookingId}`} className={TEXT_LINK}>
                  Open Case
                </Link>
              </div>
            }
          />
        ) : null
      }
    />
  )
}

/** Every booking created in the last seven days, newest first; each opens the case panel. */
export function RecentBookings({
  bookings,
  cases,
  steps,
  canOpen,
  onOpen
}: {
  bookings: readonly Booking[]
  cases?: ReadonlyMap<string, CaseSummary>
  steps?: ReadonlyMap<string, CaseNextStep>
  canOpen: (id: string) => boolean
  onOpen: (id: string) => void
}) {
  const mutableBookings = useMemo(() => [...bookings], [bookings])
  const { pageRows, pagination } = usePagination(mutableBookings)

  return (
    <section aria-label="Recent bookings" className="flex flex-col gap-3">
      <ViewHeader title="Recent Bookings" detail="Added In The Last 7 Days · Newest First" />
      {bookings.length === 0 ? (
        <div className={cn(SURFACE, 'px-4 py-6 text-center text-sm font-medium text-v2-text')}>
          No New Bookings This Week
        </div>
      ) : (
        <Worklist label="Recent bookings" footer={<Pagination {...pagination} />}>
          {pageRows.map((booking) => (
            <RecentBookingRow
              key={booking.id}
              booking={booking}
              summary={cases?.get(booking.id)}
              next={steps?.get(booking.id)}
              canOpen={canOpen(booking.id)}
              onOpen={() => onOpen(booking.id)}
            />
          ))}
        </Worklist>
      )}
    </section>
  )
}

function RecentBookingRow({
  booking,
  summary,
  next,
  canOpen,
  onOpen
}: {
  booking: Booking
  summary?: CaseSummary
  next?: CaseNextStep
  canOpen: boolean
  onOpen: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const headline = summary ? headlineBlocker(summary.stallReasons) : null

  return (
    <WorklistRow
      testId={`recent-booking-${booking.id}`}
      label={`${booking.unit} · ${booking.buyer.name}`}
      expanded={expanded}
      onToggleExpanded={() => setExpanded((v) => !v)}
      identity={
        canOpen ? (
          <RowIdentity booking={booking} onInspect={onOpen} />
        ) : (
          <div className="-mx-1 flex max-w-full flex-col items-start px-1 py-0.5 text-left">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-v2-mono text-[13px] font-medium leading-[18px] text-v2-text">{booking.unit}</span>
              <span className="text-sm leading-5 text-v2-text">{booking.buyer.name}</span>
            </span>
            <span className="font-v2-mono text-[13px] leading-[18px] text-v2-text-muted">{booking.id}</span>
          </div>
        )
      }
      blocker={
        <RowBlocker
          icon={summary ? blockerIcon(summary.stallReasons, next?.defaultStep.document) : Clock}
          text={headline?.text ?? 'No Stall Recorded'}
          generic={headline?.generic ?? true}
        />
      }
      action={<span className="text-sm font-medium tabular-nums text-v2-text">{formatRm(booking.priceRm)}</span>}
      details={
        expanded ? (
          summary ? (
            <RowDetails
              facts={[
                { label: 'Stage', value: STAGE_LABELS[summary.stage] },
                { label: 'Booking Age', value: daysTitle(summary.bookingAgeDays), numeric: true },
                { label: 'Booking Value', value: formatRm(booking.priceRm), numeric: true },
                { label: 'Financing Risk', value: <RiskChip risk={summary.risk} /> }
              ]}
              blockers={summary.stallReasons}
              step={
                <div className="flex flex-col items-start gap-1.5">
                  {next ? (
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium text-v2-text">
                        {documentStepLabel(next.defaultStep.label, next.defaultStep.document)}
                      </span>
                      {!next.waitingOnNobody ? <RoleLabel desk={DESK_OF_ROLE[next.defaultStep.ownerRole]} /> : null}
                    </span>
                  ) : null}
                  {canOpen ? (
                    <Button type="button" variant="link" onClick={onOpen} className={LINK_AFTER}>
                      Open Case
                    </Button>
                  ) : null}
                </div>
              }
            />
          ) : (
            <RowDetails
              facts={[{ label: 'Booking Value', value: formatRm(booking.priceRm), numeric: true }]}
              blockers={[]}
              step={<span className="text-v2-text-muted">No Case Data</span>}
            />
          )
        ) : null
      }
    />
  )
}

/**
 * The Manager's follow-ups that still stand: case, blocker, recipient and where
 * the follow-up is. A follow-up stands only until a confirmed update follows it,
 * so a closed task listed here was closed without one: it never reads Answered,
 * and shows what its close-out said instead.
 */
export function FollowUpsSent({
  cases,
  onOpen,
  referenceDate,
  managerName,
  onSent,
  active = true
}: {
  cases: readonly ManagerCase[]
  onOpen: (id: string) => void
  referenceDate: string
  managerName: string
  onSent: () => Promise<void> | void
  active?: boolean
}) {
  const [sending, setSending] = useState(false)
  const sectionRef = useRef<HTMLElement>(null)
  const pendingFocusRef = useRef<{ orderedIds: string[]; removedIds: string[] } | null>(null)
  const mutableCases = useMemo(() => [...cases], [cases])
  const { pageRows, pagination } = usePagination(mutableCases)
  const { selectedIds: rawSelectedIds, toggle, toggleAll, clear } = useRowSelection()

  const [prevActive, setPrevActive] = useState(active)
  if (prevActive !== active) {
    setPrevActive(active)
    if (!active && rawSelectedIds.length > 0) clear()
  }

  useEffect(() => {
    if (!active || sending || !pendingFocusRef.current) return
    const { orderedIds, removedIds } = pendingFocusRef.current
    pendingFocusRef.current = null
    focusNextCheckboxOrHeading(sectionRef.current, orderedIds, removedIds, 'today-followups-heading')
  }, [active, sending])

  const isSelectable = (item: ManagerCase) => item.followUp?.status === 'done' && Boolean(item.recipient)
  const selectableIds = useMemo(() => new Set(cases.filter(isSelectable).map((c) => c.booking.id)), [cases])
  const selectedIds = useMemo(
    () => rawSelectedIds.filter((id) => selectableIds.has(id)),
    [rawSelectedIds, selectableIds]
  )
  const selectedCases = useMemo(() => cases.filter((c) => selectedIds.includes(c.booking.id)), [cases, selectedIds])
  const pageSelectableIds = useMemo(() => pageRows.filter(isSelectable).map((c) => c.booking.id), [pageRows])
  const allSelected = pageSelectableIds.length > 0 && pageSelectableIds.every((id) => selectedIds.includes(id))
  const someSelected = !allSelected && pageSelectableIds.some((id) => selectedIds.includes(id))

  const reflagSelected = async () => {
    if (sending || selectedCases.length === 0) return
    const batch = selectedCases.filter((item) => Boolean(item.recipient))
    if (batch.length === 0) return
    const pageIdsBefore = [...pageSelectableIds]
    setSending(true)
    let failure: unknown = null
    try {
      const { done, failed, unknown } = await runBulk(
        batch,
        async (item) => {
          await postTask({
            ...stepToTask(item.step, item.booking, referenceDate, { daysUntilDue: 0 }),
            ownerRole: item.ownerRole,
            ownerName: item.recipient!.name,
            managerFlaggedBy: managerName
          })
        },
        (error) => {
          failure = error
        }
      )
      const doneIds = done.map((item) => item.booking.id)
      if (doneIds.length > 0) toggleAll(doneIds, false)
      if (doneIds.length > 0 || unknown) await onSent()
      if (!failed) {
        const count = doneIds.length
        notify.success(`Follow-up sent for ${count} ${count === 1 ? 'case' : 'cases'}.`, { href: '/chase' })
        pendingFocusRef.current = { orderedIds: pageIdsBefore, removedIds: doneIds }
      } else {
        const reason = failure instanceof Error ? failure.message : 'Could not send the follow-up. Try again.'
        notify.error(
          bulkFailureMessage({
            verb: 'Sent',
            singular: 'follow-up',
            plural: 'follow-ups',
            doneCount: doneIds.length,
            total: batch.length,
            unknown,
            reason: unknown ? undefined : reason
          })
        )
      }
    } finally {
      setSending(false)
    }
  }

  return (
    <section ref={sectionRef} aria-label="Follow-ups you sent" className="flex flex-col gap-3">
      <ViewHeader
        title="Follow-Ups You Sent"
        headingId="today-followups-heading"
        detail="Awaiting Reply Until The Desk Records New Information"
      />
      {cases.length === 0 ? (
        <div className={cn(SURFACE, 'px-4 py-6 text-center')}>
          <p className="text-sm font-medium text-v2-text">No Follow-Ups Waiting On A Reply</p>
          <p className="mt-1 text-[13px] text-v2-text-muted">Request A Follow-Up From Decisions For You</p>
        </div>
      ) : (
        <Worklist
          label="Follow-ups you sent"
          selection={{
            allSelected,
            someSelected,
            disabled: sending || pageSelectableIds.length === 0,
            onToggleAll: (checked) => {
              if (!sending) toggleAll(pageSelectableIds, checked)
            }
          }}
          footer={<Pagination {...pagination} />}
        >
          {pageRows.map((item) => (
            <FollowUpRow
              key={item.booking.id}
              item={item}
              selected={selectedIds.includes(item.booking.id)}
              onToggleSelected={() => {
                if (!sending) toggle(item.booking.id)
              }}
              onOpen={onOpen}
            />
          ))}
        </Worklist>
      )}
      {active ? (
        <SelectionIsland
          count={selectedCases.length}
          label="Selected cases actions"
          disabled={sending}
          onClear={() => {
            if (!sending) clear()
          }}
        >
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={islandActionClassName}
            disabled={sending}
            onClick={() => void reflagSelected()}
          >
            <Send aria-hidden="true" />
            {sending ? 'Sending…' : 'Request Follow-Up Again'}
          </Button>
        </SelectionIsland>
      ) : null}
    </section>
  )
}

function FollowUpRow({
  item,
  selected,
  onToggleSelected,
  onOpen
}: {
  item: ManagerCase
  selected: boolean
  onToggleSelected: () => void
  onOpen: (id: string) => void
}) {
  const { booking, summary, recipient, wait, step, followUp, nextDueOn } = item
  const [expanded, setExpanded] = useState(false)
  const blockers = summary.stallReasons.length > 0 ? summary.stallReasons : [wait?.reason ?? 'Follow-Up Requested']
  const headline = headlineBlocker(summary.stallReasons) ?? {
    text: wait?.reason ?? 'Follow-Up Requested',
    generic: !wait?.reason
  }

  return (
    <WorklistRow
      testId={`followup-card-${booking.id}`}
      rowId={booking.id}
      label={`${booking.unit} · ${booking.buyer.name}`}
      selected={selected}
      onToggleSelected={onToggleSelected}
      selectable={followUp?.status === 'done' && Boolean(recipient)}
      expanded={expanded}
      onToggleExpanded={() => setExpanded((v) => !v)}
      identity={<RowIdentity booking={booking} onInspect={() => onOpen(booking.id)} />}
      blocker={
        <RowBlocker
          icon={blockerIcon(summary.stallReasons, step.document)}
          text={headline.text}
          generic={headline.generic}
        />
      }
      action={
        <div className="flex min-w-0 flex-col items-start gap-1">
          {recipient ? (
            <span className="flex flex-wrap items-center gap-1.5 text-[13px] leading-[18px]">
              <span className="text-v2-text-muted">To</span>
              <RoleLabel desk={DESK_OF_PERSONA[recipient.persona]} />
              <span className="font-medium text-v2-text">{recipient.name}</span>
            </span>
          ) : (
            <span className="text-[13px] leading-[18px] text-v2-text-muted">No One On The Team</span>
          )}
          {followUp?.status === 'open' ? (
            <StatusPill tone="neutral">Awaiting Reply</StatusPill>
          ) : (
            <StatusPill tone="warning">Closed, No Update Yet</StatusPill>
          )}
        </div>
      }
      details={
        expanded ? (
          <RowDetails
            facts={[
              { label: 'Stage', value: STAGE_LABELS[summary.stage] },
              { label: 'Last Update', value: `${daysTitle(summary.daysSinceEvidence)} Ago`, numeric: true },
              { label: 'Booking Value', value: formatRm(booking.priceRm), numeric: true }
            ]}
            blockers={blockers}
            step={
              <div className="flex flex-col items-start gap-1.5">
                <span className="font-medium text-v2-text">{documentStepLabel(step.label, step.document)}</span>
                {followUp?.status === 'done' && followUp.result ? (
                  <p className="text-v2-text">
                    <span className="text-v2-text-muted">Result: </span>
                    {followUp.result}
                  </p>
                ) : null}
                {followUp?.status === 'done' && nextDueOn ? (
                  <span className="text-v2-text-muted">Next Follow-Up {formatDate(nextDueOn)}</span>
                ) : null}
                <Button type="button" variant="link" onClick={() => onOpen(booking.id)} className={LINK_AFTER}>
                  Open Case
                </Button>
              </div>
            }
          />
        ) : null
      }
    />
  )
}
