/**
 * The Do This Now card of the simple booking flow. The server decides the card and which actions this person may take
 * (contracts/FROZEN.md); this component only draws them. The action with `main: true` is the one coral button
 * (`data-flow-main`); every other action is quiet. A 403 or 409 from the server is shown as its plain sentence.
 */
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, Download, Upload } from 'lucide-react'
import { missingMessage, type Booking, type CaseSummary } from '@mortar/core'
import { formatRm } from '@/components/case/format'
import { DateField } from '@/components/bookings/DateField'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CloseCaseDialog } from '@/components/case-v2/CloseCaseDialog'
import { CARD } from '@/components/v2/Card'
import {
  decideFlow,
  documentFileUrl,
  editFlowOffer,
  flowPapersZipUrl,
  markFlowSent,
  reviewEvent,
  resendFlowSpa,
  reviewFlowSpa,
  setFlowSigningDate,
  uploadDocument,
  type FlowActionId,
  type FlowView
} from '@/lib/api'
import { EmailScreen } from './EmailScreen'
import { OfferPanel, offerIsComplete } from './OfferPanel'

type Item = FlowView['actions'][number]

export function FlowCardView({
  booking,
  view,
  today,
  reviewer,
  senderName,
  signedProposalId,
  summary,
  emails,
  setEmails,
  run,
  onError
}: {
  booking: Booking
  view: FlowView
  today: string
  reviewer: string
  senderName: string
  /** The waiting (provisional) spa_signed update, if one is on the case: a person confirms it here. */
  signedProposalId?: string
  /** The case summary the close-case dialog needs; the unit is released through that dialog. */
  summary?: CaseSummary
  /** The email screen is open (the page shows the Banks step then). */
  emails: boolean
  setEmails: (open: boolean) => void
  /** Runs one change, reloads the view afterwards and shows a failure as a plain sentence. */
  run: <T>(change: () => Promise<T>) => Promise<T | undefined>
  onError: (error: unknown) => void
}) {
  const { card, actions, offers } = view
  const files = useRef<HTMLInputElement>(null)
  const [ticked, setTicked] = useState<Record<string, boolean>>({})
  const [offerId, setOfferId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState<'note' | 'date' | null>(null)
  const [date, setDate] = useState('')
  const [extra, setExtra] = useState<FlowView['banks']>([])
  const [emailOf, setEmailOf] = useState<Record<string, string>>({})
  const [newBank, setNewBank] = useState('')
  const [closing, setClosing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [reading, setReading] = useState(false)

  const cardOffers = offers.filter((offer) => card.offerIds.includes(offer.id))
  const chosen = cardOffers.find((offer) => offer.id === offerId) ?? cardOffers[0]
  const has = (id: FlowActionId) => actions.some((entry) => entry.id === id)
  const allBanks = [...view.banks, ...extra.filter((e) => !view.banks.some((b) => b.bank === e.bank))]
  const banks = allBanks
    .filter((entry) => ticked[entry.bank] ?? true)
    .map((entry) => ({
      ...entry,
      bankerEmail: emailOf[entry.bank]?.trim() || entry.bankerEmail || undefined
    }))
  const needsDate = has('pick_wait_date') || has('pick_signing_date')
  const dateFirst = card.id === 'pick_wait_date' || card.id === 'pick_signing_date'
  const pickerShown = needsDate && (dateFirst || asking === 'date')
  const needsNote = has('send_back') || has('record_rate_call')
  // At most one coral button, whatever the server lists.
  const mainId = actions.find((entry) => entry.main)?.id

  const dropFiles = async (list: FileList | File[]) => {
    setReading(true)
    await run(async () => {
      for (const file of Array.from(list)) await uploadDocument(file)
    })
    setReading(false)
  }

  const copyMessage = async () => {
    const list = card.missing.map((entry) => entry.document)
    try {
      await navigator.clipboard.writeText(missingMessage(booking, list))
      setCopied(true)
    } catch {
      onError(new Error('Could Not Copy. Select The Text And Copy It.'))
    }
  }

  const choose = (
    choice: 'says_yes' | 'wait' | 'still_wait' | 'better_rate' | 'says_no' | 'keep_trying' | 'release',
    extra?: { until?: string; note?: string }
  ) => run(() => decideFlow(booking.id, { offerId: chosen?.id, choice, ...extra }))

  const perform = (entry: Item): unknown => {
    switch (entry.id) {
      case 'drop_papers':
      case 'send_more_papers':
      case 'drop_signed_spa':
        return void files.current?.click()
      case 'review_drafts':
        return void setEmails(true)
      case 'mark_sent':
        return run(() =>
          markFlowSent(
            booking.id,
            view.banks.map(({ bank, banker }) => ({ bank, banker }))
          )
        )
      case 'decide_offer':
      case 'pick_bank':
        return choose('says_yes')
      case 'wait':
        return choose('wait')
      case 'better_rate':
        return choose('better_rate')
      case 'says_no':
        return choose('says_no')
      case 'record_rate_call':
        return note.trim() === '' ? setAsking('note') : choose('better_rate', { note: note.trim() })
      case 'release_or_keep':
        return void choose('release').then((done) => {
          if (done) setClosing(true)
        })
      case 'pick_wait_date':
        return date === '' ? setAsking('date') : choose('still_wait', { until: date })
      case 'send_back':
        return note.trim() === ''
          ? setAsking('note')
          : run(() => reviewFlowSpa(booking.id, { decision: 'send_back', note: note.trim() }))
      case 'review_spa':
        return run(() => reviewFlowSpa(booking.id, { decision: 'approve' }))
      case 'resend_to_legal':
        return run(() => resendFlowSpa(booking.id))
      case 'pick_signing_date':
        return date === '' ? setAsking('date') : run(() => setFlowSigningDate(booking.id, date))
      case 'confirm_signed':
        return signedProposalId
          ? run(() => reviewEvent(signedProposalId, { decision: 'confirm', reviewer }))
          : void files.current?.click()
      case 'copy_message':
        return copyMessage()
      case 'edit_offer':
      case 'download_papers':
      case 'save_drafts':
      case 'call_banker':
      case 'review_financing':
      case 'open_case':
        return
    }
  }

  const disabledFor = (entry: Item): boolean => {
    if (reading) return true
    if (entry.id === 'decide_offer' || entry.id === 'pick_bank') return !offerIsComplete(chosen)
    if (entry.id === 'review_drafts') return banks.length === 0
    if (entry.id === 'pick_wait_date' || entry.id === 'pick_signing_date') return pickerShown && date === ''
    if (entry.id === 'send_back' || entry.id === 'record_rate_call') return asking === 'note' && note.trim() === ''
    return false
  }

  const labelFor = (entry: Item): string =>
    entry.id === 'review_drafts' && card.id === 'ready_to_submit'
      ? `Submit To ${banks.length} ${banks.length === 1 ? 'Bank' : 'Banks'}`
      : entry.label

  const button = (entry: Item, isMain: boolean) => {
    const label = labelFor(entry)
    if (entry.id === 'download_papers') {
      return (
        <Button
          key={entry.id}
          asChild
          variant={isMain ? 'accent' : 'secondary'}
          {...(isMain ? { 'data-flow-main': '' } : {})}
        >
          <a href={flowPapersZipUrl(booking.id)} download>
            <Download aria-hidden="true" /> {label}
          </a>
        </Button>
      )
    }
    if (entry.id === 'open_case' || entry.id === 'review_financing' || entry.id === 'call_banker') {
      return (
        <Button
          key={entry.id}
          asChild
          variant={isMain ? 'accent' : 'secondary'}
          {...(isMain ? { 'data-flow-main': '' } : {})}
        >
          <Link to={`/bookings/${booking.id}`}>{label}</Link>
        </Button>
      )
    }
    return (
      <Button
        key={entry.id}
        {...(isMain ? { 'data-flow-main': '' } : {})}
        type="button"
        variant={isMain ? 'accent' : 'secondary'}
        disabled={disabledFor(entry)}
        onClick={() => void perform(entry)}
      >
        {entry.id === 'copy_message' ? (
          <>
            <Copy aria-hidden="true" /> {copied ? 'Copied' : label}
          </>
        ) : entry.id === 'drop_papers' || entry.id === 'send_more_papers' || entry.id === 'drop_signed_spa' ? (
          <>
            <Upload aria-hidden="true" /> {label}
          </>
        ) : (
          label
        )}
      </Button>
    )
  }

  const emailScreen = emails
  const spa = view.spaDraft
  const showSpa = Boolean(spa) && ['spa_review', 'spa_with_legal', 'sent_back'].includes(card.id)
  const acceptedOffer = showSpa ? [...offers].reverse().find((o) => o.bank === spa?.fields.bank) : undefined
  const uncheckedOnly = acceptedOffer?.nameUnit === 'unverified' ? acceptedOffer : undefined
  const offerCard = card.step === 'banks' || card.step === 'offer'
  const uploads = has('drop_papers') || has('send_more_papers') || has('drop_signed_spa')

  return (
    <section
      data-testid="flow-card"
      aria-label="Do This Now"
      className={`${CARD} space-y-5 p-6 font-v2-sans text-v2-text`}
    >
      <p className="text-[13px] font-medium uppercase tracking-[0.07em] text-v2-text-accent">Do This Now</p>
      {emailScreen ? (
        <>
          <p className="text-[20px] font-medium leading-7">
            Check the {banks.length} {banks.length === 1 ? 'email' : 'emails'}, then save{' '}
            {banks.length === 1 ? 'it' : 'them'} as drafts.
          </p>
          <EmailScreen
            booking={booking}
            banks={banks}
            papers={view.papers.filter((entry) => entry.onFile).map((entry) => entry.label)}
            senderName={senderName}
            mainLabel={`Save All ${banks.length} As Drafts`}
            onSaved={async () => {
              await run(async () => undefined)
              setEmails(false)
            }}
            onBack={() => setEmails(false)}
            onError={onError}
          />
        </>
      ) : (
        <>
          <p className="text-[20px] font-medium leading-7">{card.sentence}</p>
          {card.note && <p className="rounded-v2-md bg-v2-surface-muted p-3 text-[14px]">Legal's note: {card.note}</p>}

          {['bank_slow', 'better_rate_waiting'].includes(card.id) && view.banks.some((entry) => entry.banker) && (
            <p className="text-[14px] text-v2-text-secondary">
              {view.banks
                .filter((entry) => entry.banker)
                .map((entry) => `${entry.banker}, banker at ${entry.bank}`)
                .join('; ')}
            </p>
          )}

          {card.missing.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-[15px]" aria-label="Missing papers">
              {card.missing.map((entry) => (
                <li key={entry.document}>{entry.label}</li>
              ))}
            </ul>
          )}

          {uploads && (
            <div
              className="rounded-v2-md border border-dashed border-v2-strong p-5 text-center text-[14px] text-v2-text-secondary"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault()
                void dropFiles(event.dataTransfer.files)
              }}
            >
              {reading
                ? 'Reading the files...'
                : `${offerCard ? "Drop the files here, including the bank's offer letter. " : 'Drop the files here. '}PDF, JPG, PNG Or Word (.docx). Up to 15 MB each.`}
            </div>
          )}
          <input
            ref={files}
            type="file"
            multiple
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose files"
            accept=".pdf,.jpg,.jpeg,.png,.docx,.heic"
            onChange={(event) => {
              if (event.target.files?.length) void dropFiles(event.target.files)
              event.target.value = ''
            }}
          />

          {card.id === 'ready_to_submit' && (
            <div className="space-y-3">
              <ul className="space-y-2" aria-label="Banks to submit to">
                {allBanks.map((entry) => (
                  <li key={entry.bank} className="flex flex-wrap items-center gap-2">
                    <Checkbox
                      id={`bank-${entry.bank}`}
                      checked={ticked[entry.bank] ?? true}
                      onCheckedChange={(on) => setTicked((before) => ({ ...before, [entry.bank]: on === true }))}
                    />
                    <Label
                      htmlFor={`bank-${entry.bank}`}
                      className="min-h-11 min-w-32 flex-1 items-center sm:flex-none flex"
                    >
                      {entry.bank}
                    </Label>
                    <Input
                      type="email"
                      aria-label={`Banker email for ${entry.bank}`}
                      placeholder="Email (optional)"
                      value={emailOf[entry.bank] ?? ''}
                      onChange={(event) => setEmailOf((before) => ({ ...before, [entry.bank]: event.target.value }))}
                      className="h-9 min-w-0 flex-1 sm:max-w-72"
                    />
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label="Another bank"
                  placeholder="Add another bank"
                  value={newBank}
                  onChange={(event) => setNewBank(event.target.value)}
                  className="h-9 min-w-0 flex-1 sm:max-w-72"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={newBank.trim() === ''}
                  onClick={() => {
                    const name = newBank.trim()
                    if (!allBanks.some((entry) => entry.bank === name))
                      setExtra((before) => [...before, { bank: name, banker: '', status: '' }])
                    setNewBank('')
                  }}
                >
                  Add Bank
                </Button>
              </div>
            </div>
          )}

          {['waiting_for_banks', 'bank_wants_more', 'bank_slow', 'drafts_saved'].includes(card.id) &&
            view.banks.length > 0 && (
              <ul className="space-y-1" aria-label="Banks">
                {view.banks.map((entry) => (
                  <li
                    key={entry.bank}
                    className="flex items-center justify-between gap-3 border-b border-v2-hairline py-2 text-[14px]"
                  >
                    {entry.bank}
                    <span className="text-v2-text-secondary">{entry.status}</span>
                  </li>
                ))}
              </ul>
            )}

          {cardOffers.length > 0 && (
            <OfferPanel
              offers={cardOffers}
              selectedId={chosen?.id ?? null}
              onSelect={setOfferId}
              canEdit={has('edit_offer')}
              onSave={async (id, fields) => {
                const made = await run(() => editFlowOffer(booking.id, id, fields))
                // An edit makes a new offer row with a new id; keep acting on it.
                if (made && id === chosen?.id) setOfferId(made.id)
                return made !== undefined
              }}
            />
          )}

          {showSpa && spa && (
            <div className="space-y-2">
              <p className="text-[15px]" aria-label="Loan amount">
                {spa.fields.bank === 'Cash'
                  ? 'Cash purchase, no loan'
                  : spa.fields.loanAmountRm > 0
                    ? `${spa.fields.bank}: loan ${formatRm(spa.fields.loanAmountRm)}`
                    : `${spa.fields.bank}: loan amount not read from the offer, check it`}
              </p>
              <ul className="space-y-2" aria-label="SPA checks">
                {[
                  {
                    ok: !spa.problems.includes('name_unit'),
                    good: 'Name and unit match the papers',
                    bad: 'The name or unit differs from the papers'
                  },
                  {
                    ok: !spa.problems.includes('amount_over_price'),
                    good: 'The loan is within the price',
                    bad: 'The loan is more than the price'
                  }
                ]
                  .filter((row) => !(uncheckedOnly && row.good.startsWith('Name and unit')))
                  .map((row) => (
                    <li
                      key={row.good}
                      className={`flex items-center gap-2 text-[15px] ${row.ok ? '' : 'text-v2-warning-fg'}`}
                    >
                      {row.ok ? (
                        <Check aria-hidden="true" className="size-4 text-v2-positive-fg" />
                      ) : (
                        <span aria-hidden="true">!</span>
                      )}
                      {row.ok ? row.good : row.bad}
                    </li>
                  ))}
              </ul>
              {uncheckedOnly && (
                <p className="text-[13px] text-v2-text-secondary">
                  Name and unit not checked against the offer letter.{' '}
                  {uncheckedOnly.documentId ? (
                    <a
                      className="text-v2-link underline-offset-4 hover:underline"
                      href={documentFileUrl(uncheckedOnly.documentId)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open the letter to check.
                    </a>
                  ) : (
                    'Open the letter to check.'
                  )}
                </p>
              )}
            </div>
          )}

          {pickerShown && (
            <DateField
              id="flow-date"
              label={has('pick_signing_date') ? 'Signing date' : 'Check again on'}
              value={date}
              onChange={setDate}
              min={today}
              today={today}
            />
          )}

          {needsNote && asking === 'note' && (
            <div className="space-y-1">
              <Label htmlFor="flow-note">
                {has('send_back') ? 'What should sales fix?' : 'What did the banker say?'}
              </Label>
              <Input id="flow-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} />
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {actions
              .filter((entry) => entry.id !== 'edit_offer' && entry.id !== 'save_drafts')
              .map((entry) => button(entry, entry.id === mainId))}
            {card.id === 'says_no_manager' && has('release_or_keep') && (
              <Button type="button" variant="secondary" onClick={() => void choose('keep_trying')}>
                Keep Trying
              </Button>
            )}
            {card.id === 'drafts_saved' && (
              <Button type="button" variant="secondary" onClick={() => setEmails(true)}>
                Open Drafts Again
              </Button>
            )}
          </div>
        </>
      )}
      {summary && (
        <CloseCaseDialog
          open={closing}
          onOpenChange={setClosing}
          booking={booking}
          summary={summary}
          referenceDate={today}
          reportedBy={reviewer}
          onClosed={async () => {
            await run(async () => undefined)
          }}
        />
      )}
    </section>
  )
}
