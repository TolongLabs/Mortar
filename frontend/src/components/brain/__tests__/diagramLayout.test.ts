/** Hundreds of made-up diagrams of every form: nothing overlaps, spills, clips or comes loose. */
import { describe, expect, it } from 'vitest'
import type { DiagramBlock, DiagramNode } from '@/lib/api'
import { measureText } from '../diagramDrawing'
import { layoutDiagram, overlaps, STATE_WORD, type Box, type Line, type Point, type Scene } from '../diagramLayout'

let seed = 1
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const upTo = (n: number) => Math.floor(random() * n)
const pick = <T>(all: readonly T[]) => all[upTo(all.length)]!
const maybe = <T>(value: () => T) => (random() < 0.4 ? value() : null)

const WORDS = [
  'a',
  'the',
  'buyer',
  'loan',
  'approval',
  'documents',
  'valuation',
  'Sale',
  'WWWWWWWWWWWWWWWWWWWWWWWW',
  '?'
]
/** Words up to a limit of the server's, at times all of it. */
function text(limit: number): string {
  let out = pick(WORDS)
  const length = random() < 0.2 ? limit : 1 + upTo(limit)
  while (out.length < length) out += ` ${pick(WORDS)}`
  return out.slice(0, limit).trim()
}

const node = (id: string, more: Partial<DiagramNode> = {}): DiagramNode => ({
  id,
  label: text(80),
  note: maybe(() => text(72)),
  shape: 'step',
  state: maybe(() => pick(['done', 'current', 'blocked', 'to_come'] as const)),
  lane: null,
  when: null,
  parent: null,
  x: null,
  y: null,
  bookingId: null,
  ...more
})

function block(form: DiagramBlock['form']): DiagramBlock {
  const out: DiagramBlock = {
    kind: 'diagram',
    form,
    title: text(60),
    basis: 'general',
    lanes: [],
    axes: null,
    nodes: [],
    edges: [],
    drawnAt: '2026-12-24T04:00:00.000Z'
  }
  const count = 3 + upTo(form === 'map' ? 16 : form === 'timeline' || form === 'matrix' ? 10 : 12)
  const ids = Array.from({ length: count }, (_, i) => `n${i}`)
  if (form === 'flow' || form === 'lanes') {
    if (form === 'lanes') out.lanes = Array.from({ length: 1 + upTo(5) }, (_, i) => `${i} ${text(20)}`)
    out.nodes = ids.map((id) =>
      node(id, {
        shape: pick(['start', 'step', 'step', 'decision', 'end'] as const),
        lane: form === 'lanes' ? pick(out.lanes) : null
      })
    )
    const join = (from: string, to: string) => {
      if (from !== to && !out.edges.some((e) => e.from === from && e.to === to))
        out.edges.push({ from, to, label: maybe(() => text(24)) })
    }
    // Every step follows an earlier one, then some jumps and loops.
    ids.slice(1).forEach((id, i) => join(ids[random() < 0.7 ? i : upTo(i + 1)]!, id))
    for (let extra = upTo(5); extra; extra--) join(pick(ids), pick(ids))
  } else if (form === 'map') {
    const depth = new Map([['n0', 0]])
    out.nodes = ids.map((id, i) => {
      if (!i) return node(id)
      const parent = pick([...depth].filter(([, d]) => d < 3))[0]
      depth.set(id, depth.get(parent)! + 1)
      return node(id, { parent })
    })
  } else if (form === 'timeline') {
    out.nodes = ids.map((id) => node(id, { when: maybe(() => text(24)) }))
  } else {
    out.axes = { x: [text(24), text(24)], y: [text(24), text(24)] }
    out.nodes = ids.map((id) => node(id, { x: pick(['low', 'high'] as const), y: pick(['low', 'high'] as const) }))
  }
  return out
}

/** Where a line's words start and end across the page. */
function across(line: Line): [number, number] {
  const width = measureText(line.text, line.size, line.weight)
  const start = line.anchor === 'start' ? line.x : line.anchor === 'end' ? line.x - width : line.x - width / 2
  return [start, start + width]
}

const within = (p: Point, b: Box) => p.x >= b.x - 1 && p.x <= b.x + b.w + 1 && p.y >= b.y - 1 && p.y <= b.y + b.h + 1

function problems(data: DiagramBlock, scene: Scene): string[] {
  const found: string[] = []
  const boxes = [...scene.boxes, ...scene.edges.flatMap((e) => (e.label ? [e.label] : []))]
  boxes.forEach((a, i) => {
    if (a.x < -0.5 || a.y < -0.5 || a.x + a.w > scene.width + 0.5 || a.y + a.h > scene.height + 0.5)
      found.push(`outside the canvas: ${a.id ?? a.lines[0]?.text}`)
    for (const b of boxes.slice(i + 1))
      if (overlaps(a, b, -0.5)) found.push(`overlap: ${a.id ?? a.lines[0]?.text} and ${b.id ?? b.lines[0]?.text}`)
    for (const line of a.lines) {
      const spills = line.turned
        ? measureText(line.text, line.size, line.weight) > a.h
        : across(line)[0] < a.x - 0.5 || across(line)[1] > a.x + a.w + 0.5 || line.y > a.y + a.h || line.y < a.y
      if (spills) found.push(`text outside its box: ${line.text}`)
      expect(line.size).toBeGreaterThanOrEqual(12)
    }
  })
  const byId = new Map(scene.boxes.flatMap((b) => (b.id ? [[b.id, b] as const] : [])))
  expect([...byId.keys()].sort()).toEqual(data.nodes.map((n) => n.id).sort())
  for (const edge of scene.edges) {
    if (!within(edge.points[0]!, byId.get(edge.from)!)) found.push(`${edge.from} to ${edge.to} starts loose`)
    if (!within(edge.points[edge.points.length - 1]!, byId.get(edge.to)!))
      found.push(`${edge.from} to ${edge.to} ends loose`)
    if (edge.points.some((p) => p.x < 0 || p.y < 0 || p.x > scene.width || p.y > scene.height))
      found.push(
        `${edge.from} to ${edge.to} leaves the canvas ${scene.width}x${scene.height} ${scene.narrow} ${JSON.stringify(edge.points)}`
      )
  }
  const joins = data.form === 'map' ? data.nodes.length - 1 : data.edges.length
  expect(scene.edges).toHaveLength(joins)
  return found
}

/** Lines of the layouts that route by hand are straight runs, so a run through a third box can be told exactly. */
function crossings(scene: Scene): string[] {
  return scene.edges.flatMap((edge) =>
    edge.points.slice(1).flatMap((b, i) => {
      const a = edge.points[i]!
      return scene.boxes
        .filter((box) => box.id && box.id !== edge.from && box.id !== edge.to)
        .filter(
          (box) =>
            Math.max(a.x, b.x) > box.x + 1 &&
            Math.min(a.x, b.x) < box.x + box.w - 1 &&
            Math.max(a.y, b.y) > box.y + 1 &&
            Math.min(a.y, b.y) < box.y + box.h - 1
        )
        .map((box) => `${edge.from} to ${edge.to} runs through ${box.id}`)
    })
  )
}

const FORMS = ['flow', 'lanes', 'timeline', 'map', 'matrix'] as const

describe('Diagram Layout', () => {
  it.each(FORMS)(
    'keeps every part of a %s apart, inside and joined, at any width',
    (form) => {
      seed = 7
      for (let n = 0; n < 80; n++) {
        const data = block(form)
        for (const width of [296, 640, 960])
          for (const wide of [false, true]) {
            const scene = layoutDiagram(data, width, measureText, wide)
            expect(problems(data, scene), `${form} ${n} at ${width} ${wide}`).toEqual([])
            if (!wide) expect(scene.width, `${form} ${n} at ${width}`).toBeLessThanOrEqual(width)
            // Right angled layouts only: flows side by side and a tree's curves are checked by eye.
            if (form === 'lanes' || (form === 'flow' && scene.narrow))
              expect(crossings(scene), `${form} ${n} at ${width} ${wide}`).toEqual([])
          }
      }
      // 480 layouts: under 2 s on a laptop, over the 5 s default on a slow CI runner.
    },
    30_000
  )

  it('draws lanes as rows with room, and as one column naming each lane without it', () => {
    seed = 3
    const data = block('lanes')
    data.lanes = ['Buyer', 'Bank']
    data.nodes = [node('a', { lane: 'Buyer', label: 'Apply' }), node('b', { lane: 'Bank', label: 'Decide' })]
    data.edges = [{ from: 'a', to: 'b', label: null }]
    const [wide, narrow] = [960, 296].map((width) => layoutDiagram(data, width, measureText))
    const at = (scene: Scene, id: string) => scene.boxes.find((b) => b.id === id)!
    expect(at(wide!, 'b').x).toBeGreaterThan(at(wide!, 'a').x + at(wide!, 'a').w)
    expect(at(wide!, 'b').y).toBeGreaterThan(at(wide!, 'a').y)
    expect(at(narrow!, 'b').x).toBe(at(narrow!, 'a').x)
    expect(at(narrow!, 'a').lines[0]!.text).toBe('Buyer')
  })

  it('says each state in words', () => {
    for (const state of ['done', 'current', 'blocked', 'to_come'] as const) {
      for (const form of FORMS) {
        const data = block(form)
        data.nodes.forEach((n) => (n.state = state))
        const scene = layoutDiagram(data, 640, measureText)
        for (const box of scene.boxes.filter((b) => b.id)) {
          expect(box.lines.map((l) => l.text)).toContain(STATE_WORD[state])
          expect(box.sign).toBeDefined()
        }
      }
    }
  })
})
