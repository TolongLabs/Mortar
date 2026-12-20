import { nearbyTakeaway, projectFigures, type Dataset } from '@mortar/core'
import { Button } from '@/components/ui/button'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { AskMortarPanel, SampleBadge, useAsk } from './AskMortarPanel'

const ANALYSE_QUESTION = 'How do our price, sold rate and time to SPA compare with the nearby projects?'

/** The Manager's Nearby Projects section and the Ask Mortar AI box beneath it. Sample data is labelled on both. */
export function NearbyForecast({ dataset }: { dataset: Dataset }) {
  const rows = projectFigures(dataset)
  const ask = useAsk()
  return (
    <>
      <section aria-label="Nearby Projects" className="space-y-4 px-2 @3xl:px-6">
        <header className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-[34px] leading-10 tracking-[-0.04em]">Nearby Projects</h2>
          <div className="flex flex-wrap items-center gap-3">
            <SampleBadge />
            <Button
              type="button"
              variant="secondary"
              disabled={ask.state?.busy}
              onClick={() => void ask.ask(ANALYSE_QUESTION)}
            >
              {ask.state?.busy ? 'Analysing...' : 'Analyse With Mortar AI'}
            </Button>
          </div>
        </header>
        <div className="rounded-v2-lg bg-v2-hover px-4 py-3">
          <p className="text-[13px] text-v2-text-secondary">What this means</p>
          <p className="text-[17px] leading-6 font-semibold">{nearbyTakeaway(rows)}</p>
        </div>
        <ol className={cn(CARD, 'overflow-hidden')}>
          {rows.map((r) => (
            <li
              key={r.name}
              className={cn(
                'grid grid-cols-2 items-center gap-x-4 gap-y-2 border-t border-v2-hairline px-5 py-3.5 first:border-t-0 @3xl:grid-cols-[minmax(0,1.6fr)_1fr_1.3fr_1fr]',
                r.ours && 'bg-v2-tint-warm'
              )}
            >
              <span className="col-span-2 @3xl:col-span-1">
                <b className="block text-[16px]">{r.name}</b>
                {r.distanceKm === null ? null : (
                  <small className="text-[12.5px] text-v2-text-secondary">{r.distanceKm} km away</small>
                )}
              </span>
              <Figure label="Price a sq ft" value={r.perSqftRm === null ? 'No Data' : `RM ${r.perSqftRm}`} />
              <Figure label="Sold" value={r.soldPct === null ? 'No Data' : `${r.soldPct}%`} bar={r.soldPct} />
              <Figure label="Time to SPA" value={r.daysToSpa === null ? 'No Data' : `${r.daysToSpa} days`} />
            </li>
          ))}
        </ol>
        <p className="text-[13px] text-v2-text-secondary">
          Price a sq ft is the average asking price. Sold is the share of units sold. Time to SPA is the median from
          booking to signed eSPA.
        </p>
      </section>
      <AskMortarPanel {...ask} />
    </>
  )
}

function Figure({ label, value, bar }: { label: string; value: string; bar?: number | null }) {
  return (
    <span>
      <small className="block text-[12.5px] text-v2-text-secondary">{label}</small>
      <b className="text-[18px]">{value}</b>
      {bar != null ? (
        <span className="mt-1 block h-1.5 rounded-full bg-v2-hover">
          <span className="block h-1.5 rounded-full bg-v2-accent" style={{ width: `${bar}%` }} />
        </span>
      ) : null}
    </span>
  )
}
