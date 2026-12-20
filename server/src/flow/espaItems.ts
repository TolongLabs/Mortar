/**
 * Every write to the eSPA details checklist, as pure record builders. Each takes the booking's `espa_details`
 * and `espa_tick` records as the database re-read them inside the booking lock, so every re-check here is the
 * locked one. A tick row never holds a value (values live only in `espa_details`); it keeps a snapshot of the
 * key's previous tick and the id of the details row that held the value before, which is all an undo needs.
 * Refusals are `FlowRefusedError` with fixed text: nothing a person typed is ever in a message.
 */
import {
  espaItems,
  espaValue,
  latestEspaDetails,
  latestEspaTick,
  type EspaBuyerDetails,
  type EspaDetailKey,
  type EspaTickState,
  type EspaWitnessDetails,
  type FlowRecord,
  type IsoDateTime
} from '@mortar/core'
import { FlowRefusedError } from '../../db/flow'

type Details = Extract<FlowRecord, { kind: 'espa_details' }>
type Tick = Extract<FlowRecord, { kind: 'espa_tick' }>
export interface EspaCtx {
  records: FlowRecord[]
  now: IsoDateTime
  id: () => string
}

/** The details with no way to ask the buyer for a paper: they are typed in by hand only. */
export const HAND_ONLY: readonly EspaDetailKey[] = [
  'buyer.race',
  'buyer.citizenship',
  'witness.mobile',
  'witness.email'
]
export const UNDO_HOURS = 24

const detailsRecords = (records: FlowRecord[]) => records.filter((r): r is Details => r.kind === 'espa_details')
/** The newest details row (a later row wins a tie). */
const latestDetailsRow = (records: FlowRecord[]) =>
  detailsRecords(records).reduce<Details | undefined>((a, r) => (!a || r.createdAt >= a.createdAt ? r : a), undefined)

const snapshot = (t: Tick | undefined): EspaTickState | null =>
  t ? { ticked: t.ticked, by: t.by, documentId: t.documentId, requested: t.requested } : null

/** The details of the newest row with one key replaced; every other key is untouched. */
function withValue(ctx: EspaCtx, changes: Partial<Record<EspaDetailKey, string | null>>): Details {
  const cur = latestEspaDetails(ctx.records)
  const buyer: EspaBuyerDetails = { ...cur.buyer }
  const witness: EspaWitnessDetails = { ...cur.witness }
  for (const [key, v] of Object.entries(changes) as [EspaDetailKey, string | null][]) {
    const [g, k] = key.split('.') as ['buyer' | 'witness', string]
    ;(g === 'buyer'
      ? (buyer as unknown as Record<string, string | null>)
      : (witness as unknown as Record<string, string | null>))[k] = v
  }
  return { kind: 'espa_details', id: ctx.id(), createdAt: ctx.now, buyer, witness }
}

function tickRow(ctx: EspaCtx, key: EspaDetailKey, state: EspaTickState, isUndo = false): Tick {
  return {
    kind: 'espa_tick',
    id: ctx.id(),
    createdAt: ctx.now,
    key,
    ...state,
    prev: snapshot(latestEspaTick(ctx.records, key)),
    prevDetailsId: latestDetailsRow(ctx.records)?.id ?? null,
    ...(isUndo ? { isUndo: true } : {})
  }
}

const itemOf = (ctx: EspaCtx, key: EspaDetailKey) => espaItems(ctx.records).find((i) => i.key === key)!

/** A person ticks a detail that has a value; the paper behind it stays. */
export function tickItem(ctx: EspaCtx, key: EspaDetailKey): FlowRecord[] {
  const item = itemOf(ctx, key)
  if (item.value === null) throw new FlowRefusedError('There is nothing to tick: that detail has no value yet.')
  if (item.state === 'ticked') return []
  return [tickRow(ctx, key, { ticked: true, by: 'person', documentId: item.documentId, requested: false })]
}

/** A person takes the tick off; the value and the paper stay, so the detail waits on the to-do list. */
export function untickItem(ctx: EspaCtx, key: EspaDetailKey): FlowRecord[] {
  const item = itemOf(ctx, key)
  if (item.value === null) throw new FlowRefusedError('There is nothing to untick: that detail has no value.')
  if (item.state === 'todo') return []
  return [tickRow(ctx, key, { ticked: false, by: 'person', documentId: item.documentId, requested: false })]
}

/** Hand-typed values count as ticked when typed; a value already stored and ticked is left alone. */
export function valuesItems(ctx: EspaCtx, changes: Partial<Record<EspaDetailKey, string>>): FlowRecord[] {
  const items = espaItems(ctx.records)
  const keys = (Object.keys(changes) as EspaDetailKey[]).filter((k) => {
    const i = items.find((x) => x.key === k)!
    return !(i.state === 'ticked' && i.value === changes[k])
  })
  if (keys.length === 0) return []
  return [
    withValue(ctx, Object.fromEntries(keys.map((k) => [k, changes[k]!]))),
    ...keys.map((k) => tickRow(ctx, k, { ticked: true, by: 'person', documentId: null, requested: false }))
  ]
}

/** Delete the value and ask for a new paper: the detail is requested and the old value is gone from the latest row. */
export function requestItem(ctx: EspaCtx, key: EspaDetailKey): FlowRecord[] {
  const item = itemOf(ctx, key)
  if (item.state === 'requested') return []
  const out: FlowRecord[] = item.value === null ? [] : [withValue(ctx, { [key]: null })]
  // The tick row snapshots the details row from before the delete, so an undo can bring the value back.
  // The paper goes with the value; an undo brings it back from the tick it snapshots.
  return [...out, tickRow(ctx, key, { ticked: false, by: 'person', documentId: null, requested: true })]
}

/** Whether the newest tick of a key may still be taken back by a person now (an undo itself is not taken back). */
export function canUndo(records: FlowRecord[], key: EspaDetailKey, now: IsoDateTime): boolean {
  const t = latestEspaTick(records, key)
  return !!t && !t.isUndo && Date.parse(now) - Date.parse(t.createdAt) <= UNDO_HOURS * 3_600_000
}

/** Puts one key back as it was before its newest tick: the earlier tick state and the earlier value; other keys stay. */
export function undoItem(ctx: EspaCtx, key: EspaDetailKey): FlowRecord[] {
  const t = latestEspaTick(ctx.records, key)
  if (!t || !canUndo(ctx.records, key, ctx.now)) throw new FlowRefusedError('There is nothing to undo any more.')
  const before = t.prevDetailsId ? detailsRecords(ctx.records).find((d) => d.id === t.prevDetailsId) : undefined
  const old = before ? espaValue([before], key) : null
  const state: EspaTickState = t.prev ?? {
    // No earlier tick: a value that was already there reads as a person's older hand entry; no value, nothing found.
    ticked: old !== null,
    by: 'person',
    documentId: null,
    requested: false
  }
  const out: FlowRecord[] = espaValue(ctx.records, key) === old ? [] : [withValue(ctx, { [key]: old })]
  return [...out, tickRow(ctx, key, state, true)]
}

/**
 * Mortar's script read some values off an IC copy. It fills only a detail that has no value (not found or
 * requested), never one a person ticked, unticked or typed, and never race or citizenship. Null when nothing fits.
 */
export function mortarFill(
  ctx: EspaCtx,
  found: Partial<Record<EspaDetailKey, string>>,
  documentId: string
): FlowRecord[] | null {
  const items = espaItems(ctx.records)
  const keys = (Object.keys(found) as EspaDetailKey[]).filter(
    (k) => !HAND_ONLY.includes(k) && found[k] && items.find((i) => i.key === k)!.value === null
  )
  if (keys.length === 0) return null
  const details = withValue(ctx, Object.fromEntries(keys.map((k) => [k, found[k]!])))
  return [details, ...keys.map((k) => tickRow(ctx, k, { ticked: true, by: 'mortar', documentId, requested: false }))]
}
