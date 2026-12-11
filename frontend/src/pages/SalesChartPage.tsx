import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties
} from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronRight, Info } from 'lucide-react'
import { DEFAULT_PROJECT_SETTINGS, forecast, type ChartUnit, type UnitState } from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { CARD, SMALL_SECONDARY, StatusPill, WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { BUILDING_OVERLAY_GLASS, CHART_FOCUS, ChartActions, Segmented } from '@/components/sales-chart/ViewControls'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { CaseQuickView } from '@/components/bookings/CaseQuickView'
import { quickViewRow } from '@/components/bookings/quickViewRow'
import { formatDate, formatDays, formatRmCompact } from '@/components/case/format'
import { datasetFor } from '@/components/forecast/forecast'
import { SalesChartGrid } from '@/components/sales-chart/SalesChartGrid'
import {
  bookedAndSigned,
  CHART_FILTERS,
  highlightedUnits,
  legendCounts,
  litUnits,
  salesOwners,
  STATE_LABELS,
  UNIT_STATES,
  unitsForSnapshot,
  type ChartFilter
} from '@/components/sales-chart/salesChart'
import { UNIT_FILL } from '@/components/sales-chart/unitTone'
import { canUseWebGL } from '@/components/sales-chart/webgl'
import { BuildingBoundary } from '@/components/sales-chart/BuildingBoundary'
import { ChartEvidenceAge } from '@/components/sales-chart/UnitTooltip'
import { UnitCard } from '@/components/sales-chart/UnitCard'
import { unitOverview } from '@/components/sales-chart/unitOverview'

// three.js loads only when the Building view first draws.
const SalesChartBuilding = lazy(() => import('@/components/sales-chart/SalesChartBuilding'))

type ChartView = 'building' | 'grid'
const VIEW_KEY = 'mortar.salesChart.view'

const OWNER_HINT = 'Highlights units. The figures keep their current scope.'
const FILTER_DOT: Record<ChartFilter, string> = {
  needs_action: UNIT_FILL.needs_action,
  awaiting_appointment: UNIT_FILL.loan_approved,
  release_review: UNIT_FILL.release_review
}

/** The view to open on: the viewer's last choice, else Building where it can draw and fits. */
function initialView(webgl: boolean): ChartView {
  if (!webgl) return 'grid'
  try {
    const stored = window.localStorage.getItem(VIEW_KEY)
    if (stored === 'building' || stored === 'grid') return stored
  } catch {
    // Storage blocked: fall through to the default.
  }
  return window.innerWidth >= 720 ? 'building' : 'grid'
}

export function SalesChartPage() {
  const { snapshot, loading, error, refresh } = useSnapshot()
  const cases = useCases()
  const [params, setParams] = useSearchParams()
  const filter = CHART_FILTERS.find((f) => f.id === params.get('filter'))?.id ?? null
  const stateParam = UNIT_STATES.find((s) => s === params.get('state')) ?? null
  const { persona, profile } = usePersona()
  const [selected, setSelected] = useState<string | null>(null)
  const [inspecting, setInspecting] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [expandedStyle, setExpandedStyle] = useState<CSSProperties>()
  /** The camera is inside a unit: Back To Building is the way out, so the card hides its close button. */
  const [insideUnit, setInsideUnit] = useState(false)
  const [cardReady, setCardReady] = useState(false)
  const [webgl, setWebgl] = useState(canUseWebGL)
  const [sceneFailed, setSceneFailed] = useState(false)
  const [view, setViewState] = useState<ChartView>(() => initialView(webgl))
  const setView = (next: ChartView) => {
    if (next === view) return
    setCardReady(false)
    setViewState(next)
    try {
      window.localStorage.setItem(VIEW_KEY, next)
    } catch {
      // Storage blocked: the choice lasts for this visit only.
    }
  }

  const setFilter = (next: ChartFilter | null) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        if (next) copy.set('filter', next)
        else copy.delete('filter')
        return copy
      },
      { replace: true }
    )
  const toggle = (id: ChartFilter) => setFilter(filter === id ? null : id)

  const setSoldBy = (name: string | null) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        if (name !== null) copy.set('soldBy', name)
        else copy.delete('soldBy')
        return copy
      },
      { replace: true }
    )

  const setState = (next: UnitState | null) =>
    setParams(
      (current) => {
        const copy = new URLSearchParams(current)
        if (next) copy.set('state', next)
        else copy.delete('state')
        return copy
      },
      { replace: true }
    )

  const units = useMemo(() => (snapshot ? unitsForSnapshot(snapshot, cases) : []), [snapshot, cases])
  const owners = useMemo(() => salesOwners(units), [units])
  // Keep unknown owners in the URL: loading, refresh or a desk switch can make them available again.
  const ownerKey = params.get('soldBy')?.trim().toLowerCase()
  const ownName = profile.name
  const mine = ownerKey === ownName.toLowerCase()
  const soldBy = owners.find((owner) => owner.name.toLowerCase() === ownerKey)?.name ?? (mine ? ownName : null)
  const evidenceAge = useMemo(() => new Map(cases.map((c) => [c.bookingId, c.daysSinceEvidence])), [cases])
  const counts = useMemo(
    () =>
      Object.fromEntries(CHART_FILTERS.map((f) => [f.id, litUnits(units, cases, f.id).size])) as Record<
        ChartFilter,
        number
      >,
    [units, cases]
  )
  const lit = useMemo(
    () => highlightedUnits(units, cases, filter, soldBy, stateParam),
    [units, cases, filter, soldBy, stateParam]
  )
  const legend = useMemo(() => legendCounts(units), [units])
  const outlook = useMemo(
    () =>
      snapshot
        ? forecast(datasetFor(snapshot), snapshot.meta.referenceDate, {
            seed: snapshot.meta.seed,
            model: snapshot.forecastModel
          })
        : null,
    [snapshot]
  )
  const settings = snapshot?.projectSettings ?? DEFAULT_PROJECT_SETTINGS
  const row = snapshot && inspecting ? quickViewRow(snapshot, cases, inspecting) : null
  const selectedUnit = units.find((u) => u.code === selected) ?? null
  const selectedRow = snapshot && selectedUnit?.bookingId ? quickViewRow(snapshot, cases, selectedUnit.bookingId) : null
  const overview = selectedUnit ? unitOverview(selectedUnit, selectedRow) : null
  // Only units the viewer may open carry a booking row, so other desks' buyers and prices never reach the strip.
  const matched = useMemo(() => {
    if (!snapshot || !lit) return []
    return units.flatMap((unit) => {
      const r = lit.has(unit.code) && unit.bookingId ? quickViewRow(snapshot, cases, unit.bookingId) : null
      return r ? [{ unit, buyer: r.booking.buyer.name, price: r.booking.priceRm, age: r.summary.bookingAgeDays }] : []
    })
  }, [snapshot, cases, units, lit])
  const totals = useMemo(() => bookedAndSigned(cases), [cases])

  const select = useCallback(
    (unit: ChartUnit) => {
      if (unit.code !== selected) setCardReady(false)
      setSelected(unit.code)
    },
    [selected]
  )
  // Esc clears the selection, but only while the case panel is shut: Esc on the
  // panel closes the panel alone.
  const chartRef = useRef<HTMLElement | null>(null)
  /** Clears the selection; when focus was on the card in the Grid, hands it back to the unit's cell. */
  const closeCard = useCallback(() => {
    const active = document.activeElement
    const inCard = active instanceof Element && active.closest('[aria-label="Selected Unit"]') !== null
    if (selected && inCard) {
      const chart = chartRef.current
      const cell =
        view === 'grid'
          ? (chart?.querySelector<HTMLElement>(`[aria-label^="${selected},"]`) ??
            chart?.querySelector<HTMLElement>('[tabindex="0"]'))
          : null
      const target = cell ?? chart
      if (target && !target.closest('[inert]')) target.focus()
    }
    setCardReady(false)
    setSelected(null)
  }, [selected, view])
  const toggleExpanded = useCallback(() => setExpanded((current) => !current), [])
  useLayoutEffect(() => {
    if (!expanded) return
    const shell = chartRef.current?.closest('[data-content-shell]')
    if (!shell) return
    const place = () => {
      const { top, left, width, height } = shell.getBoundingClientRect()
      setExpandedStyle({ top: top + 8, left: left + 8, width: width - 16, height: height - 16 })
    }
    place()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    observer?.observe(shell)
    window.addEventListener('resize', place)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', place)
    }
  }, [expanded])

  useEffect(() => {
    if (!snapshot || inspecting) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('[role="dialog"], [role="listbox"]')) return
      if (event.key === 'Escape') {
        if (expanded) setExpanded(false)
        else if (selected) closeCard()
        return
      }
      const target = event.target instanceof Element ? event.target : document.activeElement
      if (
        event.key.toLowerCase() === 'f' &&
        !event.repeat &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !target?.closest('input, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')
      ) {
        event.preventDefault()
        toggleExpanded()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [snapshot, selected, inspecting, closeCard, expanded, toggleExpanded])

  // A desk's figures count its own bookings, while the units line and the legend count the whole project.
  const yours = persona !== 'manager'
  const figureRows = [
    {
      label: yours ? 'Your Units Booked' : 'Units Booked',
      value: String(totals.booked),
      info: 'Your Bookings Still Standing, Signed Or Not. Cancelled And Lapsed Ones Are Back On Sale.'
    },
    {
      label: yours ? 'Your SPA Signed' : 'SPA Signed',
      value: String(totals.signed),
      info: 'Your Bookings With A Confirmed SPA Signing On The Evidence Log.'
    },
    outlook && outlook.support !== 'insufficient-history'
      ? {
          label: yours ? 'Your Expected By Day 30' : 'Expected By Day 30',
          value: String(Math.round(outlook.expectedSignings)),
          info: `How Many Of Your Unsigned Bookings Under 30 Days Old Are Expected To Sign Within 30 Days Of Booking, Not Within The Next 30 Calendar Days. Range ${outlook.rangeLow}–${outlook.rangeHigh} · Of ${outlook.liveBookings} Bookings Under 30 Days Old.`
        }
      : {
          label: yours ? 'Your Expected By Day 30' : 'Expected By Day 30',
          value: 'Not Enough History',
          info: 'Not Enough History Yet'
        },
    {
      label: yours ? 'Your Needs Action' : 'Needs Action',
      value: String(counts.needs_action),
      info: 'Your Units Whose Booking The Stall Rule Flagged, Release Reviews Aside.'
    }
  ]

  const showCard = overview !== null && (view === 'grid' || cardReady)
  const unitCard = showCard ? (
    <UnitCard
      overview={overview}
      row={selectedRow}
      showClose={view === 'grid' || !insideUnit}
      onOpenCase={() => {
        if (selectedUnit?.bookingId) setInspecting(selectedUnit.bookingId)
      }}
      onClose={closeCard}
    />
  ) : null

  const meta = snapshot ? (
    <span className="inline-flex gap-2">
      <span>{settings.projectName}</span>
      <span>{formatDate(snapshot.meta.referenceDate)}</span>
    </span>
  ) : null
  const viewPicker = (
    <Segmented
      label="Chart view"
      options={[
        { id: 'building', label: 'Building', disabled: !webgl },
        { id: 'grid', label: 'Grid' }
      ]}
      value={view}
      onPick={setView}
    />
  )

  return (
    <div className="flex min-w-0 flex-col gap-8 p-2 font-v2-sans text-v2-text">
      {!expanded && (
        <div data-tour="sales-chart-header">
          <HeroCard
            image="sales-chart"
            numeral="03"
            title="Sales Chart"
            meta={meta}
            stickyMeta={meta}
            stats={
              snapshot
                ? [
                    { value: totals.booked, label: yours ? 'your units booked' : 'units booked' },
                    { value: totals.signed, label: yours ? 'your SPA signed' : 'SPA signed' }
                  ]
                : []
            }
            className="max-sm:[&_dl]:hidden"
          />
        </div>
      )}
      {error && !snapshot ? (
        <WidgetCard title="Could Not Load Your Bookings" className="mx-2 lg:mx-6">
          <StatusPill tone="danger">Could Not Load</StatusPill>
          <p className="my-3 text-sm text-v2-text-secondary">{error}</p>
          <button type="button" className={SMALL_SECONDARY} onClick={() => void refresh()}>
            Try Again
          </button>
        </WidgetCard>
      ) : loading && !snapshot ? (
        <div
          role="status"
          aria-label="Loading Sales Chart"
          className="mx-2 grid gap-4 lg:mx-6 lg:grid-cols-[1fr_352px]"
        >
          <div className="h-[min(580px,70dvh)] rounded-v2-lg bg-v2-hover" />
          <div className="h-64 rounded-v2-lg bg-v2-hover" />
        </div>
      ) : (
        <>
          {error ? <RefreshErrorBanner onRetry={() => void refresh()} /> : null}
          {lit && lit.size === 0 ? (
            <p role="status" className={cn('mx-2 text-sm text-v2-text-muted lg:mx-6', expanded && 'sr-only')}>
              {soldBy !== null
                ? persona === 'manager'
                  ? `None Of ${soldBy}’s Units Match This Filter.`
                  : `None Of ${soldBy}’s Units You Can Open Match This Filter.`
                : persona === 'manager'
                  ? 'No Units Match This Filter.'
                  : 'None Of Your Bookings Match This Filter. Other Desks’ Units Stay Grey.'}
            </p>
          ) : null}
          <p className="sr-only" aria-live="polite">
            {selectedUnit ? `${selectedUnit.code}, ${STATE_LABELS[selectedUnit.state]}` : ''}
          </p>

          <div
            data-expanded={expanded}
            style={expanded ? expandedStyle : undefined}
            className={cn(
              '@container relative grid min-w-0 items-start gap-4 [--sales-rail:320px]',
              expanded
                ? 'fixed inset-2 z-[35] block overflow-y-auto rounded-v2-lg bg-v2-surface'
                : 'mx-2 pb-10 lg:mx-6 xl:grid-cols-[minmax(0,1fr)_352px]'
            )}
          >
            <section
              ref={chartRef}
              tabIndex={-1}
              aria-label="Units"
              className={cn(
                CARD,
                '@container relative isolate flex min-w-0 flex-col overflow-hidden outline-none',
                expanded ? 'h-full min-h-[420px]' : 'h-[clamp(440px,calc(100dvh-320px),780px)]'
              )}
            >
              <div className={cn('absolute left-4 top-4 z-[6]', view === 'building' && insideUnit && 'hidden')}>
                {viewPicker}
              </div>
              <ChartEvidenceAge.Provider value={evidenceAge}>
                {view === 'building' ? (
                  <BuildingBoundary
                    onFail={() => {
                      setSceneFailed(true)
                      setWebgl(false)
                      setView('grid')
                    }}
                  >
                    <Suspense fallback={<div aria-label="Loading Building" className="h-full bg-v2-hover" />}>
                      <SalesChartBuilding
                        units={units}
                        lit={lit}
                        selected={selected}
                        onSelect={select}
                        projectName={settings.projectName}
                        expanded={expanded}
                        onInteriorChange={setInsideUnit}
                        onCardReady={setCardReady}
                        onClearSelection={closeCard}
                        renovationPackageId={
                          snapshot?.bookings.find((b) => b.id === selectedUnit?.bookingId)?.renovationPackageId ?? null
                        }
                      />
                    </Suspense>
                  </BuildingBoundary>
                ) : (
                  <>
                    <div className="h-[60px] shrink-0" aria-hidden="true" />
                    {!webgl && (
                      <p role={sceneFailed ? 'status' : undefined} className="px-4 pb-2 text-[12px] text-v2-text-muted">
                        {sceneFailed
                          ? 'This Browser Could Not Draw The Building View. The Grid Shows The Same Units.'
                          : 'This Browser Cannot Draw 3D. The Grid Shows The Same Units.'}
                      </p>
                    )}
                    <div className={cn('min-h-0 flex-1', expanded && '@[760px]:pr-[calc(var(--sales-rail)+2rem)]')}>
                      <SalesChartGrid units={units} lit={lit} selected={selected} onSelect={select} />
                    </div>
                  </>
                )}
              </ChartEvidenceAge.Provider>
              <ChartActions expanded={expanded} onToggleExpanded={toggleExpanded}>
                <h2 className="mb-2 text-[17px] font-medium">Sales Chart Help</h2>
                <p className="mb-3 text-sm">
                  Select a unit to see its details. Use the Grid to move between units with the arrow keys.
                </p>
                <dl className="space-y-2 text-[13px]">
                  {[...figureRows, ...CHART_FILTERS.filter((f) => f.id !== 'needs_action')].map(({ label, info }) => (
                    <div key={label}>
                      <dt className="font-medium">{label}</dt>
                      <dd className="text-v2-text-secondary">{info}</dd>
                    </div>
                  ))}
                  <div>
                    <dt className="font-medium">Booking Owner</dt>
                    <dd className="text-v2-text-secondary">{OWNER_HINT}</dd>
                  </div>
                </dl>
              </ChartActions>

              <div
                className={cn(
                  'pointer-events-none z-[4] px-4 pb-4',
                  view === 'building' && 'absolute bottom-0 left-0 right-14',
                  insideUnit && view === 'building' && 'bottom-14',
                  expanded && '@[760px]:max-w-[calc(100%_-_var(--sales-rail)_-_3.5rem)]'
                )}
              >
                <ul
                  aria-label="Unit states"
                  className={cn(
                    BUILDING_OVERLAY_GLASS,
                    'pointer-events-auto inline-grid max-w-full grid-cols-2 gap-x-1 rounded-v2-lg p-1 sm:grid-cols-3',
                    expanded && '@[1000px]:grid-cols-6'
                  )}
                >
                  {UNIT_STATES.map((state) => {
                    const active = stateParam === state
                    return (
                      <li key={state}>
                        <button
                          type="button"
                          aria-pressed={active}
                          onClick={() => setState(active ? null : state)}
                          className={cn(
                            CHART_FOCUS,
                            'flex min-h-6 w-full items-center gap-1.5 rounded-full px-1.5 text-left text-[11px] font-medium hover:bg-v2-hover',
                            active && 'bg-v2-surface shadow-v2-card'
                          )}
                        >
                          <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', UNIT_FILL[state])} />
                          {STATE_LABELS[state]}
                          <span className="tabular-nums text-v2-text-muted">{legend[state]}</span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </section>

            <aside
              aria-label="Sales Chart Details"
              className={cn(
                'flex min-w-0 flex-col gap-4',
                expanded &&
                  'p-4 @[760px]:absolute @[760px]:bottom-4 @[760px]:right-4 @[760px]:top-16 @[760px]:z-10 @[760px]:w-(--sales-rail) @[760px]:overflow-y-auto @[760px]:p-0'
              )}
            >
              {unitCard ?? (
                <>
                  <WidgetCard
                    title={settings.projectName}
                    meta={`${units.length} Units`}
                    aria-label="Sales figures"
                    className="shrink-0 gap-2 p-5"
                  >
                    <div aria-hidden="true" className="flex h-2 overflow-hidden rounded-full">
                      {UNIT_STATES.filter((state) => legend[state] > 0).map((state) => (
                        <span
                          key={state}
                          className={UNIT_FILL[state]}
                          style={{ flexGrow: legend[state], flexBasis: 0 }}
                        />
                      ))}
                    </div>
                    <div className="my-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                      <p className="font-v2-serif text-[15px]">Booked is not sold.</p>
                      <p className="text-[12px] text-v2-text-muted tabular-nums">
                        {legend.signed} of {units.length - legend.available} held units signed
                        {yours ? ' in the project' : ''}
                      </p>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                      {figureRows.map(({ label, value }) => (
                        <div key={label} className="flex flex-col-reverse justify-end">
                          <dt className="text-[13px] text-v2-text-muted">{label}</dt>
                          <dd
                            className={cn(
                              'tabular-nums',
                              /^\d+$/.test(value) ? 'text-[28px] leading-8 tracking-[-0.04em]' : 'text-[13px] leading-8'
                            )}
                          >
                            {value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </WidgetCard>

                  <WidgetCard title={yours ? 'Needs Your Attention' : 'Needs Attention'} className="shrink-0 gap-2 p-5">
                    <div role="group" aria-label="Filter units" className="divide-y divide-v2-hairline">
                      {CHART_FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          aria-pressed={filter === f.id}
                          onClick={() => toggle(f.id)}
                          className={cn(
                            CHART_FOCUS,
                            'flex min-h-10 w-full items-center gap-2 rounded-v2-xs text-left text-[13px] hover:bg-v2-hover',
                            filter === f.id && 'bg-v2-surface-muted font-medium'
                          )}
                        >
                          <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', FILTER_DOT[f.id])} />
                          <span className="flex-1">{f.label}</span>
                          <span className="tabular-nums">{counts[f.id]}</span>
                          <ChevronRight aria-hidden="true" className="size-3.5 text-v2-text-muted" />
                        </button>
                      ))}
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[12px] text-v2-text-secondary">
                        Booking Owner
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                aria-label="About Booking Owner"
                                className={cn(CHART_FOCUS, 'grid size-6 place-items-center rounded-full')}
                              >
                                <Info aria-hidden="true" className="size-3.5" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent>{OWNER_HINT}</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </span>
                      <div className="flex items-center gap-1">
                        <Segmented
                          label="Booking Owner Scope"
                          options={[
                            { id: 'everyone', label: 'Everyone' },
                            { id: 'mine', label: 'Mine' }
                          ]}
                          value={mine ? 'mine' : soldBy === null ? 'everyone' : null}
                          onPick={(scope) => setSoldBy(scope === 'mine' ? ownName : null)}
                          glass={false}
                        />
                        <Select
                          value={soldBy === null ? 'everyone' : `owner:${soldBy.toLowerCase()}`}
                          onValueChange={(value) =>
                            setSoldBy(
                              owners.find((owner) => `owner:${owner.name.toLowerCase()}` === value)?.name ?? null
                            )
                          }
                        >
                          <SelectTrigger
                            aria-label="Booking Owner"
                            size="sm"
                            className="size-8 justify-center rounded-full border-v2-hairline bg-v2-surface p-0 focus-visible:ring-v2-focus [&_[data-slot=select-value]]:sr-only"
                          >
                            <SelectValue placeholder={ownName} />
                          </SelectTrigger>
                          <SelectContent
                            position="popper"
                            align="end"
                            className="rounded-v2-md border-v2-hairline bg-v2-surface text-v2-text motion-reduce:animate-none"
                          >
                            <SelectItem value="everyone">Everyone</SelectItem>
                            {owners.map((owner) => (
                              <SelectItem key={owner.name.toLowerCase()} value={`owner:${owner.name.toLowerCase()}`}>
                                {owner.name} · {owner.count}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {!mine && soldBy !== null && (
                        <p className="w-full text-right text-[12px] text-v2-text-secondary">{soldBy}</p>
                      )}
                    </div>
                  </WidgetCard>
                </>
              )}
              {lit !== null && <MatchedStrip matched={matched} showEmpty={showCard} onSelect={select} />}
            </aside>
          </div>
        </>
      )}

      <CaseQuickView
        row={row}
        referenceDate={snapshot?.meta.referenceDate ?? ''}
        onClose={() => setInspecting(null)}
        onChanged={refresh}
      />
    </div>
  )
}

function MatchedStrip({
  matched,
  showEmpty,
  onSelect
}: {
  matched: { unit: ChartUnit; buyer: string; price: number; age: number }[]
  showEmpty: boolean
  onSelect: (unit: ChartUnit) => void
}) {
  const count = matched.length
  if (!count && !showEmpty) return null
  const shownRows = matched.slice(0, 6)
  return (
    <WidgetCard title="Matched Units" meta={count} aria-label="Matched Units" className="shrink-0 gap-2 p-5">
      {count ? (
        <>
          <p className="mb-1 text-[12px] text-v2-text-muted">
            Full Booking Price{' '}
            <span className="tabular-nums">{formatRmCompact(matched.reduce((sum, m) => sum + m.price, 0))}</span>
          </p>
          <ul>
            {shownRows.map(({ unit, buyer, price, age }) => (
              <li key={unit.code}>
                <button
                  type="button"
                  className={cn(
                    CHART_FOCUS,
                    'grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-2 rounded-v2-xs px-1 py-1.5 text-left text-[13px] hover:bg-v2-hover'
                  )}
                  onClick={() => onSelect(unit)}
                >
                  <span className="font-v2-mono">{unit.code}</span>
                  <span className="text-right tabular-nums">{formatRmCompact(price)}</span>
                  <span className="text-[12px] text-v2-text-muted">{buyer}</span>
                  <span className="text-right text-[12px] text-v2-text-muted tabular-nums">{formatDays(age)}</span>
                </button>
              </li>
            ))}
          </ul>
          {count > shownRows.length && (
            <p className="text-[12px] text-v2-text-muted">+{count - shownRows.length} More</p>
          )}
        </>
      ) : (
        <p className="text-[13px] text-v2-text-muted">No Matched Units</p>
      )}
    </WidgetCard>
  )
}
