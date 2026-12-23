import { useId, type CSSProperties, type ReactNode } from 'react'
import type { ProjectFigures } from '@mortar/core'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

/** Kilometres across the drawing's square: 3 km each way, and room for a label past the last ring. */
const SPAN_KM = 6.8
const RINGS_KM = [1, 2, 3]

/** Where a marker sits, the side its label hangs on, and where its figures open: `gap` clears a label on that side. */
type Spot = { degrees: number; label: string; tip: 'top' | 'bottom'; gap?: number }

const BELOW = 'top-full left-1/2 -translate-x-1/2'
const OURS: Spot = { degrees: 0, label: 'left-full', tip: 'bottom' }
/**
 * The nearby projects around ours, nearest first. The records hold a distance
 * and no direction, so the angle is a layout choice that keeps the labels
 * apart, and nothing on the page reads it as a compass bearing.
 */
const SPOTS: Spot[] = [
  { degrees: 215, label: 'right-full', tip: 'top' },
  { degrees: 48, label: BELOW, tip: 'bottom', gap: 28 },
  { degrees: 128, label: BELOW, tip: 'top' }
]

/** Puts an element `--x` and `--y` kilometres from the middle, on the drawing's own scale. */
const ON_MAP =
  'absolute top-[calc(50%+var(--y)*min(100cqw,100cqh)/var(--span))] left-[calc(50%+var(--x)*min(100cqw,100cqh)/var(--span))] -translate-1/2'

function place(km: number, degrees: number) {
  const angle = (degrees * Math.PI) / 180
  return { '--x': km * Math.cos(angle), '--y': km * Math.sin(angle) } as CSSProperties
}

/** The nearby projects around ours. The page owns `active`, so its table can mark the same project. */
export function NearbyMap({
  rows,
  active,
  onActive,
  facts,
  className
}: {
  rows: ProjectFigures[]
  active: string | null
  onActive: (name: string | null) => void
  facts: (row: ProjectFigures) => ReactNode
  className?: string
}) {
  const nearby = rows.filter((row) => !row.ours)
  return (
    <TooltipProvider>
      <div
        role="group"
        aria-label="Map Of Nearby Projects"
        data-tour="forecast-map"
        style={{ '--span': SPAN_KM } as CSSProperties}
        className={cn(
          'relative overflow-hidden',
          '[--map-land:var(--v2-card-paper)] [--map-street:var(--v2-surface)]',
          'dark:[--map-land:var(--v2-surface)] dark:[--map-street:var(--v2-strong)]',
          '[--map-edge:color-mix(in_oklab,var(--map-land),var(--v2-text)_9%)]',
          '[--map-water:color-mix(in_oklab,var(--map-land),var(--v2-data-blue)_38%)]',
          '[--map-green:color-mix(in_oklab,var(--map-land),var(--v2-positive-fg)_17%)]',
          '[--map-tree:color-mix(in_oklab,var(--map-land),var(--v2-positive-fg)_34%)]',
          className
        )}
      >
        {/* The container is this inner box: its inset gives it a height the markers can be measured against. */}
        <div className="absolute inset-0 [container-type:size]">
          <Drawing />
          {RINGS_KM.map((km) => (
            <span
              key={km}
              style={place(km, 285)}
              className={cn(
                ON_MAP,
                'rounded-full bg-(--map-land) px-1.5 text-[12px] leading-4 whitespace-nowrap text-v2-text-secondary tabular-nums'
              )}
            >
              {km} km
            </span>
          ))}
          {rows.map((row) => {
            const spot = row.ours ? OURS : SPOTS[nearby.indexOf(row) % SPOTS.length]!
            return (
              <Tooltip
                key={row.name}
                delayDuration={0}
                disableHoverableContent
                open={active === row.name}
                onOpenChange={(open) => onActive(open ? row.name : null)}
              >
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    style={place(row.distanceKm ?? 0, spot.degrees)}
                    // Radix closes a tooltip on a press, and a tap has no hover to open one, so the press opens it here.
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                      event.preventDefault()
                      onActive(row.name)
                    }}
                    className={cn(
                      ON_MAP,
                      'group grid size-6 place-items-center outline-none',
                      active === row.name && 'z-10'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'rounded-full border-v2-surface shadow-v2-raised',
                        row.ours
                          ? 'size-4 border-2 bg-v2-data-coral sm:size-5 sm:border-[3px]'
                          : 'size-3.5 border-2 bg-v2-data-purple'
                      )}
                    />
                    <span
                      className={cn(
                        'absolute flex h-6 max-w-36 items-center gap-1.5 rounded-full px-2.5 text-[12px] leading-4 whitespace-nowrap shadow-v2-raised sm:max-w-52 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-v2-focus',
                        row.ours ? 'bg-v2-inverse text-v2-on-primary' : 'bg-v2-surface text-v2-text dark:bg-v2-canvas',
                        spot.label
                      )}
                    >
                      <span className="truncate font-medium">{row.name.replace(' (ours)', '')}</span>
                      {row.distanceKm === null ? null : (
                        <span className="text-v2-text-secondary tabular-nums max-[380px]:hidden">
                          {row.distanceKm} km
                        </span>
                      )}
                    </span>
                  </button>
                </TooltipTrigger>
                <TooltipContent side={spot.tip} sideOffset={spot.gap} className="max-w-none">
                  {facts(row)}
                </TooltipContent>
              </Tooltip>
            )
          })}
        </div>
      </div>
    </TooltipProvider>
  )
}

const RIVER = 'M250-480C210-400 270-330 245-250S130-150 175-50S330 60 300 170S120 290 140 380S210 450 200 490'
const FAR_BANK = `${RIVER}H760V-500H250Z`
const PARK = 'M-330 60C-270 20-190 40-170 100S-150 190-200 215S-330 260-370 200S-390 100-330 60Z'
const PARK_PATHS = 'M-352 88C-300 110-280 150-296 236M-292 142C-250 130-210 120-166 122'
const ROADS = [
  'M-760 66C-560 20-460-20-330-40S-110-10 0 18S190 10 300-40S520-120 760-108',
  'M-90-500C-80-380-120-280-80-180S40-60 50 30S10 180 40 280S80 420 60 500',
  'M-760-246C-560-260-420-230-300-190S-180-150-80-180S120-260 245-230S480-260 760-304',
  'M-760 362C-560 350-420 320-300 290S-120 250 20 200S180 110 300 120S520 160 760 136'
]
/** One tile of town: city blocks as `x y width height`, with the gaps between them as streets. */
const BLOCKS = [
  [3, 3, 70, 54],
  [79, 3, 34, 24],
  [79, 33, 34, 24],
  [119, 3, 52, 54],
  [177, 3, 60, 30],
  [177, 39, 60, 18],
  [3, 63, 38, 64],
  [47, 63, 66, 29],
  [47, 98, 66, 29],
  [119, 63, 118, 28],
  [119, 97, 34, 30],
  [159, 97, 78, 30],
  [3, 133, 58, 28],
  [3, 167, 58, 30],
  [67, 133, 46, 64],
  [179, 133, 58, 28],
  [179, 167, 58, 30]
]
/** Trees as `x y radius`: clumps in the park and along the water. */
const TREES = [
  [-334, 84, 8],
  [-318, 74, 6],
  [-352, 120, 7],
  [-262, 62, 8],
  [-244, 70, 6],
  [-250, 52, 5],
  [-190, 86, 7],
  [-184, 160, 8],
  [-196, 174, 6],
  [-226, 208, 7],
  [-262, 222, 8],
  [-246, 226, 5],
  [-330, 214, 7],
  [-356, 176, 8],
  [-364, 160, 5],
  [214, -300, 6],
  [206, -286, 5],
  [118, -110, 6],
  [230, 34, 6],
  [240, 48, 5],
  [328, 74, 6],
  [240, 250, 6],
  [96, 330, 6],
  [102, 346, 5]
]

/**
 * The illustration, in hundredths of a kilometre from the middle. It runs past
 * the square on every side, so a wide or a tall frame shows more of the town
 * and never stretches a distance.
 */
function Drawing() {
  const id = useId()
  return (
    <svg
      aria-hidden="true"
      viewBox={`${-SPAN_KM / 2} ${-SPAN_KM / 2} ${SPAN_KM} ${SPAN_KM}`}
      className="absolute inset-0 size-full overflow-visible"
    >
      <defs>
        {[-9, 16].map((turn) => (
          <pattern
            key={turn}
            id={`${id}${turn}`}
            width="240"
            height="200"
            patternUnits="userSpaceOnUse"
            patternTransform={`rotate(${turn})`}
          >
            <rect width="240" height="200" className="fill-(--map-street)" />
            {BLOCKS.map(([x, y, width, height]) => (
              <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx="5" className="fill-(--map-land)" />
            ))}
            <rect x="119" y="133" width="54" height="64" rx="5" className="fill-(--map-green)" />
          </pattern>
        ))}
      </defs>
      <g transform="scale(0.01)" fill="none" strokeLinecap="round">
        <rect x="-760" y="-500" width="1520" height="1000" fill={`url(#${id}-9)`} />
        <path d={FAR_BANK} fill={`url(#${id}16)`} />
        <path d={RIVER} strokeWidth="80" className="stroke-(--map-green)" />
        <path d={RIVER} strokeWidth="48" className="stroke-(--map-water)" />
        <path d={PARK} className="fill-(--map-green)" />
        <path d={PARK_PATHS} strokeWidth="5" className="stroke-(--map-street)" />
        <ellipse cx="-236" cy="172" rx="26" ry="15" className="fill-(--map-water)" />
        {ROADS.map((road) => (
          <path key={road} d={road} strokeWidth="21" className="stroke-(--map-edge)" />
        ))}
        {ROADS.map((road) => (
          <path key={road} d={road} strokeWidth="16" className="stroke-(--map-street)" />
        ))}
        {TREES.map(([x, y, r]) => (
          <circle key={`${x} ${y}`} cx={x} cy={y} r={r} className="fill-(--map-tree)" />
        ))}
      </g>
      {/* The town past the last ring steps back. */}
      <path
        d="M-7.6-5H7.6V5H-7.6ZM3 0A3 3 0 1 0-3 0A3 3 0 1 0 3 0Z"
        fillRule="evenodd"
        className="fill-(--map-land) opacity-45"
      />
      {RINGS_KM.map((km) => (
        <circle
          key={km}
          data-ring=""
          r={km}
          fill="none"
          strokeDasharray="2 5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="stroke-v2-text-muted stroke-[1.25]"
        />
      ))}
    </svg>
  )
}
