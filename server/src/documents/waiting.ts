import { DEMO_PROFILES, WAITS_FOR_SPA } from '@mortar/core'
import { isPastKeeping } from '../../db/documents'
import type { Database } from '../../db/index'
import type { Pipeline } from './routes'

/**
 * Reads again the papers kept on `bookingId` because an earlier step was missing
 * (a bank's offer before its application, a loan agreement before the SPA). Runs
 * as the person who uploaded each one, so their access still decides. A paper
 * past its limit is not read. One that still cannot be used stays kept; a failure never fails the caller's update.
 */
export async function readWaitingPapers(
  db: Database,
  pipeline: Pipeline,
  bookingId: string,
  now: () => Date
): Promise<void> {
  try {
    const signed = (await db.eventsForBooking(bookingId)).some(
      (e) => e.kind === 'spa_signed' && e.status === 'confirmed'
    )
    for (const doc of await db.waitingDocuments(bookingId)) {
      if (isPastKeeping(doc, now())) continue
      // A paper kept for the SPA is read again only once a person has confirmed the signing.
      if (doc.waitingFor === WAITS_FOR_SPA && !signed) continue
      const profile = DEMO_PROFILES.find((p) => p.id === doc.uploadedById)
      const bytes = profile && (await db.getDocumentBytes(doc.id))
      if (!profile || !bytes) continue
      try {
        await pipeline({ doc, bytes, mime: doc.mime, profile, now: now(), kept: true, bookingId })
      } catch (e) {
        // One paper that fails, or passes its limit while being read, does not hold back the rest.
        console.error('waiting papers', e)
      }
    }
  } catch (e) {
    console.error('waiting papers', e)
  }
}
