/**
 * The Do This Now card of the simple booking flow. The server decides the card and which actions this person may take
 * (contracts/FROZEN.md); this component only draws them. The action with `main: true` is the one coral button
 * (`data-flow-main`); every other action is quiet. A 403 or 409 from the server is shown as its plain sentence.
 */
import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { Check, Copy, Download, Upload } from 'lucide-react'
import { earliestReminderDay, missingMessage, type Booking, type CaseSummary } from '@mortar/core'
import { formatRm } from '@/components/case/format'
import { DateField } from '@/components/bookings/DateField'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Swap } from '@/components/ui/arrive'
import { Fold } from '@/components/ui/fold'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CloseCaseDialog } from '@/components/case-v2/CloseCaseDialog'
import { StepCard, type StepOwner } from '@/components/case-v2/StepCard'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import {
  decideFlow,
  documentFileUrl,
  editFlowOffer,
  everyBankerNamed,
  flowPapersZipUrl,
  markFlowSent,
  reviewEvent,
  resendFlowSpa,
  reviewFlowSpa,
  setFlowSigningDate,
  type FlowActionId,
  type FlowView
} from '@/lib/api'
import { EmailScreen } from './EmailScreen'
import { OfferPanel, offerIsComplete } from './OfferPanel'
import { stepWords } from './stepWords'

type Item = FlowView['actions'][number]

/** Actions that act on the picked offer. */
const ON_THE_OFFER: ReadonlySet<FlowActionId> = new Set([
  'decide_offer',
  'pick_bank',
  'wait',
  'pick_wait_date',
  'better_rate',
  'says_no'
])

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
  onError,
  error,
  stepRef,
  owner,
  more,
  reading,
  onFiles,
  onRecord,
  onFinancing,
  className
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
  /** The last failure, said again over the page while the emails cover it. */
  error: string | null
  /** The card, which takes the focus once a check is settled. */
  stepRef: RefObject<HTMLElement | null>
  /** Whose step it is: the coral button is theirs, and the ink one anybody else's who may act. */
  owner: StepOwner | null
  more?: ReactNode
  /** Files are being read. */
  reading: boolean
  /** The page takes a drop anywhere on it, so it reads the files. */
  onFiles: (files: FileList) => void
  /** Opens Record An Update, for a step that is done by phone. */
  onRecord?: () => void
  /** Opens Financing Risk in Details. */
  onFinancing: () => void
  className?: string
}) {
  const { card, actions, offers } = view
  const files = useRef<HTMLInputElement>(null)
  // The button that opened Close Case is gone once the view reloads, so focus comes back to the card.
  const cardRef = stepRef
  const [ticked, setTicked] = useState<Record<string, boolean>>({})
  const [offerId, setOfferId] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [asking, setAsking] = useState<'note' | 'date' | null>(null)
  const [date, setDate] = useState('')
  const [extra, setExtra] = useState<FlowView['banks']>([])
  const [emailOf, setEmailOf] = useState<Record<string, string>>({})
  const [bankerOf, setBankerOf] = useState<Record<string, string>>({})
  const [newBank, setNewBank] = useState('')
  const [closing, setClosing] = useState(false)
  const awaitingRelease = useRef(false)
  const [copied, setCopied] = useState(false)
  // The banks the email screen was opened with: a reload of the view must not change them under the person.
  const [mailing, setMailing] = useState<FlowView['banks']>(() => (emails ? view.banks : []))

  const cardOffers = offers.filter((offer) => card.offerIds.includes(offer.id))
  const picked = cardOffers.find((offer) => offer.id === offerId)
  // The offer this person picked was replaced while the page was open. Never move the pick to another bank by itself.
  const pickAgain = offerId !== null && !picked && cardOffers.length > 1
  const chosen = picked ?? (pickAgain ? undefined : cardOffers[0])
  const has = (id: FlowActionId) => actions.some((entry) => entry.id === id)
  const allBanks = [...view.banks, ...extra.filter((e) => !view.banks.some((b) => b.bank === e.bank))]
  const banks = allBanks
    .filter((entry) => ticked[entry.bank] ?? true)
    .map((entry) => ({
      ...entry,
      banker: bankerOf[entry.bank]?.trim() || entry.banker,
      bankerEmail: emailOf[entry.bank]?.trim() || entry.bankerEmail || undefined
    }))
  const needsDate = has('pick_wait_date') || has('pick_signing_date')
  const dateFirst = card.id === 'pick_wait_date' || card.id === 'pick_signing_date'
  // On the ask-again card the person picking Keep Waiting chooses the next check date; elsewhere a date is
  // needed only when the server could not work one out from the current offers.
  const waitNeedsDate = has('wait') && (card.id === 'wait_ask_again' || earliestReminderDay(cardOffers, today) === null)
  const pickerShown = (needsDate && (dateFirst || asking === 'date')) || (asking === 'date' && waitNeedsDate)
  const needsNote = has('send_back')
  // At most one coral button, whatever the server lists.
  const mainEntry = actions.find((entry) => entry.main)
  const mainId = mainEntry?.id
  const lead = owner?.mine ? 'accent' : 'primary'

  const openEmails = () => {
    setMailing(banks)
    setEmails(true)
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
        return openEmails()
      case 'mark_sent':
        return run(() =>
          markFlowSent(
            booking.id,
            view.banks.filter((entry) => entry.status === 'draft_saved').map(({ bank, banker }) => ({ bank, banker }))
          )
        )
      case 'decide_offer':
      case 'pick_bank':
        return choose('says_yes')
      case 'wait':
        return waitNeedsDate && date === ''
          ? setAsking('date')
          : choose('wait', waitNeedsDate && date !== '' ? { until: date } : undefined)
      case 'better_rate':
        return choose('better_rate')
      case 'says_no':
        return choose('says_no')
      case 'release_or_keep':
        awaitingRelease.current = true
        return void setClosing(true)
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
        cardRef.current?.querySelector<HTMLInputElement>('[aria-label^="Bank:"]')?.focus()
        return
      case 'review_financing':
        return onFinancing()
      case 'call_banker':
      case 'open_case':
        return onRecord?.()
      case 'download_papers':
      case 'save_drafts':
        return
    }
  }

  const disabledFor = (entry: Item): boolean => {
    if (reading) return true
    if (pickAgain && ON_THE_OFFER.has(entry.id)) return true
    if (entry.id === 'decide_offer' || entry.id === 'pick_bank') return !offerIsComplete(chosen)
    if (entry.id === 'review_drafts') return !everyBankerNamed(banks)
    if (entry.id === 'wait') return waitNeedsDate && pickerShown && date === ''
    if (entry.id === 'pick_wait_date' || entry.id === 'pick_signing_date') return pickerShown && date === ''
    if (entry.id === 'send_back') return asking === 'note' && note.trim() === ''
    return false
  }

  const labelFor = (entry: Item): string =>
    entry.id === 'review_drafts' && card.id === 'ready_to_submit'
      ? `Submit To ${banks.length} ${banks.length === 1 ? 'Bank' : 'Banks'}`
      : entry.id === 'call_banker'
        ? 'Record The Answer'
        : entry.id === 'open_case'
          ? 'Record An Update'
          : entry.label

  const button = (entry: Item, main: boolean) => {
    // With the emails open, their own Save is the one main button.
    const isMain = main && !emails
    const label = labelFor(entry)
    if (entry.id === 'download_papers') {
      return (
        <Button
          key={entry.id}
          asChild
          variant={isMain ? lead : 'secondary'}
          {...(isMain ? { 'data-flow-main': '' } : {})}
        >
          <a href={flowPapersZipUrl(booking.id)} download>
            <Download aria-hidden="true" /> {label}
          </a>
        </Button>
      )
    }
    return (
      <Button
        key={entry.id}
        {...(isMain ? { 'data-flow-main': '' } : {})}
        type="button"
        variant={isMain ? lead : 'secondary'}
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

  const spa = view.spaDraft
  const showSpa = Boolean(spa) && ['spa_review', 'spa_with_legal', 'sent_back'].includes(card.id)
  const amountKnown = (spa?.fields.loanAmountRm ?? 0) > 0
  const accepted = showSpa ? (spa?.accepted ?? null) : null
  const uncheckedOnly =
    showSpa && (accepted === null || accepted.nameUnit === 'unverified')
      ? { documentId: accepted?.documentId ?? null }
      : undefined
  // While a bank only asks for papers, the hint speaks of papers, not the offer letter.
  const offerCard = (card.step === 'banks' || card.step === 'offer') && card.id !== 'bank_wants_more'
  const uploads = has('drop_papers') || has('send_more_papers') || has('drop_signed_spa')
  const words = stepWords(card, {
    first: booking.buyer.name.trim().split(/\s+/)[0] || 'The Buyer',
    papersIn: view.papers.filter((entry) => entry.onFile).length,
    papersAll: view.papers.length,
    banks: view.banks.filter((entry) => entry.status === 'Deciding').map((entry) => entry.bank)
  })
  const bankers = ['bank_slow', 'better_rate_waiting'].includes(card.id)
    ? view.banks
        .filter((entry) => entry.banker)
        .map((entry) => `${entry.banker}, banker at ${entry.bank}`)
        .join('; ')
    : ''

  return (
    <>
      <StepCard
        ref={cardRef}
        data-testid="flow-card"
        className={className}
        owner={card.id === 'signed' || card.id === 'closed' ? null : owner}
        title={card.id === 'signed' || card.id === 'closed' ? 'Done' : actions.length === 0 ? 'Next Step' : undefined}
        more={more}
        headline={words.headline}
        sub={words.sub}
        hint={
          reading
            ? 'Reading the files...'
            : uploads
              ? offerCard
                ? 'Got the offer letter? Drop it anywhere on this page.'
                : 'Or drop the files anywhere on this page.'
              : undefined
        }
        actions={
          <>
            {actions
              .filter((entry) => entry.id !== 'save_drafts' && (entry.id !== 'edit_offer' || entry === mainEntry))
              .map((entry) => button(entry, entry.id === mainId))}
            {card.id === 'says_no_manager' && has('release_or_keep') && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  awaitingRelease.current = false
                  void choose('keep_trying')
                }}
              >
                Keep Trying
              </Button>
            )}
            {card.id === 'drafts_saved' && (
              <Button type="button" variant="secondary" onClick={openEmails}>
                Open Drafts Again
              </Button>
            )}
          </>
        }
      >
        <Swap id={card.id} className="space-y-3 empty:hidden">
          {card.note && (
            <p className="rounded-v2-md bg-v2-surface-muted px-4 py-3 text-[14px] leading-5">
              Legal's note: {card.note}
            </p>
          )}
          {bankers && <p className="text-[14px] leading-5 text-v2-text-secondary">{bankers}</p>}
          {card.missing.length > 1 && (
            <ul className="flex flex-wrap gap-2" aria-label="Missing papers">
              {card.missing.map((entry) => (
                <li
                  key={entry.document}
                  className="rounded-full border border-dashed border-v2-strong px-3 py-1.5 text-[13px] leading-4"
                >
                  {entry.label}
                </li>
              ))}
            </ul>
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
              if (event.target.files?.length) onFiles(event.target.files)
              event.target.value = ''
            }}
          />

          {card.id === 'ready_to_submit' && (
            <div className="space-y-3">
              <ul className="space-y-1.5" aria-label="Banks to submit to">
                {allBanks.map((entry) => (
                  <li key={entry.bank} className="flex flex-wrap items-center gap-2">
                    <Checkbox
                      id={`bank-${entry.bank}`}
                      checked={ticked[entry.bank] ?? true}
                      onCheckedChange={(on) => setTicked((before) => ({ ...before, [entry.bank]: on === true }))}
                    />
                    <Label
                      htmlFor={`bank-${entry.bank}`}
                      className="flex min-h-9 min-w-32 flex-1 items-center pointer-coarse:min-h-11 sm:w-44 sm:flex-none"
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
                    {entry.banker.trim() === '' && (
                      <Input
                        aria-label={`Banker for ${entry.bank}`}
                        placeholder="Banker"
                        value={bankerOf[entry.bank] ?? ''}
                        onChange={(event) => setBankerOf((before) => ({ ...before, [entry.bank]: event.target.value }))}
                        className="h-9 min-w-0 flex-1 sm:max-w-72"
                      />
                    )}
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

          {pickAgain && (
            <p role="status" className="text-[15px]">
              That offer changed. Pick an offer again.
            </p>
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
                  : amountKnown
                    ? `${spa.fields.bank}: loan ${formatRm(spa.fields.loanAmountRm ?? 0)}`
                    : `${spa.fields.bank}: loan amount not read from the offer, check it`}
              </p>
              <ul className="space-y-2" aria-label="eSPA checks">
                {[
                  {
                    ok: accepted?.nameUnit === 'match' && !spa.problems.includes('name_unit'),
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
                  // An unread amount proves nothing about the price, so it earns no tick.
                  .filter((row) => amountKnown || spa.fields.bank === 'Cash' || !row.good.startsWith('The loan'))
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

          <Fold key={`date-${card.id}`} open={pickerShown} className="mb-0">
            <div className="pb-5">
              <DateField
                id="flow-date"
                label={has('pick_signing_date') ? 'Signing Date' : 'Check Again On'}
                value={date}
                onChange={setDate}
                min={today}
                today={today}
              />
            </div>
          </Fold>

          <Fold key={`note-${card.id}`} open={needsNote && asking === 'note'} className="mb-0">
            <div className="space-y-1 pb-5">
              <Label htmlFor="flow-note">What Should Sales Fix?</Label>
              <Input id="flow-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={300} />
            </div>
          </Fold>
        </Swap>
      </StepCard>
      {/* The emails need the room of a whole window, so they open over the page and never stretch it. */}
      <Dialog open={emails} onOpenChange={setEmails}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-[1040px] grid-cols-1 gap-5 overflow-y-auto rounded-v2-lg border-v2-hairline bg-v2-surface font-v2-sans">
          <div className="space-y-1 pr-10">
            <DialogTitle>{mailing.length === 1 ? 'Check The Email' : `Check The ${mailing.length} Emails`}</DialogTitle>
            <DialogDescription>
              Save {mailing.length === 1 ? 'it as a draft' : 'them as drafts'}. Mortar never sends an email.
            </DialogDescription>
          </div>
          {error && (
            <p role="alert" className="text-[14px] leading-5 text-v2-danger-fg">
              {error}
            </p>
          )}
          <EmailScreen
            booking={booking}
            banks={mailing}
            papers={view.papers}
            senderName={senderName}
            mainLabel={`Save All ${mailing.length} As Drafts`}
            canDownloadPapers={has('download_papers')}
            onSaved={async () => {
              await run(async () => undefined)
              setEmails(false)
            }}
            onBack={() => setEmails(false)}
            onError={onError}
          />
        </DialogContent>
      </Dialog>
      {summary && (
        <CloseCaseDialog
          open={closing}
          onOpenChange={setClosing}
          booking={booking}
          summary={summary}
          referenceDate={today}
          reportedBy={reviewer}
          returnFocusTo={() => cardRef.current}
          onClosed={async () => {
            if (awaitingRelease.current) {
              awaitingRelease.current = false
              await choose('release')
            } else {
              await run(async () => undefined)
            }
          }}
        />
      )}
    </>
  )
}
