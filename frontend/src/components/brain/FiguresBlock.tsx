/** Figures the model chose to set side by side, each checked by the server, in one of four forms. */
import { Link } from 'react-router-dom'
import { BarTrack } from '@/components/forecast/ReportCharts'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ChartTip } from '@/components/v2/ChartTip'
import { TitledFold } from '@/components/settings/parts'
import type { FiguresBlock as FiguresBlockData } from '@/lib/api'
import { cn } from '@/lib/utils'
import { BlockFooter, BlockFrame } from './DrawingBlock'

type Point = { label: string; text: string; value: number }

/** Every row of a drawing in words, for its label and for the announcement. */
export const heardFigures = ({ title, columns, rows }: FiguresBlockData): string =>
  `${title}. ${rows
    .map(({ label, values }) =>
      [label, values.map((v, i) => (columns[i] ? `${columns[i]} ${v.text}` : v.text)).join(', ')].join(': ')
    )
    .join('. ')}.`

function Headline({ points }: { points: Point[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-4 gap-y-3 min-[320px]:grid-cols-2 sm:flex sm:flex-wrap sm:gap-x-10">
      {points.map(({ label, text }) => (
        <div key={label} className="flex min-w-0 flex-col-reverse justify-end gap-0.5">
          <dt className="text-[12px] leading-4 text-v2-text-muted [overflow-wrap:anywhere]">{label}</dt>
          <dd className="text-[20px] leading-7 font-normal tracking-[-0.03em] text-v2-text tabular-nums sm:text-[24px]">
            {text}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Bars({ points }: { points: Point[] }) {
  const longest = Math.max(...points.map((p) => p.value))
  return (
    <ul className="space-y-2">
      {points.map(({ label, text, value }) => (
        <li key={label} className="flex items-center gap-2 text-[13px] leading-[18px]">
          <span className="w-[38%] shrink-0 [overflow-wrap:anywhere]">{label}</span>
          <span className="min-w-0 flex-1">
            <BarTrack share={longest ? value / longest : 0} fill={value === longest ? 'ours' : 'foreground'} />
          </span>
          <span className="min-w-10 shrink-0 text-right tabular-nums">{text}</span>
        </li>
      ))}
    </ul>
  )
}

/** Whether a phone has no room for every figure over its point: about 48 characters across. */
const isCrowded = (points: Point[]) =>
  points.length > 6 || points.length * Math.max(...points.map((p) => p.text.length)) > 48

/** From zero, so a small change never looks like a large one. */
function Line({ points, says }: { points: Point[]; says: string }) {
  const top = Math.max(1, ...points.map((p) => p.value))
  const x = (i: number) => ((i + 0.5) / points.length) * 100
  const y = (value: number) => 100 - (value / top) * 100
  /** A phone has room for a figure over some points only: the ends always keep theirs. */
  const crowded = isCrowded(points)
  const kept = (i: number) => !crowded || i === points.length - 1 || (i % 3 === 0 && i < points.length - 2)
  return (
    <div role="img" aria-label={says} className="@container text-[12px] leading-4 tabular-nums">
      <div className="relative mt-5 h-28 border-b border-v2-hairline">
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
          <polyline
            points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')}
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            className="stroke-v2-data-purple"
          />
        </svg>
        {points.map(({ label, text, value }, i) => (
          <div key={label} className="absolute" style={{ left: `${x(i)}%`, top: `${y(value)}%` }}>
            <ChartTip tip={`${label}: ${text}`}>
              <span className="absolute size-6 -translate-1/2">
                <span className="absolute inset-2 rounded-full bg-v2-data-purple" />
              </span>
            </ChartTip>
            <span
              className={cn(
                'absolute bottom-1.5 left-0 -translate-x-1/2 whitespace-nowrap',
                !kept(i) && 'hidden @lg:block'
              )}
            >
              {text}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex text-v2-text-muted">
        {points.map(({ label }, i) => (
          <span key={label} className="flex min-w-0 flex-1 justify-center">
            <span className={cn('text-center', crowded && 'whitespace-nowrap', !kept(i) && 'invisible @lg:visible')}>
              {crowded ? label.replace(/ (?:19|20)\d{2}\b/, '') : label}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}

function Rows({ block: { title, columns, rows }, onNavigate }: { block: FiguresBlockData; onNavigate?: () => void }) {
  // A column of words reads from the left, and figures line up on the right.
  const figures = columns.map((_, i) => rows.every((row) => row.values[i]!.value !== null))
  return (
    <div className="-mx-1.5">
      <Table aria-label={title} className="text-[13px] sm:text-[14px]">
        <TableHeader>
          <TableRow className="in-[thead]:border-b in-[thead]:bg-transparent in-[thead]:hover:bg-transparent">
            <TableHead scope="col" className="px-1.5">
              <span className="sr-only">Name</span>
            </TableHead>
            {columns.map((column, i) => (
              <TableHead
                key={i}
                scope="col"
                className={cn(
                  'px-1.5 leading-4 tracking-normal text-balance normal-case whitespace-normal',
                  figures[i] && 'text-right'
                )}
              >
                {column}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ label, values }) => (
            <TableRow key={label}>
              <TableHead
                scope="row"
                className="px-1.5 py-1.5 text-[length:inherit] leading-5 [overflow-wrap:anywhere] whitespace-normal text-v2-text"
              >
                {/^BK-\d+$/.test(label) ? (
                  <Link
                    to={`/bookings/${label}`}
                    onClick={onNavigate}
                    className="font-v2-mono underline-offset-4 outline-hidden hover:underline focus-visible:rounded-v2-xs focus-visible:ring-2 focus-visible:ring-v2-focus"
                  >
                    {label}
                  </Link>
                ) : (
                  label
                )}
              </TableHead>
              {values.map(({ text }, i) => (
                <TableCell
                  key={i}
                  className={cn(
                    'px-1.5 text-[length:inherit] leading-5',
                    figures[i] ? 'text-right whitespace-nowrap tabular-nums' : 'whitespace-normal'
                  )}
                >
                  {text}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

export function FiguresBlock({ block, onNavigate }: { block: FiguresBlockData; onNavigate?: () => void }) {
  const points = block.rows.map(({ label, values: [first] }) => ({
    label,
    text: first!.text,
    value: first!.value ?? 0
  }))
  return (
    <BlockFrame kind="figures" label={block.title}>
      <h3 className="text-[15px] leading-[22px] font-medium tracking-[-0.01em] text-pretty">{block.title}</h3>
      {block.form === 'figures' && <Headline points={points} />}
      {block.form === 'bars' && <Bars points={points} />}
      {block.form === 'line' && <Line points={points} says={heardFigures(block)} />}
      {block.form === 'line' && isCrowded(points) && (
        <TitledFold title="Every Figure">
          <Rows block={block} onNavigate={onNavigate} />
        </TitledFold>
      )}
      {block.form === 'table' && <Rows block={block} onNavigate={onNavigate} />}
      <BlockFooter drawnAt={block.drawnAt} />
    </BlockFrame>
  )
}
