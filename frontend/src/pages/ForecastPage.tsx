import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SearchX, Sparkles } from 'lucide-react'
import { FORECAST_DOCUMENT_QUESTIONS, REFERENCE_DATE, forecastInsights, type Persona } from '@mortar/core'
import { askMortarAI } from '@/components/brain/askBus'
import { datasetFor, forecastReport } from '@/components/forecast/forecast'
import { ForecastReports, type HistoryReach } from '@/components/forecast/ForecastReports'
import { ManagerForecast } from '@/components/forecast/lead/ManagerForecast'
import { PageContainer } from '@/components/layout/PageContainer'
import { EmptyState } from '@/components/ui/EmptyState'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate } from '@/components/case/format'
import { useSnapshot } from '@/lib/data'
import { usePersonaSafe } from '@/lib/persona'

/** The Manager sees every booking and a Sales Admin keeps their own; Loan and Legal hold a booking only while it is theirs to move. */
const REACH: Record<Persona, HistoryReach> = {
  manager: 'all',
  'sales-admin': 'own',
  'loan-admin': 'assigned',
  'legal-admin': 'assigned'
}

const REACH_LABEL: Record<HistoryReach, string> = {
  all: 'All Bookings',
  own: 'Your Bookings',
  assigned: 'Bookings Assigned To You'
}

export function ForecastPage() {
  const { snapshot, loading, error, refresh } = useSnapshot()
  const { persona } = usePersonaSafe()
  const [params] = useSearchParams()
  const report = forecastReport(params.get('report'))
  const reach = REACH[persona]

  const data = useMemo(() => {
    if (!snapshot) return null
    const scoped = datasetFor(snapshot)
    const { referenceDate } = snapshot.meta
    const model = snapshot.forecastModel
    if (persona !== 'manager') {
      return { dataset: scoped, insights: forecastInsights(scoped, referenceDate, { model }) }
    }

    const asOf = referenceDate > REFERENCE_DATE ? REFERENCE_DATE : referenceDate
    const bookings = scoped.bookings.filter(({ bookingDate }) => bookingDate <= asOf)
    const bookingIds = new Set(bookings.map(({ id }) => id))
    const dataset = {
      bookings,
      applications: scoped.applications.filter(({ bookingId }) => bookingIds.has(bookingId)),
      events: scoped.events.filter(
        ({ bookingId, occurredAt, recordedAt }) =>
          bookingIds.has(bookingId) && occurredAt.slice(0, 10) <= asOf && recordedAt.slice(0, 10) <= asOf
      )
    }
    return {
      dataset,
      insights: forecastInsights(dataset, asOf, { model: model && model.asOf <= asOf ? model : undefined })
    }
  }, [snapshot, persona])

  const loadState = error ? (
    data ? (
      <RefreshErrorBanner onRetry={() => void refresh()} />
    ) : (
      <div className="mt-4 space-y-3">
        <EmptyState icon={SearchX} title="Could Not Load Your Bookings" description={error} />
        <div className="flex justify-center">
          <Button type="button" variant="outline" onClick={() => void refresh()}>
            Try Again
          </Button>
        </div>
      </div>
    )
  ) : loading && !data ? (
    <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[232px_minmax(0,1fr)]">
      <Skeleton className="h-32 lg:h-96" />
      <Skeleton className="h-72 lg:h-full" />
    </div>
  ) : null

  if (persona === 'manager') {
    return <ManagerForecast data={data}>{loadState}</ManagerForecast>
  }

  return (
    <PageContainer className="flex flex-col lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:overflow-hidden lg:py-6">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-[32px] font-semibold leading-[1.16] tracking-[-0.02em] text-foreground">Forecast</h1>
          {snapshot ? (
            <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
              Records To {formatDate(snapshot.meta.referenceDate)}
            </span>
          ) : null}
          <span className="rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">{REACH_LABEL[reach]}</span>
        </div>
        {data ? (
          <Button type="button" variant="outline" onClick={() => askMortarAI(FORECAST_DOCUMENT_QUESTIONS[report])}>
            <Sparkles aria-hidden="true" />
            Ask Mortar AI
          </Button>
        ) : null}
      </header>

      {loadState}
      {data ? <ForecastReports insights={data.insights} dataset={data.dataset} reach={reach} /> : null}
    </PageContainer>
  )
}
