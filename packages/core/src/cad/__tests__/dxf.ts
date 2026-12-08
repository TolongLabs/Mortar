/** Test helper: builds a tiny synthetic DXF (made-up data). Not a test file. */
export type Ent =
  | { t: 'LINE'; layer: string; a: [number, number]; b: [number, number] }
  | { t: 'TEXT'; layer: string; at: [number, number]; text: string }
  | { t: 'INSERT'; layer: string; name: string; at: [number, number]; deg: number }
  | { t: 'POLY'; layer: string; pts: [number, number][]; closed: boolean }

export function dxf(ents: Ent[], insunits: number | null = 4): string {
  const g: (string | number)[] = []
  if (insunits !== null) g.push(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, insunits, 0, 'ENDSEC')
  g.push(0, 'SECTION', 2, 'ENTITIES')
  for (const e of ents) {
    if (e.t === 'LINE') g.push(0, 'LINE', 8, e.layer, 10, e.a[0], 20, e.a[1], 11, e.b[0], 21, e.b[1])
    else if (e.t === 'TEXT') g.push(0, 'TEXT', 8, e.layer, 10, e.at[0], 20, e.at[1], 40, 200, 1, e.text)
    else if (e.t === 'INSERT') g.push(0, 'INSERT', 8, e.layer, 2, e.name, 10, e.at[0], 20, e.at[1], 50, e.deg)
    else {
      g.push(0, 'LWPOLYLINE', 8, e.layer, 90, e.pts.length, 70, e.closed ? 1 : 0)
      for (const p of e.pts) g.push(10, p[0], 20, p[1])
    }
  }
  g.push(0, 'ENDSEC', 0, 'EOF')
  return g.join('\n') + '\n'
}

export const line = (layer: string, a: [number, number], b: [number, number]): Ent => ({ t: 'LINE', layer, a, b })
export const text = (layer: string, at: [number, number], t: string): Ent => ({ t: 'TEXT', layer, at, text: t })
export const poly = (layer: string, pts: [number, number][], closed = true): Ent => ({ t: 'POLY', layer, pts, closed })

export const insert = (layer: string, name: string, at: [number, number], deg = 0): Ent => ({
  t: 'INSERT',
  layer,
  name,
  at,
  deg
})

type P = [number, number]
const rect = (x1: number, y1: number, x2: number, y2: number): P[] => [
  [x1, y1],
  [x1, y2],
  [x2, y2],
  [x2, y1]
] // clockwise on purpose

/**
 * One 4000 x 3000 mm room, 150 mm thick walls drawn as four closed solids (clockwise, so the
 * parser must normalise), a door line across the bottom wall, a window line across the right wall,
 * one room outline with its TEXT, one furniture anchor.
 */
export function roomEnts(k = 1): Ent[] {
  const m = (pts: P[]): P[] => pts.map(([x, y]) => [x * k, y * k])
  const l = (a: P, b: P): [P, P] => [
    [a[0] * k, a[1] * k],
    [b[0] * k, b[1] * k]
  ]
  return [
    poly('M-WALL', m(rect(-150, -150, 4150, 0))),
    poly('M-WALL', m(rect(4000, 0, 4150, 3000))),
    poly('M-WALL', m(rect(-150, 3000, 4150, 3150))),
    poly('M-WALL', m(rect(-150, 0, 0, 3000))),
    line('M-DOOR', ...l([1000, -75], [1900, -75])),
    line('M-WINDOW', ...l([4075, 500], [4075, 2000])),
    poly('M-ROOM', m(rect(0, 0, 4000, 3000))),
    text('M-ROOM', [2000 * k, 1500 * k], 'LIVING'),
    insert('M-FURN', 'SOFA', [1000 * k, 1000 * k], 90)
  ]
}
