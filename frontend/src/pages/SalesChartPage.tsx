import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent
} from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronRight, Info, Search, X } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { DEFAULT_PROJECT_SETTINGS, forecast, type ChartUnit, type UnitState } from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { usePageNumeral, usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { CARD, StatusPill, WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import {
  BUILDING_OVERLAY_GLASS,
  CHART_FOCUS,
  CHART_KEY_HINT,
  ChartActions,
  Segmented
} from '@/components/sales-chart/ViewControls'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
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
  const numeral = usePageNumeral('/sales-chart')
  const { snapshot, loading, error, refresh } = useSnapshot()
  const cases = useCases()
  const [params, setParams] = useSearchParams()
  const filter = CHART_FILTERS.find((f) => f.id === params.get('filter'))?.id ?? null
  const stateParam = UNIT_STATES.find((s) => s === params.get('state')) ?? null
  const { persona, profile } = usePersona()
  const [selected, setSelected] = useState<string | null>(null)
  const [inspecting, setInspecting] = useState<string | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [toolbarPresets, setToolbarPresets] = useState<HTMLDivElement | null>(null)
  const [noUnitMatch, setNoUnitMatch] = useState(false)
  const viewportRef = useRef<HTMLDivElement>(null)
  const findUnitRef = useRef<HTMLInputElement>(null)
  const restoreExpandFocus = useRef(false)
  const reduceMotion = useReducedMotion()
  const overlayDuration = reduceMotion ? 0.12 : 0.25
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
  const toggleExpanded = useCallback(() => {
    setExpanded((current) => !current)
    setNoUnitMatch(false)
  }, [])
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    if (!expanded) {
      if (restoreExpandFocus.current) viewport.querySelector<HTMLElement>('[aria-label="Expand"]')?.focus()
      restoreExpandFocus.current = false
      return
    }

    const shell = viewport.closest('[data-app-shell]')
    const inertSiblings: HTMLElement[] = []
    for (let child: HTMLElement | null = viewport; shell && child && child !== shell; child = child.parentElement) {
      for (const sibling of child.parentElement?.children ?? []) {
        if (
          sibling !== child &&
          sibling instanceof HTMLElement &&
          !sibling.inert &&
          !sibling.hasAttribute('data-sales-scrim')
        ) {
          sibling.inert = true
          inertSiblings.push(sibling)
        }
      }
    }
    restoreExpandFocus.current = true
    viewport.focus()
    return () => {
      for (const sibling of inertSiblings) sibling.inert = false
    }
  }, [expanded])

  const findUnit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const query = findUnitRef.current?.value.trim().toLowerCase()
    if (!query) return
    const match =
      units.find((unit) => unit.code.toLowerCase() === query) ??
      units.find((unit) => unit.code.toLowerCase().startsWith(query))
    setNoUnitMatch(!match)
    if (match) select(match)
  }

  useEffect(() => {
    if (!snapshot || inspecting) return
    const canHandleKey = (event: KeyboardEvent) =>
      !event.defaultPrevented &&
      ![...document.querySelectorAll('[role="dialog"]:not([data-expanded]), [role="listbox"], [role="menu"]')].some(
        (layer) => !layer.closest('[inert], [aria-hidden="true"]')
      )

    const onFindShortcut = (event: KeyboardEvent) => {
      const input = findUnitRef.current
      if (!input || event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey) return
      if (!canHandleKey(event)) return
      // Take the shortcut before it reaches the sidebar's Ask Mortar AI listener.
      event.preventDefault()
      event.stopPropagation()
      input.focus()
    }

    const onKey = (event: KeyboardEvent) => {
      if (!canHandleKey(event)) return
      if (event.key === 'Escape') {
        if (selected) closeCard()
        else if (expanded) toggleExpanded()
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
    window.addEventListener('keydown', onFindShortcut, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onFindShortcut, true)
      window.removeEventListener('keydown', onKey)
    }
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
  const showDrawer = expanded && showCard
  const showToolbar = expanded && (view !== 'building' || !insideUnit)
  const unitCard = showCard ? (
    <UnitCard
      overview={overview}
      row={selectedRow}
      inDrawer={expanded}
      showClose={!expanded && (view === 'grid' || !insideUnit)}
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
      toolbar={expanded}
      options={[
        { id: 'building', label: 'Building', disabled: !webgl },
        { id: 'grid', label: 'Grid' }
      ]}
      value={view}
      onPick={setView}
    />
  )

  const emptyFilterNotice =
    lit && lit.size === 0 ? (
      <p role="status" className={cn('mx-2 text-sm text-v2-text-muted lg:mx-6', expanded && 'sr-only')}>
        {soldBy !== null
          ? persona === 'manager'
            ? `None Of ${soldBy}’s Units Match This Filter.`
            : `None Of ${soldBy}’s Units You Can Open Match This Filter.`
          : persona === 'manager'
            ? 'No Units Match This Filter.'
            : 'None Of Your Bookings Match This Filter. Other Desks’ Units Stay Grey.'}
      </p>
    ) : null

  const chartActions = (
    <ChartActions expanded={expanded} inToolbar={showToolbar} onToggleExpanded={toggleExpanded}>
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
  )

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-4 overflow-hidden p-2 font-v2-sans text-v2-text">
      {!expanded && (
        <div data-tour="sales-chart-header" className="shrink-0">
          <HeroCard
            image="sales-chart"
            numeral={numeral}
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
          <Button type="button" variant="secondary" size="sm" onClick={() => void refresh()}>
            Try Again
          </Button>
        </WidgetCard>
      ) : loading && !snapshot ? (
        <div
          role="status"
          aria-label="Loading Sales Chart"
          className="mx-2 grid min-h-0 flex-1 gap-4 lg:mx-6 lg:grid-cols-[1fr_352px]"
        >
          <Skeleton className="h-full min-h-0 rounded-v2-lg" />
          <Skeleton className="h-full min-h-0 rounded-v2-lg" />
        </div>
      ) : (
        <>
          {error ? <RefreshErrorBanner onRetry={() => void refresh()} /> : null}
          {!expanded && emptyFilterNotice}

          <AnimatePresence>
            {expanded && (
              <motion.div
                aria-hidden="true"
                data-sales-scrim=""
                className="fixed inset-0 z-[69] bg-v2-overlay-modal backdrop-blur-[6px]"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={{ duration: overlayDuration, ease: [0.2, 0.7, 0.3, 1] }}
              />
            )}
          </AnimatePresence>
          <motion.div
            ref={viewportRef}
            data-expanded={expanded}
            role={expanded ? 'dialog' : undefined}
            aria-modal={expanded || undefined}
            aria-label={expanded ? 'Expanded Sales Chart' : undefined}
            tabIndex={expanded ? -1 : undefined}
            initial={false}
            // Two names for one fade: it plays each time the chart changes size, and the canvas inside stays mounted.
            variants={{ expanded: { opacity: [0, 1] }, collapsed: { opacity: [0, 1] } }}
            animate={expanded ? 'expanded' : 'collapsed'}
            transition={{ duration: overlayDuration, ease: [0.2, 0.7, 0.3, 1] }}
            className={cn(
              'min-w-0',
              expanded
                ? 'fixed inset-6 z-[70] overflow-hidden rounded-v2-xl bg-v2-surface shadow-v2-overlay outline-none [--sales-drawer:0px]'
                : '@container relative mx-2 grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,38%)] items-stretch gap-4 lg:mx-6 lg:grid-cols-[minmax(0,1fr)_288px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_352px]',
              showDrawer && '[--sales-drawer:min(360px,45vw)]'
            )}
          >
            <p className="sr-only" aria-live="polite">
              {selectedUnit ? `${selectedUnit.code}, ${STATE_LABELS[selectedUnit.state]}` : ''}
            </p>
            {expanded && emptyFilterNotice}
            <section
              ref={chartRef}
              tabIndex={-1}
              aria-label="Units"
              className={cn(
                !expanded && CARD,
                '@container relative isolate flex min-w-0 flex-col overflow-hidden outline-none',
                expanded ? 'h-full' : 'h-full min-h-0'
              )}
            >
              {showToolbar && (
                <div className="@container absolute top-6 right-[calc(var(--sales-drawer)+1.5rem)] left-6 z-10">
                  <div role="group" aria-label="Sales Chart Toolbar" className="flex h-10 items-center gap-2">
                    <h2
                      className={cn(
                        BUILDING_OVERLAY_GLASS,
                        'min-w-0 truncate px-4 py-2 text-[17px] leading-[22px] font-medium @max-[900px]:px-2 @max-[900px]:text-[14px] @max-[700px]:sr-only'
                      )}
                    >
                      {settings.projectName} · {units.length} Units
                    </h2>
                    {viewPicker}
                    {view === 'building' && (
                      <div
                        ref={setToolbarPresets}
                        className="flex min-w-0 shrink-0 items-center gap-2 empty:hidden @max-[1010px]:[&_button]:min-w-7 @max-[1010px]:[&_button]:px-1.5 @max-[700px]:shrink @max-[700px]:overflow-x-auto"
                      />
                    )}
                    <div className="flex-1 @max-[700px]:hidden" />
                    <form
                      onSubmit={findUnit}
                      className={cn(
                        'relative min-w-0 @min-[700px]:min-w-[128px]',
                        showDrawer ? 'w-[173px]' : 'w-[280px]'
                      )}
                    >
                      <Search
                        aria-hidden="true"
                        className="pointer-events-none absolute top-3 left-3 size-4 text-v2-text-muted"
                      />
                      <Input
                        ref={findUnitRef}
                        aria-label="Find A Unit"
                        aria-keyshortcuts="Meta+K Control+K"
                        placeholder="Find A Unit"
                        autoComplete="off"
                        onChange={() => setNoUnitMatch(false)}
                        className="h-10 rounded-full border-v2-hairline bg-v2-surface pr-12 pl-9 text-[15px] placeholder:text-v2-text-muted focus:border-v2-focus focus:ring-v2-focus @max-[900px]:pr-2"
                      />
                      <kbd
                        aria-hidden="true"
                        className={cn(
                          CHART_KEY_HINT,
                          'pointer-events-none absolute top-2.5 right-3 @max-[900px]:hidden'
                        )}
                      >
                        ⌘K
                      </kbd>
                      {noUnitMatch && (
                        <p
                          role="status"
                          className="absolute top-full mt-1 whitespace-nowrap px-3 text-[12px] text-v2-text-secondary"
                        >
                          No Unit Matches
                        </p>
                      )}
                    </form>
                    {chartActions}
                  </div>
                  <section aria-label="Sales figures" className={cn('flex justify-end', noUnitMatch ? 'mt-7' : 'mt-3')}>
                    <dl className={cn(BUILDING_OVERLAY_GLASS, 'flex gap-5 px-5 py-2')}>
                      {[
                        ['Booked', totals.booked],
                        ['Signed', totals.signed],
                        ['Needs Action', counts.needs_action]
                      ].map(([label, value]) => (
                        <div key={label} className="flex items-baseline gap-1.5 whitespace-nowrap">
                          <dt className="text-[12px] text-v2-text-secondary">{label}</dt>
                          <dd className="text-[14px] leading-5 font-medium tabular-nums">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                </div>
              )}
              {!expanded && (
                <div className={cn('absolute left-4 top-4 z-[6]', view === 'building' && insideUnit && 'hidden')}>
                  {viewPicker}
                </div>
              )}
              <ChartEvidenceAge.Provider value={evidenceAge}>
                {view === 'building' ? (
                  <BuildingBoundary
                    onFail={() => {
                      setSceneFailed(true)
                      setWebgl(false)
                      setView('grid')
                    }}
                  >
                    <Suspense fallback={<Skeleton aria-label="Loading Building" className="h-full rounded-none" />}>
                      <SalesChartBuilding
                        units={units}
                        lit={lit}
                        selected={selected}
                        onSelect={select}
                        projectName={settings.projectName}
                        expanded={expanded}
                        toolbarPresets={toolbarPresets}
                        drawerOpen={showDrawer}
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
                    <div
                      className={cn('shrink-0', expanded ? (noUnitMatch ? 'h-[140px]' : 'h-[124px]') : 'h-[60px]')}
                      aria-hidden="true"
                    />
                    {!webgl && (
                      <p role={sceneFailed ? 'status' : undefined} className="px-4 pb-2 text-[12px] text-v2-text-muted">
                        {sceneFailed
                          ? 'This Browser Could Not Draw The Building View. The Grid Shows The Same Units.'
                          : 'This Browser Cannot Draw 3D. The Grid Shows The Same Units.'}
                      </p>
                    )}
                    <div className={cn('min-h-0 flex-1', expanded && 'mr-(--sales-drawer) mb-28')}>
                      <SalesChartGrid units={units} lit={lit} selected={selected} onSelect={select} />
                    </div>
                  </>
                )}
              </ChartEvidenceAge.Provider>
              {!showToolbar && chartActions}

              {!(view === 'building' && insideUnit) && (
                <div
                  className={cn(
                    'pointer-events-none z-[4]',
                    expanded
                      ? cn('@container absolute bottom-6 left-6 right-[calc(var(--sales-drawer)+5rem)]')
                      : cn('px-4 pb-4', view === 'building' && '@container absolute bottom-0 left-0 right-14')
                  )}
                >
                  <ul
                    aria-label="Unit states"
                    className={cn(
                      BUILDING_OVERLAY_GLASS,
                      'pointer-events-auto inline-grid max-w-full',
                      expanded
                        ? 'grid-cols-3 gap-x-4 rounded-v2-lg px-4 py-2 @[1000px]:inline-flex @[1000px]:rounded-full'
                        : view === 'building'
                          ? 'grid-cols-2 gap-0.5 rounded-v2-lg p-1 @[440px]:flex @[440px]:flex-wrap'
                          : 'grid-cols-2 gap-x-1 rounded-v2-lg p-1 @[620px]:grid-cols-3'
                    )}
                  >
                    {UNIT_STATES.map((state) => {
                      const active = stateParam === state
                      return (
                        <li key={state}>
                          <Button
                            type="button"
                            variant="segment"
                            aria-pressed={active}
                            onClick={() => setState(active ? null : state)}
                            className={cn(
                              'flex w-full items-center justify-start gap-1.5 text-left',
                              expanded && '@[1000px]:whitespace-nowrap',
                              !expanded && view === 'building' && 'h-7 whitespace-nowrap px-2 text-[12px]',
                              expanded && state === 'available' && !active && 'opacity-40'
                            )}
                          >
                            <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', UNIT_FILL[state])} />
                            {STATE_LABELS[state]}
                            <span className="tabular-nums text-v2-text-muted">{legend[state]}</span>
                          </Button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </section>

            {/* Inside `expanded`, so Collapse takes an open drawer with it. */}
            {expanded && (
              <AnimatePresence>
                {showDrawer && (
                  <motion.aside
                    aria-label="Selected Unit"
                    initial={{ opacity: 0, x: reduceMotion ? 0 : 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{
                      opacity: 0,
                      x: reduceMotion ? 0 : 24,
                      transition: { duration: reduceMotion ? 0 : 0.12, ease: [0.4, 0, 1, 1] }
                    }}
                    transition={{ duration: overlayDuration, ease: [0.2, 0.7, 0.3, 1] }}
                    className="absolute inset-y-0 right-0 z-20 flex w-[min(360px,45vw)] flex-col gap-4 overflow-y-auto overscroll-contain bg-v2-surface p-6 pb-20 shadow-v2-overlay"
                  >
                    <header className="flex items-center justify-between gap-2">
                      <h2 className="text-[17px] leading-6 font-medium">Selected Unit</h2>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label="Close"
                        className="shrink-0"
                        onClick={closeCard}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    </header>
                    {unitCard}
                    {lit !== null && (
                      <MatchedStrip matched={matched} showEmpty onSelect={select} inDrawer selected={selected} />
                    )}
                  </motion.aside>
                )}
              </AnimatePresence>
            )}
            <aside
              aria-label="Sales Chart Details"
              hidden={expanded}
              className={cn('min-h-0 min-w-0 flex-col gap-4 overflow-y-auto overscroll-contain', !expanded && 'flex')}
            >
              {!expanded && unitCard}
              {!expanded && !unitCard && (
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
                      <p className="v2-body">Booked is not sold.</p>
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
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label="About Booking Owner"
                                className="size-6"
                              >
                                <Info aria-hidden="true" />
                              </Button>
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
              {!expanded && lit !== null && <MatchedStrip matched={matched} showEmpty={showCard} onSelect={select} />}
            </aside>
          </motion.div>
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
  onSelect,
  inDrawer = false,
  selected
}: {
  matched: { unit: ChartUnit; buyer: string; price: number; age: number }[]
  showEmpty: boolean
  onSelect: (unit: ChartUnit) => void
  inDrawer?: boolean
  selected?: string | null
}) {
  const count = matched.length
  if (!count && !showEmpty) return null
  const shownRows = matched.slice(0, 6)
  return (
    <WidgetCard
      title="Matched Units"
      meta={count}
      aria-label="Matched Units"
      className={cn(
        'shrink-0 gap-2',
        inDrawer ? 'rounded-none p-0 shadow-none [&>header]:justify-between [&>header>span:last-child]:hidden' : 'p-5'
      )}
    >
      {count ? (
        <>
          {!inDrawer && (
            <p className="mb-1 text-[12px] text-v2-text-muted">
              Full Booking Price{' '}
              <span className="tabular-nums">{formatRmCompact(matched.reduce((sum, m) => sum + m.price, 0))}</span>
            </p>
          )}
          <ul>
            {shownRows.map(({ unit, buyer, price, age }) => (
              <li key={unit.code}>
                <button
                  type="button"
                  className={cn(
                    CHART_FOCUS,
                    'grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-2 rounded-v2-xs px-1 py-1.5 text-left text-[13px] hover:bg-v2-hover',
                    inDrawer && 'px-2',
                    selected === unit.code && 'bg-v2-surface-muted'
                  )}
                  aria-current={selected === unit.code || undefined}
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
