/**
 * POST /api/assistant/analyse: a free-text question about our sales and the
 * nearby projects. The model only picks the arguments for `count_sales` and
 * writes one takeaway sentence. The table and the chart are built here from
 * the tool's own rows, so no figure on screen is model text.
 */
import type { StaffProfile } from '@mortar/core'
import { scopeSnapshot } from '@mortar/core'
import type { Database } from '../../db/index'
import { maskForAi } from '../documents/mask'
import { body, error, json } from '../util'
import { clientIp, RateLimiter } from './guardrails'
import { ASSISTANT_TIMEOUT_MS, callModel, isAbort, modelErrorResponse, modelTarget, type AiSettings } from './model'
import { countSales, SALES_GROUPS, type SalesGroup, type SalesRow } from './tools'

const MAX_QUESTION = 300
const MAX_TAKEAWAY = 400
const PLACEHOLDER = /\[[A-Z]+_\d+\]/g
const COULD_NOT = 'Mortar AI could not answer that one. Try asking it another way.'

/** The model's JSON, or null when any part of it is missing or the wrong kind. */
function parseReply(text: string): { groupBy: SalesGroup[]; withinKm?: number; takeaway: string } | null {
  try {
    const v = JSON.parse(text) as Record<string, unknown>
    const groupBy = v.groupBy
    if (!Array.isArray(groupBy) || groupBy.length === 0 || !groupBy.every((g) => SALES_GROUPS.includes(g))) return null
    if (v.withinKm === null) v.withinKm = undefined // null means no distance asked
    if (v.withinKm !== undefined && (typeof v.withinKm !== 'number' || !(v.withinKm > 0))) return null
    const takeaway = v.takeaway
    if (typeof takeaway !== 'string' || takeaway.length === 0 || takeaway.length > MAX_TAKEAWAY) return null
    return { groupBy: groupBy as SalesGroup[], withinKm: v.withinKm as number | undefined, takeaway }
  } catch {
    return null
  }
}

export interface Analysis {
  takeaway: string
  table: { columns: string[]; rows: (string | number)[][] }
  chart: { label: string; value: number }[]
  dataUsed: string
  sample: boolean
  source: 'ai'
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)
const km = (value: number | null) => `${value ?? 0} km`

/** The table and chart for a set of rows, from the rows alone. */
export function shapeAnalysis(rows: SalesRow[], groups: ReadonlySet<SalesGroup>) {
  if (groups.has('unit_type')) {
    const split = groups.has('bumiputera')
    const label = (r: SalesRow) =>
      split ? `${r.unitType}, ${r.bumiputera ? 'Bumiputera' : 'not Bumiputera'}` : (r.unitType ?? '')
    return {
      table: {
        columns: split ? ['Unit type', 'Bumiputera', 'Units sold'] : ['Unit type', 'Units sold'],
        rows: rows.map((r) =>
          split ? [r.unitType ?? '', r.bumiputera ? 'Yes' : 'No', r.sold] : [r.unitType ?? '', r.sold]
        )
      },
      chart: rows.map((r) => ({ label: label(r), value: r.sold }))
    }
  }
  if (groups.has('bumiputera')) {
    const yes = rows.filter((r) => r.bumiputera)
    const tableRows = yes.map((r) => [r.project, km(r.distanceKm), r.sold, r.total, `${pct(r.sold, r.total)}%`])
    return {
      table: {
        columns: ['Project', 'Distance', 'Bumiputera units sold', 'All units sold', 'Bumiputera share'],
        rows: tableRows
      },
      chart: yes.map((r) => ({ label: r.project, value: pct(r.sold, r.total) }))
    }
  }
  return {
    table: {
      columns: ['Project', 'Distance', 'Units sold'],
      rows: rows.map((r) => [r.project, km(r.distanceKm), r.sold])
    },
    chart: rows.map((r) => ({ label: r.project, value: r.sold }))
  }
}

/** One line of counts, for rows that hold no single "ours versus nearby" figure. */
const countSummary = (rows: SalesRow[]) =>
  `${rows.reduce((total, r) => total + r.sold, 0)} units counted across ${rows.length} rows, from our bookings and the nearby projects.`

/**
 * A plain sentence built from the rows alone, the same for the same rows: our
 * project's figure first, then the nearby average and the highest nearby project.
 */
export function plainTakeaway(rows: SalesRow[], groups: ReadonlySet<SalesGroup>): string {
  if (groups.has('unit_type')) {
    // Sum the halves of a Bumiputera split so the top seller is a whole unit type.
    const byType = new Map<string, SalesRow>()
    for (const r of rows) {
      const type = r.unitType ?? ''
      const have = byType.get(type)
      byType.set(type, have ? { ...have, sold: have.sold + r.sold } : { ...r, bumiputera: undefined })
    }
    const top = [...byType.values()].sort(
      (x, y) => y.sold - x.sold || (x.unitType ?? '').localeCompare(y.unitType ?? '')
    )[0]
    return top
      ? `${top.project}: ${top.unitType} sells most, ${top.sold} of ${top.total} units sold.`
      : countSummary(rows)
  }
  const bumi = groups.has('bumiputera')
  const mine = rows.find((r) => r.distanceKm === null && (!bumi || r.bumiputera))
  const nearby = rows.filter((r) => r.distanceKm !== null && (!bumi || r.bumiputera))
  if (!mine) return countSummary(rows)
  // The figure compared: a Bumiputera share, or units sold when the question is not about Bumiputera.
  const figure = (r: SalesRow) => (bumi ? pct(r.sold, r.total) : r.sold)
  const unit = bumi ? '%' : ''
  const head = bumi
    ? `${mine.project}: ${mine.sold} of ${mine.total} sold units are Bumiputera (${figure(mine)}%).`
    : `${mine.project}: ${mine.sold} units sold.`
  if (nearby.length === 0) return head
  // The simple mean of each nearby project's own share (unrounded), rounded once to a whole percent.
  const exact = (r: SalesRow) => (bumi ? (r.total > 0 ? (r.sold / r.total) * 100 : 0) : r.sold)
  const avg = Math.round(nearby.reduce((sum, r) => sum + exact(r), 0) / nearby.length)
  const high = [...nearby].sort((x, y) => figure(y) - figure(x) || x.project.localeCompare(y.project))[0]!
  return `${head} Nearby projects average ${avg}${unit}; ${high.project} is highest at ${figure(high)}${unit}.`
}

/** True when every number in the sentence is a count, a distance or a rounded share taken from the rows. */
export function numbersMatch(rawText: string, rows: SalesRow[], withinKm?: number): boolean {
  // A placeholder's own digit (the 1 in [NAME_1]) is not a figure.
  const text = rawText.replace(PLACEHOLDER, '')
  const allowed = new Set<number>(withinKm === undefined ? [] : [withinKm])
  for (const r of rows) {
    allowed.add(r.sold)
    allowed.add(r.total)
    if (r.distanceKm !== null) allowed.add(r.distanceKm)
    if (r.total > 0) allowed.add(pct(r.sold, r.total))
  }
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).every((n) => allowed.has(Number(n.replace(/,/g, ''))))
}

/** The model's sentence is shown only if its numbers match and it holds no placeholder for anything but a name. */
const keepable = (text: string, rows: SalesRow[], withinKm?: number) =>
  !/\[(?!NAME_)[A-Z]+_\d+\]/.test(text) && numbersMatch(text, rows, withinKm)

export function createAnalyse(options: AiSettings & { db: Database; timeoutMs?: number }) {
  const target = modelTarget(options)
  const limiter = new RateLimiter()

  return async function analyse({ req, profile }: { req: Request; profile: StaffProfile }): Promise<Response> {
    const data = await body(req)
    const question = typeof data?.question === 'string' ? data.question.trim() : ''
    if (question.length === 0 || question.length > MAX_QUESTION) {
      return error(400, `Ask a question of 1 to ${MAX_QUESTION} characters.`)
    }
    if (!target) return json({ fallback: true }, 503)
    const limited = limiter.check(clientIp(req))
    if (limited) return limited

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? ASSISTANT_TIMEOUT_MS)
    req.signal?.addEventListener('abort', () => controller.abort(), { once: true })
    try {
      const snapshot = scopeSnapshot(await options.db.snapshot(), profile)
      // A buyer's name or number typed into the question is masked too, not only what looks like one.
      const known = snapshot.bookings.flatMap((b) => [
        { kind: 'name' as const, value: b.buyer.name },
        { kind: 'ic' as const, value: b.buyer.ic },
        { kind: 'phone' as const, value: b.buyer.phone }
      ])
      const masked_ = maskForAi(question, known)
      // shortcut: any run of 8 or more digits, spaces and dashes goes, whatever the mask missed; a count of units is never that long.
      const masked = masked_.masked.replace(/\+?\d[\d\s-]{6,}\d/g, '[NUMBER]')
      const { placeholders } = masked_
      const unmask = (text: string) => text.replace(/\[[A-Z]+_\d+\]/g, (token) => placeholders[token] ?? token)
      const reply = await callModel(target, {
        signal: controller.signal,
        fetchImpl: options.fetchImpl,
        json: true,
        systemInstruction:
          'You answer questions about unit sales for a property developer and its nearby projects. Reply as JSON: ' +
          `{"groupBy": a list of "project", "bumiputera" or "unit_type" that answers the question, "withinKm": optional number, ` +
          `"takeaway": one or two plain sentences, at most ${MAX_TAKEAWAY} characters}. ` +
          'The counts are looked up for you afterwards, so the takeaway must say what the table compares and hold no numbers.',
        contents: [{ role: 'user', parts: [{ text: masked }] }],
        tools: []
      })
      const parsed = parseReply(reply.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '')
      if (!parsed) return error(502, COULD_NOT)

      const groups = new Set<SalesGroup>(parsed.groupBy)
      const counted = countSales(snapshot, { groupBy: parsed.groupBy, withinKm: parsed.withinKm })
      const { table, chart } = shapeAnalysis(counted.rows, groups)

      const result: Analysis = {
        takeaway: [
          plainTakeaway(counted.rows, groups),
          ...(keepable(parsed.takeaway, counted.rows, parsed.withinKm) ? [unmask(parsed.takeaway)] : [])
        ].join('\n'),
        table,
        chart,
        dataUsed: counted.dataUsed,
        sample: counted.sample,
        source: 'ai'
      }
      return json(result)
    } catch (e) {
      return isAbort(e) ? modelErrorResponse(e) : error(502, COULD_NOT)
    } finally {
      clearTimeout(timer)
    }
  }
}
