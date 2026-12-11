/**
 * The parts every Today worklist row shares, admin and Manager alike: the grid,
 * optional row selection, the unit and buyer that open the case panel, the
 * blocker line, the Details disclosure, and a pill that explains its own clock.
 *
 * One raised list holds the rows, divided by rules, with no per-row card,
 * shadow or lift. From 1024px a row reads across Booking, Blocker and Next
 * Step (with a 40px checkbox column when selectable); from 720px identity and
 * blocker stack beside the step; below that a row stacks cleanly inside its
 * card.
 */

import { createContext, useContext, useId, type JSX, type MouseEvent, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { ChevronDown } from 'lucide-react'
import type { Booking } from '@mortar/core'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { StatusPill } from '@/components/ui/status-pill'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

/** The row grid without selection. Column labels sit in `Worklist`, which shares it. */
export const ROW_GRID =
  'grid grid-cols-1 gap-x-3 gap-y-1.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:grid-cols-[minmax(0,24fr)_minmax(0,34fr)_minmax(0,42fr)]'

const SELECT_ROW_GRID =
  'grid grid-cols-[40px_minmax(0,1fr)] gap-x-3 gap-y-1.5 md:grid-cols-[40px_minmax(0,1fr)_minmax(0,1.4fr)] lg:grid-cols-[40px_minmax(0,24fr)_minmax(0,34fr)_minmax(0,42fr)]'

const EYEBROW = 'text-[11px] font-semibold uppercase leading-[14px] tracking-[0.08em] text-muted-foreground'

const WorklistSelectionContext = createContext({ hasSelection: false, disabled: false })

export type WorklistSelection = {
  allSelected: boolean
  someSelected: boolean
  disabled?: boolean
  onToggleAll: (checked: boolean) => void
}

/** The one raised surface the rows sit on, as an ordered list with optional selection and footer. */
export function Worklist({
  label,
  selection,
  footer,
  tour,
  children
}: {
  label: string
  /** The Guided Tour anchor for the list. */
  tour?: string
  selection?: WorklistSelection
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <div data-tour={tour} className="overflow-hidden rounded-md border border-card-border bg-card shadow-card">
      {selection ? (
        <div
          className={cn(
            SELECT_ROW_GRID,
            'items-center border-b border-border px-3 py-2 text-xs text-muted-foreground lg:px-4'
          )}
        >
          <div className="flex w-10 items-center">
            <Checkbox
              aria-label="Select all cases on this page"
              checked={selection.allSelected ? true : selection.someSelected ? 'indeterminate' : false}
              disabled={selection.disabled}
              onCheckedChange={(checked) => selection.onToggleAll(checked === true)}
            />
          </div>
          <span aria-hidden="true" className="hidden lg:block">
            Booking
          </span>
          <span aria-hidden="true" className="hidden lg:block">
            Blocker
          </span>
          <span aria-hidden="true" className="hidden lg:block">
            Next Step
          </span>
        </div>
      ) : (
        <div
          aria-hidden="true"
          className={cn(ROW_GRID, 'hidden border-b border-border px-4 py-2 text-xs text-muted-foreground lg:grid')}
        >
          <span>Booking</span>
          <span>Blocker</span>
          <span>Next Step</span>
        </div>
      )}
      <WorklistSelectionContext.Provider
        value={{ hasSelection: Boolean(selection), disabled: Boolean(selection?.disabled) }}
      >
        <ol aria-label={label} className="divide-y divide-border">
          {children}
        </ol>
      </WorklistSelectionContext.Provider>
      {footer}
    </div>
  )
}

/** One row: optional checkbox, identity, blocker, next step with expand chevron, and Details when open. */
export function WorklistRow({
  testId,
  rowId,
  label,
  tourTarget,
  checkboxTourTarget,
  selected,
  onToggleSelected,
  selectable,
  selectionDisabled,
  expanded,
  onToggleExpanded,
  identity,
  blocker,
  action,
  details
}: {
  testId: string
  /** Selection identifier for post-write focus restoration. */
  rowId?: string
  /** The row's accessible name: unit and buyer. */
  label: string
  tourTarget?: string
  checkboxTourTarget?: string
  selected?: boolean
  onToggleSelected?: () => void
  selectable?: boolean
  selectionDisabled?: boolean
  expanded: boolean
  onToggleExpanded: () => void
  identity: ReactNode
  blocker: ReactNode
  action: ReactNode
  /** The open Details panel, or null. */
  details: ReactNode
}) {
  const selectionCtx = useContext(WorklistSelectionContext)
  const hasSelection =
    selectionCtx.hasSelection || selected !== undefined || onToggleSelected !== undefined || selectable !== undefined
  const isSelectable = selectable ?? Boolean(onToggleSelected)
  const checkboxDisabled = selectionDisabled ?? selectionCtx.disabled
  const detailsId = useId()
  const toggleLabel = `${expanded ? 'Hide Details' : 'Details'} For ${label}`

  const handleRowClick = (event: MouseEvent<HTMLElement>) => {
    const target = event.target as Element | null
    if (target?.closest('button, a, [role="checkbox"], [role="menu"], [role="menuitem"], input, select, textarea')) {
      return
    }
    onToggleExpanded()
  }

  const chevron = (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="-mt-1.5 size-8 shrink-0"
            aria-label={toggleLabel}
            aria-expanded={expanded}
            aria-controls={expanded && details ? detailsId : undefined}
            onClick={(event) => {
              event.stopPropagation()
              onToggleExpanded()
            }}
          >
            <ChevronDown
              aria-hidden="true"
              className={cn('transition-transform duration-[var(--motion-fast)]', expanded && 'rotate-180')}
            />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">{expanded ? 'Hide Details' : 'Details'}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )

  return (
    <li>
      <article
        data-testid={testId}
        data-tour={tourTarget}
        data-state={selected ? 'selected' : undefined}
        aria-label={label}
        onClick={handleRowClick}
        className={cn(
          hasSelection ? SELECT_ROW_GRID : ROW_GRID,
          'min-h-14 cursor-pointer px-3 py-2.5 transition-colors duration-[var(--motion-fast)] hover:bg-accent data-[state=selected]:bg-selected data-[state=selected]:shadow-[inset_2px_0_0_0_var(--primary)] lg:items-start lg:px-4 lg:py-2.5'
        )}
      >
        {hasSelection ? (
          <>
            <div
              className="col-start-1 row-start-1 flex w-10 items-center self-start pt-[3px]"
              onClick={(event) => {
                if (isSelectable) event.stopPropagation()
              }}
            >
              {isSelectable ? (
                <Checkbox
                  data-tour={checkboxTourTarget}
                  data-row-id={rowId}
                  aria-label={`Select ${label}`}
                  checked={Boolean(selected)}
                  disabled={checkboxDisabled}
                  onCheckedChange={() => onToggleSelected?.()}
                />
              ) : null}
            </div>
            <div className="col-start-2 min-w-0">{identity}</div>
            <div className="col-start-2 min-w-0 lg:col-start-3">{blocker}</div>
            <div className="col-start-2 flex min-w-0 items-start justify-between gap-2 md:col-start-3 md:row-span-2 md:row-start-1 lg:col-start-4 lg:row-span-1">
              <div className="min-w-0 flex-1">{action}</div>
              {chevron}
            </div>
          </>
        ) : (
          <>
            <div className="min-w-0">{identity}</div>
            <div className="min-w-0 md:col-start-1 lg:col-start-2">{blocker}</div>
            <div className="flex min-w-0 items-start justify-between gap-2 md:col-start-2 md:row-span-2 md:row-start-1 lg:col-start-3 lg:row-span-1">
              <div className="min-w-0 flex-1">{action}</div>
              {chevron}
            </div>
          </>
        )}
        {details ? (
          <WorklistSelectionContext.Provider value={{ hasSelection, disabled: checkboxDisabled }}>
            <div id={detailsId} className="col-span-full">
              {details}
            </div>
          </WorklistSelectionContext.Provider>
        ) : null}
      </article>
    </li>
  )
}

/** Unit and buyer on one line, booking ID below; the pair opens the case panel. */
export function RowIdentity({
  booking,
  onInspect,
  tourTarget
}: {
  booking: Booking
  onInspect: () => void
  tourTarget?: string
}) {
  return (
    <button
      data-tour={tourTarget}
      type="button"
      onClick={onInspect}
      aria-label={`Quick View ${booking.unit}: ${booking.id} · ${booking.buyer.name}`}
      className="-mx-1 -my-0.5 flex max-w-full flex-col items-start rounded-sm px-1 py-0.5 text-left transition-colors duration-[var(--motion-fast)] hover:bg-accent outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus"
    >
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className="font-mono text-[13px] font-medium leading-[18px] text-foreground underline decoration-border underline-offset-4">
          {booking.unit}
        </span>
        <span className="text-sm leading-5 text-foreground">{booking.buyer.name}</span>
      </span>
      <span className="font-mono text-[13px] leading-[18px] text-muted-foreground">{booking.id}</span>
    </button>
  )
}

/** The headline blocker: one line, quiet when it is the generic no-update reason, pills beneath. */
export function RowBlocker({
  icon: Icon,
  text,
  generic,
  pills
}: {
  icon: LucideIcon
  text: string
  generic: boolean
  pills?: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="flex min-w-0 items-center gap-2" title={text}>
        <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span
          className={cn(
            'truncate text-sm leading-5',
            generic ? 'text-muted-foreground' : 'font-medium text-foreground'
          )}
        >
          {text}
        </span>
      </p>
      {pills ? <div className="flex flex-wrap items-center gap-1.5 pl-6">{pills}</div> : null}
    </div>
  )
}

/** A status pill whose tooltip says which clock it counts. */
export function ClockPill({ tone, label, clock }: { tone: 'danger' | 'warning'; label: string; clock: string }) {
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            onClick={(event) => event.stopPropagation()}
            className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <StatusPill tone={tone}>{label}</StatusPill>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">{clock}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

/** "14 Days", in Title Case for pills and facts. */
export function daysTitle(days: number): string {
  return `${days} ${days === 1 ? 'Day' : 'Days'}`
}

/** The expanded details inside a worklist row: facts under Booking, blockers under Blocker, step under Next Step. */
export function RowDetails({
  facts,
  blockers,
  step
}: {
  facts: { label: string; value: ReactNode; numeric?: boolean }[]
  blockers: readonly string[]
  /** What the third column says about the next step; list-specific. */
  step: ReactNode
}): JSX.Element {
  const { hasSelection } = useContext(WorklistSelectionContext)
  return (
    <div
      className={cn(
        'mt-2 grid gap-x-3 gap-y-4 border-t border-border pt-3 pb-3',
        hasSelection
          ? 'grid-cols-[40px_minmax(0,1fr)] lg:grid-cols-[40px_minmax(0,24fr)_minmax(0,34fr)_minmax(0,42fr)]'
          : 'grid-cols-1 lg:grid-cols-[minmax(0,24fr)_minmax(0,34fr)_minmax(0,42fr)]'
      )}
    >
      <div
        className={cn('flex min-w-0 flex-col gap-1.5', hasSelection ? 'col-start-2 lg:col-start-2' : 'lg:col-start-1')}
      >
        <h3 className={EYEBROW}>Case</h3>
        <dl className="flex min-w-0 flex-col gap-1.5">
          {facts.map((fact) => (
            <div key={fact.label} className="flex min-h-[18px] items-center gap-3">
              <dt className="w-28 shrink-0 text-xs leading-4 text-muted-foreground">{fact.label}</dt>
              <dd className={cn('min-w-0 text-[13px] leading-[18px] text-foreground', fact.numeric && 'tabular-nums')}>
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div
        className={cn('flex min-w-0 flex-col gap-1.5', hasSelection ? 'col-start-2 lg:col-start-3' : 'lg:col-start-2')}
      >
        <h3 className={EYEBROW}>Blockers</h3>
        {blockers.length > 0 ? (
          <ul className="flex flex-col gap-1.5 text-[13px] leading-[18px] text-foreground">
            {blockers.map((reason, index) => (
              <li key={reason} className="flex items-start gap-2">
                <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground" />
                <span className={index === 0 ? 'font-medium' : undefined}>{reason}</span>
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-[13px] leading-[18px] text-muted-foreground">None</span>
        )}
      </div>
      <div
        className={cn('flex min-w-0 flex-col gap-1.5', hasSelection ? 'col-start-2 lg:col-start-4' : 'lg:col-start-3')}
      >
        <h3 className={EYEBROW}>Next Step</h3>
        <div className="text-[13px] leading-[18px] text-foreground">{step}</div>
      </div>
    </div>
  )
}
