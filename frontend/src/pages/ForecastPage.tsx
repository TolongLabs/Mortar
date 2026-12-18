import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { FORECAST_DOCUMENT_QUESTIONS, forecastInsights, type Persona } from '@mortar/core'
import { askMortarAI } from '@/components/brain/askBus'
import { datasetFor, forecastReport } from '@/components/forecast/forecast'
import { ForecastReports, type HistoryReach } from '@/components/forecast/ForecastReports'
import { ManagerForecast } from '@/components/forecast/lead/ManagerForecast'
import { EmptyState } from '@/components/ui/EmptyState'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { HeroCard } from '@/components/v2/HeroCard'
import { formatDate } from '@/components/case/format'
import { useSnapshot } from '@/lib/data'
import { usePageNumeral, usePersonaSafe } from '@/lib/persona'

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
  const numeral = usePageNumeral('/forecast')
  const [params] = useSearchParams()
  const report = forecastReport(params.get('report'))
  const reach = REACH[persona]

  const data = useMemo(() => {
    if (!snapshot) return null
    const scoped = datasetFor(snapshot)
    const { referenceDate } = snapshot.meta
    const model = snapshot.forecastModel
    return { dataset: scoped, insights: forecastInsights(scoped, referenceDate, { model }) }
  }, [snapshot])

  const loadState = error ? (
    data ? (
      <RefreshErrorBanner onRetry={() => void refresh()} />
    ) : (
      <div className="mt-4 space-y-3">
        <EmptyState title="Could Not Load Your Bookings" description={error} />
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

  const forecast = data?.insights.forecast
  const supported = forecast?.support === 'supported'
  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1600px] flex-col gap-8 px-2 pt-2 pb-12 font-v2-sans text-v2-text">
      <div data-tour="forecast-hero">
        <HeroCard
          image="forecast"
          numeral={numeral}
          title="Forecast"
          meta={
            <>
              {snapshot && <span className="mr-3">Records To {formatDate(snapshot.meta.referenceDate)}</span>}
              <span>{REACH_LABEL[reach]}</span>
            </>
          }
          stats={
            forecast
              ? [
                  {
                    value: supported ? Math.round(forecast.expectedSignings) : 'No Data',
                    label: 'SPAs by day 30'
                  },
                  ...(supported
                    ? [{ value: `${forecast.rangeLow} to ${forecast.rangeHigh}`, label: 'likely range' }]
                    : [])
                ]
              : []
          }
          action={
            data
              ? { label: 'Ask Mortar AI', onClick: () => askMortarAI(FORECAST_DOCUMENT_QUESTIONS[report]) }
              : undefined
          }
        />
      </div>

      <div className="flex min-w-0 flex-col px-2 pb-10 lg:px-6">
        {loadState}
        {data ? <ForecastReports insights={data.insights} dataset={data.dataset} reach={reach} /> : null}
      </div>
    </div>
  )
}
