/**
 * Mortar's script reader ticks the eSPA details an uploaded IC copy holds (decision 0050). Pure script: no
 * AI reading ever gets here, only the address block `readIdAddress` finds. Nothing in a log or an error
 * carries a buyer value.
 */
import { readIdAddress, type EspaDetailKey, type IsoDateTime } from '@mortar/core'
import { CaseClosedError, FlowRefusedError } from '../../db/flow'
import type { Database } from '../../db/index'
import { mortarFill } from './espaItems'
import { flowId, toFlowRecord, toStored } from './records'

export async function fillEspaFromIdCopy(
  db: Database,
  i: { bookingId: string; documentId: string; text: string; now: IsoDateTime; by: string }
): Promise<void> {
  const flow = db.flow
  if (!flow) return
  const a = readIdAddress(i.text)
  const found: Partial<Record<EspaDetailKey, string>> = {}
  if (a.address) found['buyer.address'] = a.address
  if (a.postcode) found['buyer.postcode'] = a.postcode
  if (a.city) found['buyer.city'] = a.city
  if (a.state) found['buyer.state'] = a.state
  if (a.country) found['buyer.country'] = a.country
  if (Object.keys(found).length === 0) return
  // The paper must sit on this booking, or the eye button would open nothing: link it only when it is not on one yet.
  const stored = await db.getDocument(i.documentId)
  if (!stored || (stored.bookingId && stored.bookingId !== i.bookingId)) return
  if (!stored.bookingId) await flow.linkDocument(i.documentId, i.bookingId)
  try {
    await flow.saveEspaItems({
      bookingId: i.bookingId,
      // Refused while Legal's approval stands: the upload still succeeds and nothing is written.
      make: (rows) =>
        mortarFill({ records: rows.map(toFlowRecord), now: i.now, id: flowId }, found, i.documentId)?.map((r) =>
          toStored(i.bookingId, r, i.by)
        ) ?? null
    })
  } catch (e) {
    // A refusal (approved details, closed booking) is quiet; anything else goes to the caller, which logs without any value.
    if (!(e instanceof FlowRefusedError || e instanceof CaseClosedError)) throw e
  }
}
