import { useState } from 'react'
import { nearbyTakeaway, projectFigures, type Dataset, type ProjectFigures } from '@mortar/core'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { AskMortarPanel, useAsk } from './AskMortarPanel'
import { NearbyMap } from './NearbyMap'

const ANALYSE_QUESTION = 'How do our price, sold rate and time to SPA compare with the nearby projects?'
const HEAD = 'px-1.5 leading-4 tracking-normal text-balance normal-case whitespace-normal'
const CELL = 'px-1.5 py-2.5 text-[15px] leading-[22px] tabular-nums'

const price = ({ perSqftRm }: ProjectFigures) => (perSqftRm === null ? 'No Data' : `RM ${perSqftRm}`)
const sold = ({ soldPct }: ProjectFigures) => (soldPct === null ? 'No Data' : `${soldPct}%`)
const timeToSpa = ({ daysToSpa }: ProjectFigures) => (daysToSpa === null ? 'No Data' : `${daysToSpa} days`)

/** The Manager's Nearby Projects section, a map beside its table, and the Ask Mortar AI box beneath it. */
export function NearbyForecast({ dataset }: { dataset: Dataset }) {
  const rows = projectFigures(dataset)
  const ask = useAsk()
  /** The project under the pointer, the focus or the last tap: it shows its figures on the map and marks its row. */
  const [active, setActive] = useState<string | null>(null)
  return (
    <>
      <section aria-label="Nearby Projects" className="space-y-4 px-2 @3xl:px-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[34px] leading-10 tracking-[-0.04em]">Nearby Projects</h2>
          <Button
            type="button"
            variant="secondary"
            disabled={ask.state?.busy}
            onClick={() => void ask.ask(ANALYSE_QUESTION)}
          >
            {ask.state?.busy ? 'Analysing...' : 'Analyse With Mortar AI'}
          </Button>
        </header>
        <p className="v2-lead max-w-[960px]">{nearbyTakeaway(rows)}</p>
        <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <NearbyMap
            rows={rows}
            active={active}
            onActive={setActive}
            facts={(row) => (
              <span className="flex gap-5">
                {[
                  [price(row), 'a sq ft'],
                  [sold(row), 'sold'],
                  [timeToSpa(row), 'to SPA']
                ].map(([value, label]) => (
                  <span key={label}>
                    <span className="block text-[17px] leading-6 tracking-[-0.01em] tabular-nums">{value}</span>{' '}
                    <span className="block text-[12px] leading-4 opacity-80">{label}</span>{' '}
                  </span>
                ))}
              </span>
            )}
            className={cn(CARD, 'h-[420px] @4xl:h-auto @4xl:min-h-[440px]')}
          />
          <div className={cn(CARD, 'flex flex-col justify-between gap-5 p-6 max-sm:p-4')}>
            <Table aria-label="Nearby Projects" className="table-fixed">
              <TableHeader>
                <TableRow className="in-[thead]:border-b in-[thead]:bg-transparent in-[thead]:hover:bg-transparent">
                  <TableHead scope="col" className={cn(HEAD, 'w-[38%]')}>
                    Project
                  </TableHead>
                  <TableHead scope="col" className={cn(HEAD, 'w-[22%]')}>
                    Price A Sq Ft
                  </TableHead>
                  <TableHead scope="col" className={cn(HEAD, 'w-[18%]')}>
                    Sold
                  </TableHead>
                  <TableHead scope="col" className={cn(HEAD, 'w-[22%] text-right')}>
                    Time To SPA
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow
                    key={r.name}
                    data-state={r.name === active ? 'selected' : undefined}
                    className={cn('h-16', r.ours && 'bg-v2-tint-warm')}
                  >
                    <TableCell className={cn(CELL, 'whitespace-normal')}>
                      <span className="block font-medium [overflow-wrap:anywhere]">{r.name}</span>
                      {r.distanceKm === null ? null : (
                        <span className="block text-[12px] leading-4 text-v2-text-secondary">
                          {r.distanceKm} km away
                        </span>
                      )}
                    </TableCell>
                    <TableCell className={CELL}>{price(r)}</TableCell>
                    <TableCell className={CELL}>
                      {sold(r)}
                      {r.soldPct === null ? null : (
                        <span className="mt-1 block h-1.5 rounded-full bg-v2-hover">
                          <span
                            className={cn(
                              'block h-1.5 rounded-full',
                              r.ours ? 'bg-v2-data-coral' : 'bg-v2-data-lavender'
                            )}
                            style={{ width: `${r.soldPct}%` }}
                          />
                        </span>
                      )}
                    </TableCell>
                    <TableCell className={cn(CELL, 'text-right')}>{timeToSpa(r)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="text-[13px] leading-[18px] text-v2-text-secondary">
              Price a sq ft is the average asking price. Sold is the share of units sold. Time to SPA is the median from
              booking to signed SPA. The map shows distance only, not direction.
            </p>
          </div>
        </div>
      </section>
      <AskMortarPanel {...ask} />
    </>
  )
}
