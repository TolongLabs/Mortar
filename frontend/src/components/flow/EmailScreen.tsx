/**
 * The Blaster-style email screen: banks on the left, the chosen bank's email on the right. Mortar saves drafts only;
 * a person presses Send in their mail app (decision 0005). Before a draft is saved the preview is built here with the
 * same core function the server uses; after saving it shows the server's own draft.
 */
import { useMemo, useState } from 'react'
import { Check, Copy, Download } from 'lucide-react'
import { bankDraft, type Booking } from '@mortar/core'
import { Button } from '@/components/ui/button'
import { flowDraftEmlUrl, flowPapersZipUrl, saveFlowDrafts, type FlowDraft, type FlowView } from '@/lib/api'
import { cn } from '@/lib/utils'

export function EmailScreen({
  booking,
  banks,
  papers,
  senderName,
  mainLabel,
  canDownloadPapers,
  onSaved,
  onBack,
  onError
}: {
  booking: Booking
  banks: (FlowView['banks'][number] & { bankerEmail?: string | null })[]
  /** The papers on file, shown as the attachments; a paper on file with no stored file is named as not attached. */
  papers: FlowView['papers']
  senderName: string
  mainLabel: string
  /** The server offered this person `download_papers`; the zip route refuses everyone else. */
  canDownloadPapers: boolean
  onSaved: () => Promise<void>
  onBack: () => void
  onError: (error: unknown) => void
}) {
  const [selected, setSelected] = useState(0)
  const [saved, setSaved] = useState<Record<string, FlowDraft>>({})
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showMail, setShowMail] = useState(false)

  const attached = useMemo(
    () => papers.filter((entry) => entry.onFile && entry.hasFile).map((entry) => entry.label),
    [papers]
  )
  const notAttached = papers.filter((entry) => entry.onFile && !entry.hasFile).map((entry) => entry.label)
  const drafts = useMemo(
    () =>
      banks.map((entry): FlowDraft => ({
        bank: entry.bank,
        ...bankDraft({
          booking,
          bank: entry.bank,
          bankerName: entry.banker,
          bankerEmail: entry.bankerEmail ?? null,
          senderName,
          papers: attached
        })
      })),
    [banks, booking, senderName, attached]
  )
  // A draft the server already keeps ('draft_saved') counts as saved, after Open Drafts Again and after a reload.
  const isSaved = (bank: string, status?: string) => Boolean(saved[bank]) || status === 'draft_saved'
  const draftOf = (index: number) => saved[banks[index].bank] ?? drafts[index]
  const current = banks[selected] ? draftOf(selected) : undefined

  const save = async (list: typeof banks, all: boolean) => {
    setBusy(true)
    try {
      const { drafts: made } = await saveFlowDrafts(
        booking.id,
        list.map((entry) => ({ bank: entry.bank, banker: entry.banker, bankerEmail: entry.bankerEmail ?? undefined }))
      )
      setSaved((before) => ({ ...before, ...Object.fromEntries(made.map((d) => [d.bank, d])) }))
      if (all) await onSaved()
    } catch (error) {
      onError(error)
    } finally {
      setBusy(false)
    }
  }

  const copyEmail = async () => {
    if (!current) return
    try {
      await navigator.clipboard.writeText(`To: ${current.to}\nSubject: ${current.subject}\n\n${current.body}`)
      setCopied(true)
    } catch {
      onError(new Error('Could Not Copy. Select The Text And Copy It.'))
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
      <div className="space-y-3">
        <ul className="space-y-2" aria-label="Banks">
          {banks.map((entry, index) => {
            const done = isSaved(entry.bank, entry.status)
            return (
              <li
                key={entry.bank}
                className={cn(
                  'flex flex-wrap items-center gap-2 rounded-v2-md border p-3',
                  index === selected ? 'border-v2-text' : 'border-v2-hairline'
                )}
              >
                <Button
                  type="button"
                  variant="ghost"
                  aria-pressed={index === selected}
                  onClick={() => {
                    setSelected(index)
                    setCopied(false)
                  }}
                  className="h-auto min-h-10 w-full min-w-0 flex-col items-start gap-0 whitespace-normal rounded-v2-md py-1 text-left hover:bg-transparent sm:w-auto sm:flex-1"
                >
                  <b className="font-medium">{entry.bank}</b>
                  <small className="text-v2-text-secondary">{entry.banker}, banker</small>
                </Button>
                <span className={cn('text-[13px]', done ? 'text-v2-positive-fg' : 'text-v2-text-secondary')}>
                  {done ? (
                    <>
                      <Check aria-hidden="true" className="mr-1 inline size-3.5" />
                      Saved
                    </>
                  ) : (
                    'Not saved'
                  )}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="max-sm:min-h-10"
                  disabled={busy || done}
                  aria-label={`Save draft for ${entry.bank}`}
                  onClick={() => void save([entry], false)}
                >
                  Save Draft
                </Button>
              </li>
            )
          })}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="accent"
            className="max-sm:min-h-10"
            data-flow-main
            disabled={busy || banks.length === 0}
            onClick={() => void save(banks, true)}
          >
            {mainLabel}
          </Button>
          <Button type="button" variant="ghost" className="max-sm:min-h-10" onClick={onBack}>
            Back
          </Button>
        </div>
      </div>
      {current && (
        <div className="min-w-0 space-y-3" aria-label={`Email preview for ${current.bank}`} role="group">
          <Button
            type="button"
            variant="secondary"
            className="min-h-10 sm:hidden"
            aria-expanded={showMail}
            onClick={() => setShowMail(!showMail)}
          >
            {showMail ? 'Hide The Email' : 'See The Email'}
          </Button>
          <div
            className={cn(
              'rounded-v2-md border border-v2-hairline bg-v2-surface-muted p-4',
              !showMail && 'max-sm:hidden'
            )}
          >
            <p className="text-[12px] text-v2-text-secondary">Email Preview</p>
            <p className="mt-2 break-words text-[14px]">
              <span className="mr-2 text-v2-text-secondary">To</span>
              {current.to || 'No email address yet. Add it in your mail app.'}
            </p>
            <p className="break-words text-[14px]">
              <span className="mr-2 text-v2-text-secondary">Subject</span>
              <strong className="font-medium">{current.subject}</strong>
            </p>
            <pre className="mt-3 whitespace-pre-wrap break-words font-v2-sans text-[14px] leading-6">
              {current.body}
            </pre>
            <ul aria-label="Attachments" className="mt-3 flex flex-wrap gap-2 text-[13px] text-v2-text-secondary">
              {current.attachments.map((name) => (
                <li key={name} className="rounded-full bg-v2-surface px-2 py-0.5">
                  {name}
                </li>
              ))}
            </ul>
            {notAttached.length > 0 && (
              <p className="mt-2 text-[13px] text-v2-text-secondary">
                Not Attached: {notAttached.join(', ')}. Attach them yourself.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {isSaved(current.bank, banks[selected]?.status) ? (
              <Button asChild variant="secondary" size="sm">
                <a href={flowDraftEmlUrl(booking.id, current.bank)} download>
                  <Download aria-hidden="true" /> Download Draft
                </a>
              </Button>
            ) : (
              <Button type="button" variant="secondary" size="sm" disabled>
                <Download aria-hidden="true" /> Download Draft
              </Button>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={() => void copyEmail()}>
              <Copy aria-hidden="true" /> {copied ? 'Copied' : 'Copy Email'}
            </Button>
            {canDownloadPapers && (
              <Button asChild variant="secondary" size="sm">
                <a href={flowPapersZipUrl(booking.id)} download>
                  <Download aria-hidden="true" /> Download Papers
                </a>
              </Button>
            )}
          </div>
          <p className="text-[13px] text-v2-text-secondary">
            Mortar saves drafts only. You press Send in your mail app.
          </p>
        </div>
      )}
    </div>
  )
}
