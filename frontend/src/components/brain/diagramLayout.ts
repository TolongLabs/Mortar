/**
 * Where every part of a diagram goes: a block and the room it has in, boxes, lines and a size out. No React and no
 * DOM, so the caller says how wide a word is.
 */
import { graphlib, layout as dagreLayout } from '@dagrejs/dagre'
import type { DiagramBlock, DiagramNode } from '@/lib/api'

export type Measure = (text: string, size: number, weight: number) => number
export type State = NonNullable<DiagramNode['state']>
export type Point = { x: number; y: number }

export type Line = {
  text: string
  x: number
  /** The baseline. */
  y: number
  size: number
  weight: 400 | 500 | 600
  tone: 'text' | 'secondary' | 'muted' | State
  anchor: 'start' | 'middle' | 'end'
  /** Read from the bottom up, turned about its own point. */
  turned?: true
}

export type Box = {
  /** The node it draws; a piece of free text has none. */
  id?: string
  kind: 'pill' | 'box' | 'decision' | 'entry' | 'text' | 'label'
  x: number
  y: number
  w: number
  h: number
  state: State | null
  bookingId: string | null
  lines: Line[]
  /** The top left of the 12 px state sign. */
  sign?: Point
}

export type Edge = { from: string; to: string; points: Point[]; d: string; head: string | null; label?: Box }
export type Rule = { d: string; strong?: true; dashed?: true }
export type Dot = { x: number; y: number; state: State | null }

export type Scene = {
  width: number
  height: number
  boxes: Box[]
  edges: Edge[]
  rules: Rule[]
  dots: Dot[]
  /** Drawn for too little room to have its full shape, so a wider one would show more. */
  narrow: boolean
}

export const STATE_WORD: Record<State, string> = {
  done: 'Done',
  current: 'In Progress',
  blocked: 'Blocked',
  to_come: 'To Come'
}

const LABEL = { size: 13, weight: 500, leading: 18 } as const
const SMALL = { size: 12, weight: 400, leading: 16 } as const
type Type = typeof LABEL | typeof SMALL

/** Room kept beside every line, for a font a little wider than the one measured. */
const SLACK = 2

export function wrap(text: string, max: number, { size, weight }: Type, measure: Measure): string[] {
  const fits = (s: string) => measure(s, size, weight) <= max - SLACK
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word
    if (fits(joined)) {
      line = joined
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const letter of word) {
      if (line && !fits(line + letter)) {
        lines.push(line)
        line = ''
      }
      line += letter
    }
  }
  if (line) lines.push(line)
  return lines
}

type Block = { text: string; type: Type; tone: Line['tone'] }

/** Lines stacked from `top`, and the height they took. */
function stack(blocks: Block[], x: number, top: number, max: number, anchor: Line['anchor'], measure: Measure) {
  const lines: Line[] = []
  let y = top
  for (const { text, type, tone } of blocks) {
    for (const part of wrap(text, max, type, measure)) {
      lines.push({ text: part, x, y: y + type.leading - 5, size: type.size, weight: type.weight, tone, anchor })
      y += type.leading
    }
  }
  return { lines, height: y - top }
}

const widest = (lines: Line[], measure: Measure) =>
  Math.ceil(Math.max(0, ...lines.map((l) => measure(l.text, l.size, l.weight)))) + SLACK

/** A node's words in a box `w` wide. The box is at the origin until `put` moves it. */
function card(
  node: DiagramNode,
  w: number,
  measure: Measure,
  options: { kind?: Box['kind']; lane?: boolean; align?: 'middle' | 'start'; padX?: number; padY?: number } = {}
): Box {
  const kind =
    options.kind ?? (node.shape === 'decision' ? 'decision' : node.shape === 'step' ? 'box' : ('pill' as const))
  const align = options.align ?? 'middle'
  const padX = options.padX ?? (kind === 'box' ? 12 : 18)
  const padY = options.padY ?? 10
  const inner = w - padX * 2
  const x = align === 'middle' ? w / 2 : padX
  const words: Block[] = []
  if (options.lane && node.lane) words.push({ text: node.lane, type: SMALL, tone: 'muted' })
  words.push({ text: node.label, type: LABEL, tone: 'text' })
  if (node.note) words.push({ text: node.note, type: SMALL, tone: 'secondary' })
  const { lines, height } = stack(words, x, padY, inner, align, measure)
  let h = height + padY * 2
  let sign: Point | undefined
  if (node.state) {
    const word = STATE_WORD[node.state]
    const wordWidth = measure(word, SMALL.size, 500)
    const left = align === 'middle' ? (w - wordWidth - 17) / 2 : padX
    const top = h - padY + 4
    sign = { x: left, y: top + 2 }
    lines.push({
      text: word,
      x: left + 17,
      y: top + 12,
      size: 12,
      weight: 500,
      tone: node.state,
      anchor: 'start'
    })
    h += 20
  }
  return { id: node.id, kind, x: 0, y: 0, w, h, state: node.state, bookingId: node.bookingId, lines, sign }
}

function put(box: Box, x: number, y: number): Box {
  box.x += x
  box.y += y
  for (const line of box.lines) {
    line.x += x
    line.y += y
  }
  if (box.sign) box.sign = { x: box.sign.x + x, y: box.sign.y + y }
  return box
}

/** Words with no outline of their own: a lane's name, an axis end, a date. */
function words(
  blocks: Block[],
  x: number,
  y: number,
  w: number,
  anchor: Line['anchor'],
  measure: Measure,
  kind: 'text' | 'label' = 'text'
): Box {
  const at = anchor === 'start' ? x : anchor === 'end' ? x + w : x + w / 2
  const { lines, height } = stack(blocks, at, y, w, anchor, measure)
  return { kind, x, y, w, h: height, state: null, bookingId: null, lines }
}

/** The words on a line, over their own gap in it. */
function edgeLabel(text: string, max: number, measure: Measure): Box {
  const block: Block = { text, type: SMALL, tone: 'secondary' }
  const { lines } = stack([block], 0, 0, max, 'middle', measure)
  return words([block], 0, 0, widest(lines, measure) + 8, 'middle', measure, 'label')
}

const f = (n: number) => Math.round(n * 10) / 10

/** A polyline with its corners eased. */
function rounded(points: Point[], radius = 8): string {
  let d = `M${f(points[0]!.x)} ${f(points[0]!.y)}`
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]!]
    const into = Math.hypot(b.x - a.x, b.y - a.y)
    const out = Math.hypot(c.x - b.x, c.y - b.y)
    const r = Math.min(radius, into / 2, out / 2)
    if (!r) continue
    d += `L${f(b.x - ((b.x - a.x) / into) * r)} ${f(b.y - ((b.y - a.y) / into) * r)}`
    d += `Q${f(b.x)} ${f(b.y)} ${f(b.x + ((c.x - b.x) / out) * r)} ${f(b.y + ((c.y - b.y) / out) * r)}`
  }
  const end = points[points.length - 1]!
  return `${d}L${f(end.x)} ${f(end.y)}`
}

/** A small solid arrow whose tip is at `to`. */
function arrow(from: Point, to: Point): string {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  const [ux, uy] = [(to.x - from.x) / length, (to.y - from.y) / length]
  const [bx, by] = [to.x - ux * 7, to.y - uy * 7]
  return `M${f(to.x)} ${f(to.y)}L${f(bx - uy * 4)} ${f(by + ux * 4)}L${f(bx + uy * 4)} ${f(by - ux * 4)}Z`
}

/** Right angled lines, without the points that add nothing. */
function elbow(from: string, to: string, points: Point[], label?: Box): Edge {
  const kept = points.filter((p, i) => !i || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y)
  return {
    from,
    to,
    points: kept,
    d: rounded(kept),
    head: arrow(kept[kept.length - 2]!, kept[kept.length - 1]!),
    label
  }
}

export const overlaps = (a: Box, b: Box, gap = 0) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap

/**
 * The order the steps are read in, following each one's first way out first, and which arrows go back to an earlier
 * step.
 */
export function walk(block: DiagramBlock) {
  const out = new Map(block.nodes.map((n) => [n.id, block.edges.filter((e) => e.from === n.id)]))
  const entered = new Set(block.edges.map((e) => e.to))
  const seen = new Set<string>()
  const open = new Set<string>()
  const back = new Set<DiagramBlock['edges'][number]>()
  const order: string[] = []
  const visit = (id: string) => {
    seen.add(id)
    open.add(id)
    for (const edge of [...out.get(id)!].reverse()) {
      if (open.has(edge.to)) back.add(edge)
      else if (!seen.has(edge.to)) visit(edge.to)
    }
    open.delete(id)
    order.unshift(id)
  }
  // Where the drawing starts, then anything a loop keeps from having a start of its own.
  const starts = block.nodes.filter((n) => !entered.has(n.id))
  const roots = [...starts, ...block.nodes.filter((n) => entered.has(n.id))]
  for (const { id } of [...roots].reverse().filter((n) => starts.includes(n))) if (!seen.has(id)) visit(id)
  for (const { id } of roots) if (!seen.has(id)) visit(id)
  return { order, back }
}

/**
 * One column, top to bottom. The next step is straight down; a jump ahead runs down the right side and a loop back
 * up the left, so no line crosses a box and it fits any width.
 */
function column(block: DiagramBlock, width: number, measure: Measure, narrow: boolean): Scene {
  const { order } = walk(block)
  const index = new Map(order.map((id, i) => [id, i]))
  const nodes = order.map((id) => block.nodes.find((n) => n.id === id)!)
  const side = (e: DiagramBlock['edges'][number]) => {
    const step = index.get(e.to)! - index.get(e.from)!
    return step === 1 ? 0 : step > 0 ? 1 : -1
  }
  const span = (e: DiagramBlock['edges'][number]) => Math.abs(index.get(e.to)! - index.get(e.from)!)
  // The shortest jump runs nearest the boxes.
  const lanes = (which: number) => block.edges.filter((e) => side(e) === which).sort((a, b) => span(a) - span(b))
  const [rights, lefts] = [lanes(1), lanes(-1)]
  const gutter = (count: number) => (count ? 10 + Math.min(count, 5) * 7 : 0)
  const [gl, gr] = [gutter(lefts.length), gutter(rights.length)]
  const w = Math.min(360, width - gl - gr - 4)
  const x = gl + (width - gl - gr - w) / 2
  const cx = x + w / 2

  const boxes = nodes.map((n) => card(n, w, measure, { lane: block.form === 'lanes' }))
  type Leg = { edge: DiagramBlock['edges'][number]; side: number; row: number; startX: number; label?: Box }
  const legs: Leg[] = []
  const straight = new Map<number, Box>()
  let y = 4
  boxes.forEach((box, i) => {
    put(box, x, y)
    y += box.h
    const out = block.edges.filter((e) => e.from === box.id)
    const jumps = out.filter((e) => side(e))
    let gap = i === boxes.length - 1 ? 0 : 14
    jumps.forEach((edge, k) => {
      const way = side(edge)
      const startX = cx + way * (14 + (jumps.length - 1 - k) * 10)
      const label = edge.label ? edgeLabel(edge.label, w / 2 - 26 - (jumps.length - 1 - k) * 10, measure) : undefined
      const h = Math.max(label?.h ?? 0, 10)
      const row = y + 6 + gap - (i === boxes.length - 1 ? 0 : 8) + h / 2
      if (label) put(label, way > 0 ? startX + 8 : startX - 8 - label.w, row - label.h / 2)
      legs.push({ edge, side: way, row, startX, label })
      gap += h + 6
    })
    const next = out.find((e) => !side(e))
    if (next?.label) {
      const label = edgeLabel(next.label, w - 16, measure)
      straight.set(i, put(label, cx - label.w / 2, y + Math.max(gap - 6, 6)))
      gap = Math.max(gap - 6, 6) + label.h + 14
    } else if (i < boxes.length - 1) gap = Math.max(gap + 8, 24)
    else if (jumps.length) gap += 6
    y += gap
  })

  const entries = new Map<string, number>()
  const edges = block.edges.map((edge): Edge => {
    const a = boxes[index.get(edge.from)!]!
    const b = boxes[index.get(edge.to)!]!
    const way = side(edge)
    if (!way)
      return elbow(
        edge.from,
        edge.to,
        [
          { x: cx, y: a.y + a.h },
          { x: cx, y: b.y }
        ],
        straight.get(index.get(edge.from)!)
      )
    const leg = legs.find((l) => l.edge === edge)!
    const lane = (way > 0 ? rights : lefts).indexOf(edge)
    const laneX = cx + way * (w / 2 + 10 + (lane % 5) * 7)
    const nth = entries.get(`${edge.to}:${way}`) ?? 0
    entries.set(`${edge.to}:${way}`, nth + 1)
    const dy = [0, -7, 7][nth % 3]!
    return elbow(
      edge.from,
      edge.to,
      [
        { x: leg.startX, y: a.y + a.h },
        { x: leg.startX, y: leg.row },
        { x: laneX, y: leg.row },
        { x: laneX, y: b.y + b.h / 2 + dy },
        { x: cx + way * (w / 2 - inset(b, dy)), y: b.y + b.h / 2 + dy }
      ],
      leg.label
    )
  })
  return { width, height: y + 4, boxes, edges, rules: [], dots: [], narrow }
}

/** How far a box's side is from its own width, `dy` off its middle. */
function inset(box: Box, dy: number): number {
  if (box.kind === 'decision') return (HEX * Math.abs(dy)) / (box.h / 2)
  if (box.kind !== 'pill') return 0
  const r = Math.min(box.h / 2, PILL)
  const off = Math.max(0, Math.abs(dy) - (box.h / 2 - r))
  return r - Math.sqrt(r * r - off * off)
}

export const HEX = 14
export const PILL = 22

/** Top to bottom with branches side by side, placed by dagre. Null when that is wider than the room. */
function branches(block: DiagramBlock, width: number, measure: Measure, nodeWidth: number): Scene | null {
  const graph = new graphlib.Graph({ multigraph: true })
  graph.setGraph({ rankdir: 'TB', nodesep: 24, edgesep: 20, ranksep: 40, marginx: 4, marginy: 4 })
  graph.setDefaultEdgeLabel(() => ({}))
  const boxes = block.nodes.map((n) => card(n, nodeWidth, measure))
  for (const box of boxes) graph.setNode(box.id!, { width: box.w, height: box.h })
  const labels = block.edges.map((e) => (e.label ? edgeLabel(e.label, 120, measure) : undefined))
  const { back } = walk(block)
  block.edges.forEach((e, i) => {
    const size = labels[i] ? { width: labels[i]!.w, height: labels[i]!.h, labelpos: 'c' } : {}
    // A loop is handed over turned round, so dagre ranks by the steps that go ahead.
    const [from, to] = back.has(e) ? [e.to, e.from] : [e.from, e.to]
    graph.setEdge(from, to, { ...size }, String(i))
  })
  dagreLayout(graph)
  // Measured from everything placed: a long line's way round can lie outside the size dagre reports.
  const spans = [
    ...boxes.map((b) => [(graph.node(b.id!) as Point).x, b.w / 2] as const),
    ...graph.edges().flatMap((id) => {
      const placed = graph.edge(id) as { points: Point[]; x?: number; width?: number }
      const along = placed.points.map((p) => [p.x, 4] as const)
      return placed.x === undefined ? along : [...along, [placed.x, placed.width! / 2] as const]
    })
  ]
  const low = Math.min(...spans.map(([x, half]) => x - half))
  const used = Math.max(...spans.map(([x, half]) => x + half)) - low
  if (used + 8 > width) return null
  const full = Number.isFinite(width) ? width : used + 8
  const shift = (full - used) / 2 - low
  for (const box of boxes) {
    const at = graph.node(box.id!) as Point
    put(box, at.x - box.w / 2 + shift, at.y - box.h / 2)
  }
  const byId = new Map(boxes.map((b) => [b.id!, b]))
  const ports = new Map<string, number[]>()
  const edges = block.edges.map((e, i): Edge => {
    const turned = back.has(e)
    const [from, to] = turned ? [e.to, e.from] : [e.from, e.to]
    const placed = graph.edge(from, to, String(i)) as { points: Point[]; x?: number; y?: number }
    const [top, bottom] = [byId.get(from)!, byId.get(to)!]
    // Two boxes with nothing level between them need none of dagre's points on the way, which only bend the line.
    const next = !labels[i] && !boxes.some((b) => b.y + b.h > top.y + top.h && b.y < bottom.y)
    const middle = next ? [] : placed.points.slice(1, -1).map((p) => ({ x: p.x + shift, y: p.y }))
    // Where a line meets a box, on the flat of its top or bottom. A second one there stands clear of the first.
    const port = (box: Box, toward: number, key: string) => {
      const room = Math.max(0, box.w / 2 - (box.kind === 'box' ? 16 : PILL))
      const mid = box.x + box.w / 2
      const taken = ports.get(key) ?? []
      let x = Math.min(mid + room, Math.max(mid - room, toward))
      while (taken.some((other) => Math.abs(other - x) < 12) && x + 12 <= mid + room) x += 12
      ports.set(key, [...taken, x])
      return x
    }
    // Boxes one above the other are joined straight where their flats share any width.
    const centre = (box: Box) => box.x + box.w / 2
    const shared = (centre(top) + centre(bottom)) / 2
    const start = port(top, middle[0]?.x ?? shared, `${from}:bottom`)
    const down = [
      { x: start, y: top.y + top.h },
      ...middle,
      { x: port(bottom, middle[middle.length - 1]?.x ?? start, `${to}:top`), y: bottom.y }
    ]
    const points = turned ? [...down].reverse() : down
    let d = `M${f(points[0]!.x)} ${f(points[0]!.y)}`
    for (let k = 1; k < points.length; k++) {
      const [a, b] = [points[k - 1]!, points[k]!]
      const my = f((a.y + b.y) / 2)
      d += `C${f(a.x)} ${my} ${f(b.x)} ${my} ${f(b.x)} ${f(b.y)}`
    }
    const end = points[points.length - 1]!
    const label = labels[i]
    if (label) put(label, placed.x! + shift - label.w / 2, placed.y! - label.h / 2)
    return { from: e.from, to: e.to, points, d, head: arrow({ x: end.x, y: end.y + (turned ? 10 : -10) }, end), label }
  })
  return { width: full, height: graph.graph().height!, boxes, edges, rules: [], dots: [], narrow: false }
}

function flow(block: DiagramBlock, width: number, measure: Measure, wide: boolean): Scene {
  for (const nodeWidth of [208, 176]) {
    const scene = branches(block, width, measure, nodeWidth)
    if (scene) return scene
  }
  // The larger view would sooner scroll than lose its branches.
  if (wide) return branches(block, Infinity, measure, 176)!
  return column(block, width, measure, true)
}

/** A free place on a line for its words: the middle of its longest run first, then outwards. */
function seat(label: Box, points: Point[], taken: Box[], width: number, height: number): boolean {
  const runs = points.slice(1).map((b, i) => [points[i]!, b] as const)
  const long = ([a, b]: readonly [Point, Point]) => Math.hypot(b.x - a.x, b.y - a.y)
  for (const [a, b] of runs.sort((one, other) => long(other) - long(one))) {
    const steps = Math.ceil(long([a, b]) / 4)
    for (let s = 0; s < steps - 1; s++) {
      const t = (Math.floor(steps / 2) + (s % 2 ? -1 : 1) * Math.ceil(s / 2)) / steps
      const x = a.x + (b.x - a.x) * t - label.w / 2
      const y = a.y + (b.y - a.y) * t - label.h / 2
      const here = { ...label, x, y }
      if (x < 0 || x + label.w > width || y < 0 || y + label.h > height || taken.some((box) => overlaps(here, box, 3)))
        continue
      put(label, x - label.x, y - label.y)
      return true
    }
  }
  return false
}

/** A row for each lane, steps left to right. Null when they cannot all have room. */
function rows(block: DiagramBlock, width: number, measure: Measure, wide: boolean): Scene | null {
  const { order, back } = walk(block)
  const rank = new Map<string, number>(order.map((id) => [id, 0]))
  for (const id of order)
    for (const e of block.edges)
      if (e.from === id && !back.has(e)) rank.set(e.to, Math.max(rank.get(e.to)!, rank.get(id)! + 1))
  const columns = Math.max(...rank.values()) + 1
  const named = (w: number) =>
    block.lanes.map((lane) => words([{ text: lane, type: LABEL, tone: 'text' }], 0, 0, w, 'start', measure))
  const nameColumn = Math.min(92, Math.max(...named(92).map((n) => widest(n.lines, measure))))
  const names = named(nameColumn)
  const nameW = nameColumn + 12

  // The space after each column holds the words of the lines that leave it.
  const labels = block.edges.map((e) => (e.label ? edgeLabel(e.label, 76, measure) : undefined))
  const gaps = Array.from({ length: columns }, (_, c) =>
    Math.max(20, ...block.edges.map((e, i) => (rank.get(e.from) === c && labels[i] ? labels[i]!.w + 14 : 0)))
  )
  gaps[columns - 1] = block.edges.some((e, i) => rank.get(e.from) === columns - 1 && labels[i])
    ? gaps[columns - 1]!
    : 12
  const left = nameW + 18
  const free = (width - left - gaps.reduce((a, b) => a + b, 0)) / columns
  // No narrower than its widest state word, which does not wrap, or its longest word, which should not split.
  const needs = (n: DiagramNode) => {
    const points = n.shape === 'decision' ? 10 : 0
    const state = n.state ? measure(STATE_WORD[n.state], SMALL.size, 500) + 21 + points : 0
    const word = Math.max(...n.label.split(' ').map((w) => measure(w, LABEL.size, LABEL.weight))) + 16 + points / 2
    return Math.ceil(Math.max(state, Math.min(word, 130)))
  }
  const least = Math.max(86, ...block.nodes.map(needs))
  if (free < least && !wide) return null
  const w = Math.min(176, Math.max(free, wide ? Math.max(96, least) : least))
  const colX = gaps.reduce<number[]>((xs, gap, i) => (i ? [...xs, xs[i - 1]! + w + gaps[i - 1]!] : [left]), [])
  const end = colX[columns - 1]! + w + gaps[columns - 1]!
  // A hair over from adding fractions is not a scroll.
  const total = end > width + 1 ? end : width

  const boxes: Box[] = []
  const rules: Rule[] = []
  const rowOf = new Map<string, { top: number; bottom: number; last: boolean }>()
  let y = 0
  block.lanes.forEach((lane, l) => {
    const cells = Array.from({ length: columns }, (_, c) =>
      order
        .filter((id) => rank.get(id) === c && block.nodes.find((n) => n.id === id)!.lane === lane)
        .map((id) =>
          card(
            block.nodes.find((n) => n.id === id)!,
            w,
            measure,
            { padX: block.nodes.find((n) => n.id === id)!.shape === 'decision' ? 10 : 8 }
          )
        )
    )
    const tall = (cell: Box[]) => cell.reduce((sum, b) => sum + b.h + 16, -16)
    const inner = Math.max(36, names[l]!.h, ...cells.map(tall))
    const h = inner + 44
    cells.forEach((cell, c) => {
      let at = y + 22 + (inner - tall(cell)) / 2
      cell.forEach((box, i) => {
        boxes.push(put(box, colX[c]!, at))
        rowOf.set(box.id!, { top: y, bottom: y + h, last: i === cell.length - 1 })
        at += box.h + 16
      })
    })
    put(names[l]!, 0, y + (h - names[l]!.h) / 2)
    if (l) rules.push({ d: `M0 ${y}H${total}` })
    y += h
  })

  const byId = new Map(boxes.map((b) => [b.id!, b]))
  const edges = block.edges.map((e, i): Edge => {
    const [a, b] = [byId.get(e.from)!, byId.get(e.to)!]
    const [ra, rb] = [rowOf.get(e.from)!, rowOf.get(e.to)!]
    const [ca, cb] = [rank.get(e.from)!, rank.get(e.to)!]
    const nudge = ((i % 3) - 1) * 4
    const after = (c: number) => colX[c]! + w + gaps[c]! / 2
    const before = (c: number) => (c ? after(c - 1) : nameW + 6)
    const [ay, by] = [a.y + a.h / 2, b.y + b.h / 2]
    let points: Point[]
    if (cb === ca + 1) {
      const x = after(ca) + (ay === by ? 0 : nudge)
      points = [
        { x: a.x + a.w, y: ay },
        { x, y: ay },
        { x, y: by },
        { x: b.x, y: by }
      ]
    } else if (cb > ca) {
      const channel = (ay <= by ? rb.top + 11 : rb.bottom - 11) + nudge
      points = [
        { x: a.x + a.w, y: ay },
        { x: after(ca) + nudge, y: ay },
        { x: after(ca) + nudge, y: channel },
        { x: before(cb) + nudge, y: channel },
        { x: before(cb) + nudge, y: by },
        { x: b.x, y: by }
      ]
    } else {
      // Back to an earlier step: out under the row, along, and up into it from below.
      const out: Point[] = ra.last
        ? [
            { x: a.x + a.w / 2, y: a.y + a.h },
            { x: a.x + a.w / 2, y: ra.bottom - 11 + nudge }
          ]
        : [
            { x: a.x, y: ay },
            { x: before(ca) + nudge, y: ay },
            { x: before(ca) + nudge, y: ra.bottom - 11 + nudge }
          ]
      const from = out[out.length - 1]!
      const into: Point[] = rb.last
        ? [
            { x: b.x + b.w / 2, y: rb.bottom - 11 + nudge },
            { x: b.x + b.w / 2, y: b.y + b.h }
          ]
        : [
            { x: before(cb) + nudge, y: rb.bottom - 11 + nudge },
            { x: before(cb) + nudge, y: by + 8 },
            { x: b.x, y: by + 8 }
          ]
      const beside = after(cb) + gaps[cb]! / 4 + nudge / 2
      const across =
        ra.bottom === rb.bottom
          ? []
          : [
              // Beside the arrows that come forward through the same space, not on them.
              { x: beside, y: from.y },
              { x: beside, y: into[0]!.y }
            ]
      points = [...out, ...across, ...into]
    }
    return elbow(e.from, e.to, points, labels[i])
  })
  const taken = [...boxes, ...names]
  for (const edge of edges) {
    if (!edge.label) continue
    if (!seat(edge.label, edge.points, taken, total, y)) return null
    taken.push(edge.label)
  }
  return { width: total, height: y, boxes: [...boxes, ...names], edges, rules, dots: [], narrow: false }
}

function lanes(block: DiagramBlock, width: number, measure: Measure, wide: boolean): Scene {
  return (width >= 520 ? rows(block, width, measure, wide) : null) ?? column(block, width, measure, true)
}

function timeline(block: DiagramBlock, width: number, measure: Measure): Scene {
  const beside = width >= 480
  const whenW = beside ? 104 : 0
  const inner = Math.min(width, 640)
  const offset = (width - inner) / 2
  const spine = offset + (beside ? whenW + 20 : 9)
  const x = spine + 18
  const boxes: Box[] = []
  const dots: Dot[] = []
  let y = 4
  for (const node of block.nodes) {
    let top = y
    if (node.when && !beside) {
      const when = words([{ text: node.when, type: SMALL, tone: 'muted' }], x, y, offset + inner - x, 'start', measure)
      boxes.push(when)
      top += when.h
    }
    const entry = put(
      card(node, offset + inner - x + 4, measure, { kind: 'entry', align: 'start', padX: 4, padY: 1 }),
      x - 4,
      top
    )
    boxes.push(entry)
    const middle = entry.y + 1 + LABEL.leading / 2
    dots.push({ x: spine, y: beside || !node.when ? middle : y + SMALL.leading / 2, state: node.state })
    let bottom = entry.y + entry.h
    if (node.when && beside) {
      const when = words(
        [{ text: node.when, type: SMALL, tone: 'muted' }],
        offset,
        middle - SMALL.leading / 2,
        whenW,
        'end',
        measure
      )
      boxes.push(when)
      bottom = Math.max(bottom, when.y + when.h)
    }
    y = bottom + 18
  }
  const rules = dots
    .slice(1)
    .map((dot, i) => ({ d: `M${f(spine)} ${f(dots[i]!.y + 9)}V${f(dot.y - 9)}`, strong: true as const }))
  return { width, height: y - 12, boxes, edges: [], rules, dots, narrow: false }
}

function map(block: DiagramBlock, width: number, measure: Measure, wide: boolean): Scene {
  const root = block.nodes.find((n) => !n.parent)!
  const children = (id: string) => block.nodes.filter((n) => n.parent === id)
  const depthOf = (n: DiagramNode): number => (n.parent ? 1 + depthOf(block.nodes.find((p) => p.id === n.parent)!) : 0)
  const levels = Math.max(...block.nodes.map(depthOf)) + 1
  const gap = 28
  const free = (width - 4 - gap * (levels - 1)) / levels
  const tree = free >= 124 || wide
  const boxes: Box[] = []
  const edges: Edge[] = []
  const rules: Rule[] = []

  if (tree) {
    const w = Math.min(200, Math.max(free, 132))
    const used = w * levels + gap * (levels - 1)
    const total = Math.max(width, used + 4)
    const left = (total - used) / 2
    const cards = new Map(
      block.nodes.map((n) => [
        n.id,
        card(n, w, measure, { kind: n.parent ? 'box' : 'pill', align: 'start', padX: n.parent ? 10 : 14, padY: 8 })
      ])
    )
    const heights = new Map<string, number>()
    const height = (id: string): number => {
      const kids = children(id)
      const under = kids.reduce((sum, k) => sum + height(k.id) + 10, -10)
      const h = Math.max(cards.get(id)!.h, under)
      heights.set(id, h)
      return h
    }
    const place = (id: string, level: number, top: number) => {
      const box = put(cards.get(id)!, left + level * (w + gap), top + (heights.get(id)! - cards.get(id)!.h) / 2)
      boxes.push(box)
      const kids = children(id)
      let at = top + (heights.get(id)! - kids.reduce((sum, k) => sum + heights.get(k.id)! + 10, -10)) / 2
      for (const kid of kids) {
        place(kid.id, level + 1, at)
        at += heights.get(kid.id)! + 10
        const to = cards.get(kid.id)!
        const a = { x: box.x + box.w, y: box.y + box.h / 2 }
        const b = { x: to.x, y: to.y + to.h / 2 }
        const mx = f((a.x + b.x) / 2)
        const d = `M${f(a.x)} ${f(a.y)}C${mx} ${f(a.y)} ${mx} ${f(b.y)} ${f(b.x)} ${f(b.y)}`
        edges.push({ from: id, to: kid.id, points: [a, b], d, head: null })
      }
    }
    const h = height(root.id)
    place(root.id, 0, 4)
    return { width: total, height: h + 8, boxes, edges, rules, dots: [], narrow: false }
  }

  const indent = 20
  let y = 4
  const place = (node: DiagramNode, level: number, parent?: Box) => {
    const x = 2 + level * indent
    const box = put(
      card(node, width - x - 2, measure, {
        kind: parent ? 'box' : 'pill',
        align: 'start',
        padX: parent ? 10 : 14,
        padY: 8
      }),
      x,
      y
    )
    boxes.push(box)
    y += box.h + 8
    if (parent) {
      const trunk = parent.x + 9
      const points = [
        { x: trunk, y: parent.y + parent.h },
        { x: trunk, y: box.y + box.h / 2 },
        { x: box.x, y: box.y + box.h / 2 }
      ]
      edges.push({ from: parent.id!, to: box.id!, points, d: rounded(points, 6), head: null })
    }
    for (const kid of children(node.id)) place(kid, level + 1, box)
  }
  place(root, 0)
  return { width, height: y - 4, boxes, edges, rules, dots: [], narrow: true }
}

/** Four quadrants with the low ends at the bottom left, and the items stacked in theirs. */
function matrix(block: DiagramBlock, width: number, measure: Measure): Scene {
  const strip = 22
  const side = Math.min(width - strip - 2, 560)
  const left = (width - side - strip) / 2 + strip
  const half = side / 2
  const chips = new Map(
    block.nodes.map((n) => [n.id, card(n, half - 16, measure, { kind: 'box', align: 'start', padX: 8, padY: 6 })])
  )
  const cell = (x: 'low' | 'high', y: 'low' | 'high') => block.nodes.filter((n) => n.x === x && n.y === y)
  const tall = (nodes: DiagramNode[]) => nodes.reduce((sum, n) => sum + chips.get(n.id)!.h + 6, 10)
  const ys = block.axes!.y
  const xs = block.axes!.x
  // Both rows are as tall as each other, and tall enough for the longer word up the side.
  const least = Math.max(
    Math.min(half * 0.75, 200),
    ...ys.map((word) => measure(word, SMALL.size, SMALL.weight) + SLACK + 12)
  )
  const rowH = Math.max(
    least,
    ...(['low', 'high'] as const).flatMap((y) => [tall(cell('low', y)), tall(cell('high', y))])
  )
  const boxes: Box[] = []
  ;(['high', 'low'] as const).forEach((y, row) => {
    ;(['low', 'high'] as const).forEach((x, col) => {
      let at = row * rowH + 8
      for (const node of cell(x, y)) {
        const chip = put(chips.get(node.id)!, left + col * half + 8, at)
        boxes.push(chip)
        at += chip.h + 6
      }
    })
  })
  const bottom = rowH * 2
  ys.forEach((word, i) => {
    const long = Math.ceil(measure(word, SMALL.size, SMALL.weight)) + SLACK
    const top = i ? 0 : bottom - long
    boxes.push({
      kind: 'text',
      x: left - strip,
      y: top,
      w: SMALL.leading,
      h: long,
      state: null,
      bookingId: null,
      lines: [
        {
          text: word,
          x: left - strip + 12,
          y: top + long / 2,
          size: SMALL.size,
          weight: SMALL.weight,
          tone: 'muted',
          anchor: 'middle',
          turned: true
        }
      ]
    })
  })
  const ends = xs.map((word, i) =>
    words([{ text: word, type: SMALL, tone: 'muted' }], left + i * half, bottom + 6, half, i ? 'end' : 'start', measure)
  )
  boxes.push(...ends)
  const rules: Rule[] = [
    { d: `M${left} 0.5H${left + side}V${bottom}H${left}Z`, strong: true },
    { d: `M${left + half} 0.5V${bottom}` },
    { d: `M${left} ${rowH}H${left + side}` }
  ]
  const height = bottom + 6 + Math.max(...ends.map((e) => e.h))
  return { width, height, boxes, edges: [], rules, dots: [], narrow: false }
}

/** `wide` is the larger view, which may scroll rather than give up the form's full shape. */
export function layoutDiagram(block: DiagramBlock, width: number, measure: Measure, wide = false): Scene {
  if (block.form === 'flow') return flow(block, width, measure, wide)
  if (block.form === 'lanes') return lanes(block, width, measure, wide)
  if (block.form === 'map') return map(block, width, measure, wide)
  return block.form === 'timeline' ? timeline(block, width, measure) : matrix(block, width, measure)
}
