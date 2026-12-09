import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { SearchX, Sparkles } from 'lucide-react'
import { FORECAST_DOCUMENT_QUESTIONS, forecastInsights, type Persona } from '@mortar/core'
import { askMortarAI } from '@/components/brain/askBus'
import { datasetFor, forecastReport } from '@/components/forecast/forecast'
import { ForecastReports, type HistoryReach } from '@/components/forecast/ForecastReports'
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

  const dataset = useMemo(() => (snapshot ? datasetFor(snapshot) : null), [snapshot])
  const insights = useMemo(() => {
    if (!snapshot || !dataset) return null
    return forecastInsights(dataset, snapshot.meta.referenceDate, { model: snapshot.forecastModel })
  }, [snapshot, dataset])

  return (
    <PageContainer className="flex flex-col lg:h-[calc(100dvh-3.5rem)] lg:min-h-0 lg:max-w-none lg:overflow-hidden lg:py-6 min-[1280px]:px-6">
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
        {insights ? (
          <Button type="button" variant="outline" onClick={() => askMortarAI(FORECAST_DOCUMENT_QUESTIONS[report])}>
            <Sparkles aria-hidden="true" />
            Ask Mortar AI
          </Button>
        ) : null}
      </header>

      {error && !insights ? (
        <div className="mt-4 space-y-3">
          <EmptyState icon={SearchX} title="Could Not Load Your Bookings" description={error} />
          <div className="flex justify-center">
            <Button type="button" variant="outline" onClick={() => void refresh()}>
              Try Again
            </Button>
          </div>
        </div>
      ) : loading && !insights ? (
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[264px_minmax(0,1fr)]">
          <Skeleton className="h-32 lg:h-96" />
          <Skeleton className="h-72 lg:h-full" />
        </div>
      ) : insights ? (
        <>
          {error ? <RefreshErrorBanner onRetry={() => void refresh()} /> : null}
          <ForecastReports insights={insights} dataset={dataset} reach={reach} />
        </>
      ) : null}
    </PageContainer>
  )
}
