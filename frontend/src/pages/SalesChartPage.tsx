/**
 * Sales Chart: every unit of the project by how far its booking has got
 * towards a signed SPA. A fit-to-window chart viewport paired with a summary
 * rail of four figures, the unit-state legend, and matched bookings. Clicking
 * a unit opens the unit card inside the viewport with its overview; Open Case
 * brings up the same case panel Today and Bookings use.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SearchX } from 'lucide-react'
import { DEFAULT_PROJECT_SETTINGS, forecast, type ChartUnit, type UnitState } from '@mortar/core'
import { useCases, useSnapshot } from '@/lib/data'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeaderCard } from '@/components/layout/PageHeaderCard'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { EmptyState } from '@/components/ui/EmptyState'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { CaseQuickView } from '@/components/bookings/CaseQuickView'
import { quickViewRow } from '@/components/bookings/quickViewRow'
import { formatDays, formatRmCompact } from '@/components/case/format'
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
import { UnitCard } from '@/components/sales-chart/UnitCard'
import { unitOverview } from '@/components/sales-chart/unitOverview'

// three.js loads only when the Building view first draws.
const SalesChartBuilding = lazy(() => import('@/components/sales-chart/SalesChartBuilding'))

type ChartView = 'building' | 'grid'
const VIEW_KEY = 'mortar.salesChart.view'

const EYEBROW = 'text-[11px] font-semibold uppercase leading-[14px] tracking-[0.08em] text-muted-foreground'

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
  const { persona } = usePersona()
  const [selected, setSelected] = useState<string | null>(null)
  const [inspecting, setInspecting] = useState<string | null>(null)
  const [railHidden, setRailHidden] = useState(false)
  /** The camera is inside a unit: Back To Building is the way out, so the card hides its close button. */
  const [insideUnit, setInsideUnit] = useState(false)
  const [cardReady, setCardReady] = useState(false)
  const [webgl, setWebgl] = useState(canUseWebGL)
  const [sceneFailed, setSceneFailed] = useState(false)
  const isLg = useMediaQuery('(min-width: 1024px)')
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
  const soldBy = owners.find((owner) => owner.name.toLowerCase() === ownerKey)?.name ?? null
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
  const overview = useMemo(
    () =>
      selectedUnit
        ? unitOverview(
            selectedUnit,
            snapshot && selectedUnit.bookingId ? quickViewRow(snapshot, cases, selectedUnit.bookingId) : null
          )
        : null,
    [selectedUnit, snapshot, cases]
  )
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
  useEffect(() => {
    if (!selected || inspecting) return
    const onKey = (event: KeyboardEvent) => {
      // A dialog, tooltip, menu or interior fly-out that handled this Esc has called preventDefault.
      if (event.key === 'Escape' && !event.defaultPrevented) closeCard()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected, inspecting, closeCard])

  const figureRows = [
    {
      label: 'Units Booked',
      value: String(totals.booked),
      info: 'Your Bookings Still Standing, Signed Or Not. Cancelled And Lapsed Ones Are Back On Sale.'
    },
    {
      label: 'SPA Signed',
      value: String(totals.signed),
      info: 'Your Bookings With A Confirmed SPA Signing On The Evidence Log.'
    },
    outlook && outlook.support !== 'insufficient-history'
      ? {
          label: 'Expected To Sign By Day 30',
          value: String(Math.round(outlook.expectedSignings)),
          info: `How Many Of Your Unsigned Bookings Under 30 Days Old Are Expected To Sign Within 30 Days Of Booking, Not Within The Next 30 Calendar Days. Range ${outlook.rangeLow}–${outlook.rangeHigh} · Of ${outlook.liveBookings} Bookings Under 30 Days Old.`
        }
      : {
          label: 'Expected To Sign By Day 30',
          value: '—',
          info: 'Not Enough History Yet'
        },
    {
      label: 'Needs Action',
      value: String(counts.needs_action),
      info: 'Your Units Whose Booking The Stall Rule Flagged, Release Reviews Aside.'
    }
  ]

  const hideRail = railHidden && view === 'building' && isLg
  const showCard = overview !== null && (view === 'grid' || cardReady)
  const unitCard = showCard ? (
    <UnitCard
      overview={overview}
      showClose={view === 'grid' || !insideUnit}
      onOpenCase={() => {
        if (selectedUnit?.bookingId) setInspecting(selectedUnit.bookingId)
      }}
      onClose={closeCard}
    />
  ) : null

  return (
    <PageContainer className="flex flex-col lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:max-w-none lg:overflow-hidden lg:py-6">
      <PageHeaderCard
        tourTarget="sales-chart-header"
        className="flex shrink-0 flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[32px] font-semibold leading-[1.16] tracking-[-0.02em] text-foreground">Sales Chart</h1>
          {snapshot ? (
            <div className="flex flex-wrap items-center gap-2">
              <div role="group" aria-label="Chart view" className="flex rounded-md bg-muted p-0.5">
                {(['building', 'grid'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={view === option}
                    disabled={option === 'building' && !webgl}
                    onClick={() => setView(option)}
                    className={cn(
                      'h-7 rounded-sm px-2.5 text-xs font-medium outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-ring disabled:text-disabled-foreground',
                      view === option
                        ? 'bg-card text-foreground shadow-card'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {option === 'building' ? 'Building' : 'Grid'}
                  </button>
                ))}
              </div>
              {!webgl ? <InfoTooltip text="This Browser Cannot Draw 3D. The Grid Shows The Same Units." /> : null}
            </div>
          ) : null}
        </div>
        {snapshot ? (
          <div role="group" aria-label="Filter units" className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2">
              {/* Not "Sold By": the picker lights one recorded owner's units; it is not a sales result or an agency table. */}
              <span className="flex items-center">
                <Label htmlFor="sales-chart-sold-by">Booking Owner</Label>
                <InfoTooltip text="Highlights units; the figures keep their current scope." />
              </span>
              <Select
                value={soldBy === null ? 'everyone' : `owner:${soldBy.toLowerCase()}`}
                onValueChange={(value) =>
                  setSoldBy(owners.find((owner) => `owner:${owner.name.toLowerCase()}` === value)?.name ?? null)
                }
              >
                <SelectTrigger id="sales-chart-sold-by" size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="everyone">Everyone</SelectItem>
                  {owners.map((owner) => (
                    <SelectItem key={owner.name.toLowerCase()} value={`owner:${owner.name.toLowerCase()}`}>
                      {owner.name} · {owner.count}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {CHART_FILTERS.map((f) => (
              <span key={f.id} className="inline-flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant={filter === f.id ? 'default' : 'outline'}
                  aria-pressed={filter === f.id}
                  onClick={() => toggle(f.id)}
                >
                  <span>
                    {f.label} · <span className="tabular-nums">{counts[f.id]}</span>
                  </span>
                </Button>
                <InfoTooltip text={f.info} />
              </span>
            ))}
          </div>
        ) : null}
      </PageHeaderCard>

      {error && !snapshot ? (
        <div className="mt-4">
          <EmptyState icon={SearchX} title="Could Not Load Your Bookings" description={error} />
          <div className="mt-3 flex justify-center">
            <Button variant="secondary" onClick={() => void refresh()}>
              Try Again
            </Button>
          </div>
        </div>
      ) : loading && !snapshot ? (
        <div className="mt-4 grid gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-[560px]" />
        </div>
      ) : (
        <>
          {error ? <RefreshErrorBanner onRetry={() => void refresh()} /> : null}
          {sceneFailed ? (
            <p role="status" className="mt-3 shrink-0 text-sm text-muted-foreground">
              This Browser Could Not Draw The Building View. The Grid Shows The Same Units.
            </p>
          ) : null}
          {lit && lit.size === 0 ? (
            <p role="status" className="mt-3 shrink-0 text-sm text-muted-foreground">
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

          <div className="mt-4 flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
            <section
              ref={chartRef}
              tabIndex={-1}
              aria-label="Units"
              className="relative min-w-0 flex-1 overflow-hidden rounded-md border border-card-border bg-card shadow-card outline-none max-lg:h-[70vh] max-lg:min-h-[420px]"
            >
              {view === 'building' ? (
                <BuildingBoundary
                  onFail={() => {
                    setSceneFailed(true)
                    setWebgl(false)
                    setView('grid')
                  }}
                >
                  <Suspense fallback={<Skeleton className="h-full" />}>
                    <SalesChartBuilding
                      units={units}
                      lit={lit}
                      selected={selected}
                      onSelect={select}
                      projectName={settings.projectName}
                      railHidden={railHidden}
                      onToggleRail={() => setRailHidden((hidden) => !hidden)}
                      onInteriorChange={setInsideUnit}
                      onCardReady={setCardReady}
                      onClearSelection={closeCard}
                      unitCard={unitCard}
                      renovationPackageId={
                        snapshot?.bookings.find((b) => b.id === selectedUnit?.bookingId)?.renovationPackageId ?? null
                      }
                    />
                  </Suspense>
                </BuildingBoundary>
              ) : (
                <>
                  <SalesChartGrid units={units} lit={lit} selected={selected} onSelect={select} />
                  {unitCard}
                </>
              )}
            </section>

            {!hideRail ? (
              <aside className="flex w-full shrink-0 flex-col gap-3 lg:w-[304px] lg:overflow-y-auto">
                <section
                  aria-label="Sales figures"
                  className="rounded-md border border-card-border bg-card p-4 shadow-card"
                >
                  <div className="mb-2 flex items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-foreground">{settings.projectName}</h2>
                    <span className="text-[13px] tabular-nums text-muted-foreground">{units.length} Units</span>
                  </div>
                  <div>
                    {figureRows.map((item) => (
                      <div key={item.label} className="flex h-9 items-center justify-between gap-2">
                        <span className="flex items-center text-sm text-muted-foreground">
                          {item.label}
                          <InfoTooltip text={item.info} />
                        </span>
                        <span className="text-2xl font-semibold tabular-nums text-foreground">{item.value}</span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded-md border border-card-border bg-card p-4 shadow-card">
                  <h2 className={EYEBROW}>Unit States</h2>
                  <ul aria-label="Unit states" className="mt-2 flex flex-col gap-1">
                    {UNIT_STATES.map((state) => {
                      const active = stateParam === state
                      return (
                        <li key={state}>
                          <button
                            type="button"
                            aria-pressed={active}
                            onClick={() => setState(active ? null : state)}
                            className={cn(
                              'flex h-7 w-full items-center justify-between rounded-sm px-2 text-sm outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-ring',
                              active ? 'bg-selected font-medium text-foreground' : 'text-foreground hover:bg-accent'
                            )}
                          >
                            <span className="flex items-center gap-2">
                              <span
                                aria-hidden="true"
                                className={cn('size-2.5 shrink-0 rounded-[2px]', UNIT_FILL[state])}
                              />
                              <span>{STATE_LABELS[state]}</span>
                            </span>
                            <span className="font-mono text-[13px] tabular-nums text-muted-foreground">
                              {legend[state]}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </section>

                <MatchedStrip matched={matched} onSelect={select} />
              </aside>
            ) : null}
          </div>
        </>
      )}

      <CaseQuickView
        row={row}
        referenceDate={snapshot?.meta.referenceDate ?? ''}
        onClose={() => setInspecting(null)}
        onChanged={refresh}
      />
    </PageContainer>
  )
}

/** The booked units a filter, owner or state narrowed the chart to, with their combined full booking price. */
function MatchedStrip({
  matched,
  onSelect
}: {
  matched: { unit: ChartUnit; buyer: string; price: number; age: number }[]
  onSelect: (unit: ChartUnit) => void
}) {
  if (matched.length === 0) return null
  const shownRows = matched.slice(0, 6)
  const count = matched.length
  return (
    <section
      aria-label="Matched Units"
      className="min-h-0 rounded-md border border-card-border bg-card p-4 text-sm shadow-card lg:flex-1 lg:overflow-y-auto"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <b className="text-foreground">
          {count} {count === 1 ? 'Unit' : 'Units'} Matched
        </b>
        <span className="text-xs text-muted-foreground">
          Full booking price {formatRmCompact(matched.reduce((sum, m) => sum + m.price, 0))}
        </span>
      </div>
      <div className="mt-2 flex flex-col gap-1.5">
        {shownRows.map(({ unit, buyer, price, age }) => (
          <Button
            key={unit.code}
            type="button"
            size="sm"
            variant="outline"
            className="h-auto w-full justify-start whitespace-normal px-2.5 py-1.5 text-left"
            onClick={() => onSelect(unit)}
          >
            <span>
              <span className="font-mono">{unit.code}</span> {buyer} · {formatRmCompact(price)} · {formatDays(age)}
            </span>
          </Button>
        ))}
        {count > shownRows.length ? (
          <span className="text-xs text-muted-foreground">+{count - shownRows.length} More</span>
        ) : null}
      </div>
    </section>
  )
}
