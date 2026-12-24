/**
 * The diagram as SVG, at the width it has. Loaded only when a diagram is shown, which keeps the layout library out
 * of the chat's own bundle.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { cn } from '@/lib/utils'
import type { DiagramBlock } from '@/lib/api'
import { HEX, layoutDiagram, PILL, type Box, type Line, type Measure, type Scene, type State } from './diagramLayout'

/** The width taken where the page cannot say, as under a test. */
const WIDTH = 640

let context: CanvasRenderingContext2D | null | undefined
export const measureText: Measure = (text, size, weight) => {
  context ??= document.createElement('canvas').getContext('2d')
  if (!context) return text.length * size * 0.58
  context.font = `${weight} ${size}px Inter, ui-sans-serif, system-ui, sans-serif`
  return context.measureText(text).width
}

const TEXT: Record<Line['tone'], string> = {
  text: 'fill-v2-text',
  secondary: 'fill-v2-text-secondary',
  muted: 'fill-v2-text-muted',
  done: 'fill-v2-positive-fg',
  current: 'fill-v2-info-fg',
  blocked: 'fill-v2-danger-fg',
  to_come: 'fill-v2-text-secondary'
}
const SHAPE: Record<State, string> = {
  done: 'fill-v2-surface stroke-v2-positive-fg',
  current: 'fill-v2-info-bg stroke-v2-info-fg',
  blocked: 'fill-v2-danger-bg stroke-v2-danger-fg',
  to_come: 'fill-v2-surface stroke-v2-text-muted'
}
const SIGN: Record<State, { d: string; className: string }> = {
  done: { d: 'M2 6.5L5 9.5L10.5 3', className: 'fill-none stroke-v2-positive-fg' },
  current: {
    d: 'M6 1A5 5 0 1 1 5.9 1ZM6 4A2 2 0 1 1 5.9 4Z',
    className: 'fill-none stroke-v2-info-fg'
  },
  blocked: { d: 'M6 1A5 5 0 1 1 5.9 1ZM2.5 2.5L9.5 9.5', className: 'fill-none stroke-v2-danger-fg' },
  to_come: { d: 'M6 1A5 5 0 1 1 5.9 1ZM6 3.5V6L8 7.5', className: 'fill-none stroke-v2-text-muted' }
}

function outline({ kind, x, y, w, h }: Box) {
  if (kind === 'decision') {
    const m = y + h / 2
    return `M${x + HEX} ${y}H${x + w - HEX}L${x + w} ${m}L${x + w - HEX} ${y + h}H${x + HEX}L${x} ${m}Z`
  }
  return null
}

function Words({ lines, link }: { lines: Line[]; link?: boolean }) {
  return lines.map((line, i) => (
    <text
      key={i}
      aria-hidden="true"
      x={line.x}
      y={line.y}
      fontSize={line.size}
      textAnchor={line.anchor}
      transform={line.turned ? `rotate(-90 ${line.x} ${line.y})` : undefined}
      className={cn(
        TEXT[line.tone],
        line.weight === 500 && 'font-medium',
        // The label of a part that opens a booking reads as a link.
        link && line.tone === 'text' && 'fill-v2-link underline underline-offset-2'
      )}
    >
      {line.text}
    </text>
  ))
}

function Part({ box, onNavigate }: { box: Box; onNavigate?: () => void }) {
  const shape = cn(box.state ? SHAPE[box.state] : 'fill-v2-surface stroke-v2-strong')
  const dashed = box.state === 'to_come' ? '4 3' : undefined
  const path = outline(box)
  const bare = box.kind === 'text' || box.kind === 'label'
  const drawn: ReactNode = (
    <>
      {box.kind === 'label' && (
        <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={4} className="fill-v2-surface" />
      )}
      {!bare &&
        box.kind !== 'entry' &&
        (path ? (
          <path d={path} strokeDasharray={dashed} className={shape} />
        ) : (
          <rect
            x={box.x}
            y={box.y}
            width={box.w}
            height={box.h}
            rx={box.kind === 'pill' ? Math.min(box.h / 2, PILL) : 8}
            strokeDasharray={dashed}
            className={shape}
          />
        ))}
      <Words lines={box.lines} link={!!box.bookingId} />
      {box.state && box.sign && (
        <g transform={`translate(${box.sign.x} ${box.sign.y})`}>
          <path d={SIGN[box.state].d} strokeWidth={1.5} className={SIGN[box.state].className} />
        </g>
      )}
    </>
  )
  if (!box.bookingId) return <g data-arrive>{drawn}</g>
  const label = box.lines.find((l) => l.tone === 'text') ? box.lines.filter((l) => l.tone === 'text') : box.lines
  return (
    <g data-arrive>
      <Link
        to={`/bookings/${encodeURIComponent(box.bookingId)}`}
        onClick={onNavigate}
        aria-label={`${label.map((l) => l.text).join(' ')}. Open ${box.bookingId}`}
        className="group cursor-pointer outline-hidden"
      >
        {/* The whole part is the target, the space between its words too. */}
        <rect x={box.x} y={box.y} width={box.w} height={box.h} className="fill-transparent" />
        {drawn}
        <rect
          x={box.x - 3}
          y={box.y - 3}
          width={box.w + 6}
          height={box.h + 6}
          rx={box.kind === 'pill' ? Math.min(box.h / 2, PILL) + 3 : 10}
          strokeWidth={2}
          className="hidden fill-none stroke-v2-focus group-focus-visible:block"
        />
      </Link>
    </g>
  )
}

/** Drawings already built once, so one that moves or is shown larger stands whole. */
const built = new WeakSet<DiagramBlock>()

/** Boxes fade in from the top while the lines draw, all within 0.8 s. */
function useArrival(svg: RefObject<SVGSVGElement | null>, block: DiagramBlock, ready: boolean) {
  const still = useReducedMotion()
  useEffect(() => {
    if (!ready || still || built.has(block) || !svg.current) return
    const timing = { duration: 240, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)', fill: 'backwards' } as const
    const running: Animation[] = []
    const parts = svg.current.querySelectorAll('[data-arrive]')
    parts.forEach((part, i) => {
      const animation = part.animate?.([{ opacity: 0 }, { opacity: 1 }], {
        ...timing,
        delay: (i * 460) / Math.max(parts.length, 1)
      })
      if (animation) running.push(animation)
    })
    svg.current.querySelectorAll('[data-draw]').forEach((line) => {
      const animation = line.animate?.(
        [
          { strokeDasharray: 1, strokeDashoffset: 1 },
          { strokeDasharray: 1, strokeDashoffset: 0 }
        ],
        { ...timing, duration: 500, delay: 200 }
      )
      if (animation) running.push(animation)
    })
    const done = setTimeout(() => built.add(block), 800)
    return () => {
      clearTimeout(done)
      running.forEach((animation) => animation.cancel())
    }
  }, [svg, block, ready, still])
}

function Drawing({ scene, onNavigate }: { scene: Scene; onNavigate?: () => void }) {
  return (
    <>
      {scene.rules.map((rule) => (
        <path
          key={rule.d}
          aria-hidden="true"
          d={rule.d}
          strokeDasharray={rule.dashed ? '4 4' : undefined}
          className={cn('fill-none', rule.strong ? 'stroke-v2-strong' : 'stroke-v2-hairline')}
        />
      ))}
      {scene.edges.map((edge, i) => (
        <g key={i} aria-hidden="true">
          <path data-draw d={edge.d} pathLength={1} strokeWidth={1.25} className="fill-none stroke-v2-text-muted" />
          {edge.head && (
            <g data-arrive>
              <path d={edge.head} className="fill-v2-text-muted" />
            </g>
          )}
        </g>
      ))}
      {scene.dots.map((dot, i) => (
        <g key={i} data-arrive aria-hidden="true">
          <circle
            cx={dot.x}
            cy={dot.y}
            r={5}
            strokeWidth={1.5}
            strokeDasharray={dot.state === 'to_come' ? '2.5 2' : undefined}
            className={dot.state ? SHAPE[dot.state] : 'fill-v2-surface stroke-v2-text-muted'}
          />
        </g>
      ))}
      {scene.boxes.map((box, i) => (
        <Part key={box.id ?? i} box={box} onNavigate={onNavigate} />
      ))}
      {/* Last, so no line runs over its words. */}
      {scene.edges.map((edge, i) => edge.label && <Part key={`label-${i}`} box={edge.label} />)}
    </>
  )
}

export default function DiagramDrawing({
  block,
  wide,
  onNavigate,
  onScene,
  svgRef
}: {
  block: DiagramBlock
  /** The larger view: at least a wide page, scrolled if the room is less. */
  wide?: boolean
  onNavigate?: () => void
  /** Says whether a larger view would show more. */
  onScene?: (more: boolean) => void
  svgRef?: RefObject<SVGSVGElement | null>
}) {
  const room = useRef<HTMLDivElement>(null)
  const own = useRef<SVGSVGElement>(null)
  const svg = svgRef ?? own
  const [width, setWidth] = useState(0)
  const [measure, setMeasure] = useState<Measure>(() => measureText)

  useLayoutEffect(() => {
    const element = room.current!
    const read = () => setWidth(element.clientWidth || WIDTH)
    read()
    const observer = new ResizeObserver(read)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  // Words measured before Inter has loaded are measured again.
  useEffect(
    () =>
      void document.fonts?.ready.then(() =>
        setMeasure(
          () =>
            (...args: Parameters<Measure>) =>
              measureText(...args)
        )
      ),
    []
  )

  const scene = useMemo(
    () => (width ? layoutDiagram(block, wide ? Math.max(width, 760) : width, measure, wide) : null),
    [block, width, wide, measure]
  )
  const scrolls = !!scene && scene.width > width
  const more = !!scene && (scrolls || scene.narrow)
  useEffect(() => onScene?.(more), [more, onScene])
  useArrival(svg, block, !!scene)

  return (
    <div
      ref={room}
      {...(scrolls && { tabIndex: 0, role: 'group', 'aria-label': `${block.title}, Scrolls Sideways` })}
      className="min-w-0 overflow-x-auto rounded-v2-xs outline-hidden focus-visible:ring-2 focus-visible:ring-v2-focus"
    >
      {scene && (
        <svg
          ref={svg}
          width={scene.width}
          height={scene.height}
          viewBox={`0 0 ${scene.width} ${scene.height}`}
          className="mx-auto block overflow-visible font-v2-sans"
        >
          <Drawing scene={scene} onNavigate={onNavigate} />
        </svg>
      )}
    </div>
  )
}
