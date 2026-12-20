/**
 * Upload pipeline: read the file's text, read the text with the script reader,
 * ask the AI backup only when the script is not sure of the type or the person,
 * decide with the core sure rule, and record. Only `decide` may choose
 * `auto`; anything the AI helped read is passed with `ai: true`, so it can only
 * ever become a proposal a person confirms.
 */
import { modelTarget, type AiSettings } from '../assistant/model'
import {
  canUndo,
  createAssignmentAccessContext,
  canAccessBooking,
  decide,
  readDocument,
  saysNotSigned,
  simNow,
  todayInMalaysia
} from '@mortar/core'
import type {
  CaseData,
  CaseEvent,
  Decision,
  IsoDate,
  IsoDateTime,
  Reading,
  StaffProfile,
  VisibleBooking
} from '@mortar/core'
import { KEEP_DAYS } from '../../db/documents'
import type { Database } from '../../db/index'
import { isoDateTime } from '../../db/mappers'
import { askDocumentAi } from './ai'
import { extractText } from './extract'
import { espaKnownValues } from '../flow/espaKnown'
import type { KnownValue } from './mask'
import type { Pipeline, UploadResult } from './routes'
import { newId } from '../util'
import { fillEspaFromIdCopy } from '../flow/espaFill'
import { recordOfferRow } from '../flow/offers'

export { canUndo }

/** The reason `decide` gives for an update the booking already holds. */
const DUPLICATE_UPDATE = 'This update is already on the booking.'

const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000

export interface PipelineDeps {
  db: Database
  assistant?: AiSettings
  occurredAtFor(occurredOn: IsoDate | null, now: IsoDateTime, onRecord: CaseEvent[]): IsoDateTime
}

const noMatch = (message: string, reasons: string[]): UploadResult => ({
  outcome: 'no_match',
  bookingId: null,
  eventId: null,
  undoUntil: null,
  message,
  reasons
})

/** Fills what the script left empty from the AI's reading; the script's own sure findings win. */
export function withAi(script: Reading, ai: Reading): Reading {
  // The AI marks its own answers low; `ai: true` already caps the outcome at a proposal, so lift them to high
  // only where the script found nothing, which lets `decide` build a proposal for a person to check.
  const lift = <T>(f: { value: T; confidence: 'high' | 'low' } | null) =>
    f ? { ...f, confidence: 'high' as const } : null
  return {
    ics: [...script.ics, ...ai.ics.filter((a) => !script.ics.some((s) => s.value === a.value))],
    name: script.name ?? ai.name,
    names: [
      ...(script.names ?? []),
      ...(ai.names ?? []).filter((a) => !script.names?.some((s) => s.value === a.value))
    ],
    unit: script.unit ?? ai.unit,
    docType: script.docType?.confidence === 'high' ? script.docType : (lift(ai.docType) ?? script.docType),
    bank: script.bank ?? ai.bank,
    dates: script.dates.length > 0 ? script.dates : ai.dates,
    appointmentDate:
      script.appointmentDate?.confidence === 'high'
        ? script.appointmentDate
        : (lift(ai.appointmentDate) ?? script.appointmentDate)
  }
}

/** The bookings `profile` may open, each with what the sure rule needs, by the rule every booking route uses. */
function visibleFor(data: CaseData, profile: StaffProfile, today: IsoDate): VisibleBooking[] {
  const access = createAssignmentAccessContext(data, today)
  return data.bookings
    .filter((b) => canAccessBooking(b, profile, access))
    .flatMap((booking) => {
      const summary = access.summaries.find((s) => s.bookingId === booking.id)
      if (!summary) return []
      return [
        {
          booking,
          summary,
          applications: data.applications.filter((a) => a.bookingId === booking.id),
          events: data.events.filter(
            (e) => e.bookingId === booking.id && (e.status === 'confirmed' || e.status === 'provisional')
          )
        }
      ]
    })
}

export function createDocumentPipeline(deps: PipelineDeps): Pipeline {
  const { db } = deps
  return async ({ doc, bytes, mime, profile, now: clockNow, kept, offerRow = true }) => {
    let text: string
    let method: string
    try {
      ;({ text, method } = await extractText(bytes, mime))
    } catch {
      await db.setDocumentRead(doc.id, 'failed', null)
      return noMatch('Mortar could not read this file. Pick the booking yourself.', ['The file could not be read.'])
    }
    if (!text.trim()) {
      await db.setDocumentRead(doc.id, method, null)
      return noMatch('Mortar found no text in this file. Pick the booking yourself.', [
        'No text could be read from the file.'
      ])
    }

    // Only bookings this person may open take part, by the same rule every booking route uses.
    const visible = visibleFor(await db.caseData(), profile, todayInMalaysia(clockNow))

    let reading = readDocument(text)
    let usedAi = false
    const sure = reading.docType?.confidence === 'high' && reading.ics.some((i) => i.confidence === 'high')
    if (!sure && modelTarget(deps.assistant)) {
      const known: KnownValue[] = visible.flatMap(({ booking: { buyer } }) => [
        { kind: 'name' as const, value: buyer.name },
        { kind: 'ic' as const, value: buyer.ic },
        { kind: 'phone' as const, value: buyer.phone }
      ])
      // The eSPA details saved on those bookings are known values too, so a scanned copy of one is masked.
      known.push(...espaKnownValues((await db.flow?.listEspaDetails(visible.map(({ booking }) => booking.id))) ?? []))
      const ai = await askDocumentAi({ text, known, assistant: deps.assistant })
      if (ai) {
        const claimsSigned = ai.docType?.value === 'signed_spa' || ai.docType?.value === 'loan_agreement_signed'
        reading = withAi(reading, claimsSigned && saysNotSigned(text) ? { ...ai, docType: null } : ai)
        usedAi = true
      }
    }

    // A pasted message is never recorded automatically: `decide` caps it at a proposal.
    const pasted = mime === 'text/plain' ? text : null
    const decision = decide(reading, visible, { persona: profile.persona, ai: usedAi, pasted, kept })
    await db.setDocumentRead(doc.id, usedAi ? `${method}+ai` : method, reading.docType?.value ?? null)
    // A revised letter of offer repeats the update already on the booking, so the case refuses it; the flow page
    // still takes it as a newer offer from that bank (the case itself stays as it is). Only the script's own
    // reading may link here: an AI-assisted reading stays a no-match for a person to place by hand.
    if (
      decision.kind === 'no_match' &&
      !usedAi &&
      offerRow &&
      reading.docType?.value === 'letter_of_offer' &&
      decision.reasons.includes(DUPLICATE_UPDATE)
    ) {
      const ics = new Set(reading.ics.map((i) => i.value))
      const found = visible.filter((v) => ics.has(v.booking.buyer.ic))
      if (found.length === 1 && db.flow) {
        const { booking, applications } = found[0]
        // The application the decision matched is the one whose bank the reading named.
        const squashBank = (s: string) => s.toLowerCase().replace(/\s+/g, '')
        const matched = reading.bank
          ? applications.filter((a) => squashBank(a.bank) === squashBank(reading.bank!.value))
          : []
        try {
          await recordOfferRow(db, {
            booking,
            documentId: doc.id,
            text,
            reading,
            banks: applications.map((a) => a.bank),
            matchedBank: matched.length === 1 ? matched[0].bank : undefined,
            source: 'upload',
            createdBy: profile.name,
            receivedAt: simNow(todayInMalaysia(clockNow), clockNow)
          })
          await db.flow.linkDocument(doc.id, booking.id)
          return {
            outcome: 'linked',
            bookingId: booking.id,
            eventId: null,
            undoUntil: null,
            message: `Read ${doc.fileName} as a newer offer. It is on the booking's flow page.`,
            reasons: []
          }
        } catch {
          console.error('flow: the offer could not be added to the flow page')
        }
      }
    }
    if (decision.kind === 'no_match') {
      return noMatch('Mortar could not match this document to a booking. Pick the booking yourself.', decision.reasons)
    }

    if (decision.kind === 'waiting') {
      await db.setDocumentWaiting(doc.id, decision.bookingId, decision.waitingFor)
      return {
        outcome: 'waiting',
        bookingId: decision.bookingId,
        eventId: null,
        undoUntil: null,
        message: `Saved for up to ${KEEP_DAYS} days, or 72 hours after the booking closes. Mortar will bring up ${doc.fileName} for your check once ${decision.waitingFor} is recorded.`,
        reasons: []
      }
    }

    const buildEvent = (d: Extract<Decision, { kind: 'auto' | 'proposal' }>, onRecord: VisibleBooking[]): CaseEvent => {
      const auto = d.kind === 'auto'
      const appointment =
        d.event.kind === 'spa_appointment_set' && d.event.occurredOn ? ` Sent For Signing On ${d.event.occurredOn}` : ''
      const now = simNow(todayInMalaysia(clockNow), clockNow)
      return {
        id: newId('EV'),
        bookingId: d.bookingId,
        applicationId: d.event.applicationId,
        track: d.event.track,
        kind: d.event.kind,
        occurredAt: deps.occurredAtFor(null, now, onRecord.find((v) => v.booking.id === d.bookingId)?.events ?? []),
        recordedAt: now,
        reportedBy: profile.name,
        verifiedBy: auto ? `Mortar (from ${doc.fileName})` : null,
        status: auto ? 'confirmed' : 'provisional',
        source: 'document',
        messageId: null,
        document: d.event.document,
        note: `${auto ? 'Updated automatically from' : 'Read from'} ${doc.fileName}.${appointment}`.replace(/\.$/, '')
      }
    }
    // Under the booking's lock, an automatic update is judged once more on the case as it is now: if
    // another update landed since, it is recorded as a proposal, or not at all, instead.
    const last = { decision: decision as Decision }
    // A proposal is re-judged too (a duplicate or a closed booking may have landed during OCR or the AI call),
    // but `capped` stops the fresh case upgrading it to an automatic update. `ai` stays true only when AI was used.
    const capped = usedAi || (decision.kind === 'proposal' && pasted === null)
    const recheck = (fresh: CaseData) => {
      const now = visibleFor(fresh, profile, todayInMalaysia(clockNow))
      last.decision = decide(reading, now, { persona: profile.persona, ai: usedAi, pasted, kept })
      if (capped && last.decision.kind === 'auto')
        last.decision = {
          kind: 'proposal',
          bookingId: last.decision.bookingId,
          event: last.decision.event,
          reasons: ['A person must check this update.']
        }
      const fit = last.decision.kind === 'auto' || last.decision.kind === 'proposal'
      return fit ? buildEvent(last.decision as Extract<Decision, { kind: 'auto' | 'proposal' }>, now) : null
    }
    // A letter of offer also shows on the flow page as an offer to read and edit. Its row is written before
    // the document and its event are linked, so a failed row leaves the document unlinked: the upload does
    // not report success with the offer missing, and the same file can be tried again. When the locked
    // recheck then refuses the attachment, the just-written row is removed again, so no offer row remains
    // for a document that is not on the booking. A letter Mortar AI helped read never makes an offer on
    // its own.
    let writtenOfferId: string | null = null
    if (offerRow && !usedAi && reading.docType?.value === 'letter_of_offer') {
      const matchedBooking = visible.find((v) => v.booking.id === decision.bookingId)
      if (matchedBooking) {
        const wrote = await recordOfferRow(db, {
          booking: matchedBooking.booking,
          documentId: doc.id,
          text,
          reading,
          banks: matchedBooking.applications.map((a) => a.bank),
          matchedBank: matchedBooking.applications.find((a) => a.id === decision.event.applicationId)?.bank,
          source: 'upload',
          createdBy: profile.name,
          receivedAt: simNow(todayInMalaysia(clockNow), clockNow)
        })
        if (wrote && db.flow) {
          const rows = await db.flow.list(matchedBooking.booking.id)
          writtenOfferId = rows.find((r) => r.kind === 'offer' && r.data.documentId === doc.id)?.id ?? null
        }
      }
    }
    let event: CaseEvent | null
    // A refused attach drops the offer row this upload wrote, unless the letter ended up on the booking anyway
    // (another pipeline attached the same file first): then the row is that letter's only offer and stays.
    const dropOffer = async () => {
      if (!writtenOfferId || !db.flow) return
      const now = await db.getDocument(doc.id)
      if (now?.bookingId && (now.linkEventId !== null || now.proposalEventId !== null)) return
      await db.flow.removeOffer(writtenOfferId)
    }
    try {
      event = await db.attachDocumentEvent(
        doc.id,
        buildEvent(decision, visible),
        decision.kind === 'auto' ? clockNow.toISOString() : null,
        recheck
      )
    } catch (e) {
      await dropOffer()
      throw e
    }
    if (!event) {
      await dropOffer()
      return noMatch(
        'Mortar could not match this document to a booking. Pick the booking yourself.',
        last.decision.kind === 'no_match' ? last.decision.reasons : []
      )
    }
    // An IC copy the script alone read ticks the buyer's address details on its booking once the script has confirmed it (a proposal never fills; never AI, never fails the upload).
    if (!usedAi && event.status === 'confirmed' && reading.docType?.value === 'ic_copy' && event.bookingId) {
      const ics = new Set(reading.ics.map((f) => f.value))
      const owners = visible.filter((v) => ics.has(v.booking.buyer.ic))
      if (owners.length === 1 && owners[0].booking.id === event.bookingId) {
        try {
          await fillEspaFromIdCopy(db, {
            bookingId: event.bookingId,
            documentId: doc.id,
            text,
            now: simNow(todayInMalaysia(clockNow), clockNow) as IsoDateTime,
            by: profile.name
          })
        } catch {
          console.error('flow: the eSPA details could not be read from the upload')
        }
      }
    }
    const auto = event.status === 'confirmed'
    const stored = auto ? await db.getDocument(doc.id) : null
    const undoUntil = stored?.autoAppliedAt
      ? isoDateTime(new Date(Date.parse(stored.autoAppliedAt) + UNDO_WINDOW_MS))
      : null
    return {
      outcome: auto ? 'auto' : 'proposal',
      bookingId: event.bookingId,
      eventId: event.id,
      undoUntil,
      message: auto
        ? `Updated automatically from ${doc.fileName}. You can undo it for 24 hours.`
        : `Mortar read ${doc.fileName} but is not sure enough to update the booking. Please check the proposal.`,
      reasons: last.decision.kind === 'proposal' ? last.decision.reasons : []
    }
  }
}
