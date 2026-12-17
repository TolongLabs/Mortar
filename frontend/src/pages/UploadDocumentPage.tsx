import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Camera, Lock, Upload } from 'lucide-react'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { BringInList, type BringInItem } from '@/components/documents/BringInList'
import { loadSample, SAMPLE_DOCUMENTS, UseSampleButton, type SampleFile } from '@/components/samples/samples'
import { Button } from '@/components/ui/button'
import { CARD, WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { uploadDocument, uploadText } from '@/lib/api'
import { useCases, useSnapshot } from '@/lib/data'
import { heicToJpeg, isHeicFile } from '@/lib/heicToJpeg'
import { usePageNumeral, usePersona } from '@/lib/persona'
import { activeProfileId } from '@/lib/session'
import { cn } from '@/lib/utils'

const MAX_BYTES = 15 * 1024 * 1024
const ALLOWED = /\.(pdf|jpe?g|png|docx)$/i
const HAS_EXTENSION = /\.[^./\\]+$/
const MAX_TEXT = 20_000
const REFUSAL = 'Upload a JPG, PNG, PDF or Word file.'

// The reader groups these file types by the booking update they record (packages/core/src/documents/decide.ts),
// listed in the order a case moves through them. `check` marks the updates that always wait for a person.
const DOCUMENT_ROWS = [
  {
    name:
      [
        DOCUMENT_LABELS.payslip,
        DOCUMENT_LABELS.epf_statement,
        DOCUMENT_LABELS.employment_letter,
        DOCUMENT_LABELS.bank_statement,
        DOCUMENT_LABELS.ic_copy
      ].join(', ') + ` Or ${DOCUMENT_LABELS.tax_form}`,
    record: 'Documents Received',
    check: false
  },
  { name: 'Bank Approval Letter (Letter Of Offer)', record: 'Loan Approved', check: true },
  { name: 'SPA Appointment Letter', record: 'SPA Appointment Set', check: false },
  { name: 'Signed SPA', record: 'SPA Signed', check: true },
  { name: 'Signed Loan Agreement', record: 'Loan Agreement Signed', check: false }
]

const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something Went Wrong. Try Again.')

/** The refusal for a file the browser can already tell the server will refuse, or null. */
function fileProblem(file: File): { pill: string; error: string } | null {
  if (HAS_EXTENSION.test(file.name) && !ALLOWED.test(file.name) && !isHeicFile(file))
    return { pill: 'Wrong File Type', error: REFUSAL }
  if (file.size > MAX_BYTES) {
    // Rounded up to one decimal, so 15.02 MB never reads as "15 MB. Limit Is 15 MB."
    const mb = Math.ceil((file.size / (1024 * 1024)) * 10) / 10
    return { pill: 'Too Big', error: `Too Big: ${mb} MB. Limit Is 15 MB.` }
  }
  return null
}

export function UploadDocumentPage() {
  const numeral = usePageNumeral('/documents/upload')
  const { snapshot, refresh } = useSnapshot()
  const cases = useCases()
  const { profile } = usePersona()
  const location = useLocation()
  const navigate = useNavigate()
  const [items, setItems] = useState<BringInItem[]>([])
  const [message, setMessage] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [dragging, setDragging] = useState(false)
  const [loadingSample, setLoadingSample] = useState(false)
  const pickRef = useRef<HTMLInputElement>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches

  // A ref, so a second drop in the same tick as the first is queued behind it instead of racing it.
  const queue = useRef<Promise<void>>(Promise.resolve())
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const counter = useRef(0)
  const handedKey = useRef('')

  /** One at a time: each item waits for the one before it. */
  const run = useCallback(
    (name: string, send: () => ReturnType<typeof uploadDocument>, sample?: SampleFile) => {
      const id = `in-${++counter.current}`
      const queuedProfileId = activeProfileId()
      const patch = (change: Partial<BringInItem>) =>
        setItems((all) => all.map((i) => (i.id === id ? { ...i, ...change } : i)))
      setItems((all) => [...all, { id, name, state: 'waiting', sample }])
      queue.current = queue.current.then(async () => {
        if (!mounted.current || activeProfileId() !== queuedProfileId) {
          patch({ state: 'failed', error: 'Profile changed. Bring it in again.' })
          return
        }
        patch({ state: 'reading' })
        try {
          const { document, result } = await send()
          patch({ state: 'done', document, result })
          if (result.outcome !== 'no_match') void refresh()
        } catch (e) {
          patch({ state: 'failed', error: messageOf(e) })
        }
      })
    },
    [refresh]
  )

  const take = useCallback(
    (files: File[], samples?: Map<File, SampleFile>) => {
      setMessage(null)
      for (const file of files) {
        const problem = fileProblem(file)
        if (problem) {
          const id = `in-${++counter.current}`
          setItems((all) => [
            ...all,
            { id, name: file.name, state: 'failed', error: problem.error, pill: problem.pill }
          ])
        } else {
          run(
            file.name,
            async () => uploadDocument(isHeicFile(file) ? await heicToJpeg(file) : file),
            samples?.get(file)
          )
        }
      }
    },
    [run]
  )

  // The sidebar slot hands files over in router state; take them once, then clear the state.
  const handed = (location.state as { bringIn?: { files?: File[] } } | null)?.bringIn?.files
  useEffect(() => {
    if (!handed?.length || handedKey.current === location.key) return
    handedKey.current = location.key
    queueMicrotask(() => take(handed))
    navigate(location.pathname, { replace: true, state: null })
  }, [handed, location.key, location.pathname, navigate, take])

  async function loadSamples() {
    setLoadingSample(true)
    try {
      const files = await Promise.all(SAMPLE_DOCUMENTS.map(loadSample))
      if (mounted.current) take(files, new Map(files.map((file, i) => [file, SAMPLE_DOCUMENTS[i]])))
    } catch (e) {
      const id = `in-${++counter.current}`
      setItems((all) => [...all, { id, name: 'Sample Files', state: 'failed', error: messageOf(e) }])
    } finally {
      if (mounted.current) setLoadingSample(false)
    }
  }

  function sendText() {
    const value = text.trim()
    if (!value) return setMessage('Paste a message first.')
    if (value.length > MAX_TEXT) return setMessage('That message is too long. Paste 20,000 characters or fewer.')
    setMessage(null)
    setText('')
    run('Pasted Message', () => uploadText(value))
  }

  return (
    <div className="flex min-w-0 flex-col gap-8 p-2 font-v2-sans text-v2-text">
      <HeroCard
        image="intake"
        numeral={numeral}
        title="Upload Document"
        meta="Files and pasted messages, matched to their booking."
        className="max-sm:[&_h1]:whitespace-normal max-sm:[&_p]:self-start max-sm:[&_p]:text-right max-sm:[&_p]:whitespace-normal"
      />

      <div className="@container px-2 pb-10 lg:px-6">
        <div className="mx-auto grid max-w-[80rem] grid-cols-1 items-stretch gap-4 @min-[55rem]:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-4">
            <section
              data-tour="upload-drop"
              aria-labelledby="upload-drop-title"
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                take([...e.dataTransfer.files])
              }}
              className={cn(
                CARD,
                'flex min-h-56 min-w-0 flex-col items-center justify-center border-dashed px-4 py-8 text-center transition-colors duration-[var(--motion-fast)] motion-reduce:transition-none',
                dragging ? 'border-v2-focus bg-v2-hover' : 'border-v2-strong'
              )}
            >
              <span className="mb-5 flex size-12 items-center justify-center rounded-v2-md bg-v2-tint-lavender">
                <Upload aria-hidden="true" className="size-5" />
              </span>
              <h2 id="upload-drop-title" className="text-[17px] font-medium leading-6 tracking-[-0.01em]">
                Drop Files Here, Or Pick Them
              </h2>
              <p className="mt-1 text-[13px] leading-[18px] text-v2-text-muted">
                PDF, JPG, PNG Or Word (.docx). Up to 15 MB each. Pick as many as you like.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="rounded-full bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-offset-2 focus-visible:ring-offset-v2-surface disabled:bg-v2-surface-muted disabled:text-v2-text-muted motion-reduce:transition-none"
                  onClick={() => pickRef.current?.click()}
                >
                  Choose Files
                </Button>
                <UseSampleButton
                  onClick={() => void loadSamples()}
                  disabled={loadingSample || items.some((i) => i.state === 'waiting' || i.state === 'reading')}
                />
              </div>
              {touch ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-2 rounded-full text-v2-text"
                  onClick={() => photoRef.current?.click()}
                >
                  <Camera aria-hidden="true" />
                  Take A Photo
                </Button>
              ) : null}
              <p className="mt-4 flex items-center gap-2 text-[12px] leading-4 text-v2-text-muted">
                <Lock aria-hidden="true" className="size-3.5 shrink-0" />
                Matching only searches bookings you can open.
              </p>
            </section>

            <section aria-labelledby="paste-title" className={cn(CARD, 'flex min-w-0 flex-1 flex-col gap-3 p-5')}>
              <h2 id="paste-title" className="text-[15px] font-medium leading-5">
                Or Paste A Message
              </h2>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={4}
                aria-label="Message To Read"
                placeholder="Paste a WhatsApp message from a buyer, bank or lawyer"
                className="min-h-28 w-full flex-1 resize-none rounded-v2-md border border-v2-strong bg-v2-surface p-3 text-[14px] leading-5 text-v2-text focus-visible:outline-2 focus-visible:outline-v2-focus"
              />
              {message ? (
                <p role="alert" className="text-[13px] leading-[18px] text-v2-danger-fg">
                  {message}
                </p>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                className="self-start rounded-full bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover disabled:bg-v2-surface-muted disabled:text-v2-text-muted"
                disabled={!text.trim()}
                onClick={sendText}
              >
                Read This Message
              </Button>
            </section>

            {items.length > 0 ? (
              <div className="py-1">
                <BringInList
                  items={items}
                  bookings={snapshot?.bookings ?? []}
                  applications={snapshot?.applications ?? []}
                  cases={cases}
                  today={snapshot?.meta.referenceDate ?? new Date().toLocaleDateString('en-CA')}
                  reviewer={profile.name}
                  onRemove={(id) => setItems((all) => all.filter((i) => i.id !== id))}
                  onChanged={refresh}
                />
              </div>
            ) : null}
          </div>

          <WidgetCard
            title="What Mortar Reads"
            className="gap-3 self-start p-5 @min-[55rem]:sticky @min-[55rem]:top-6 @min-[55rem]:p-6"
          >
            <p className="-mt-1 mb-3 text-[13px] leading-[18px] text-v2-text-secondary">
              Which paper moves a case to which step.
            </p>
            <ol className="relative flex flex-col gap-3 before:absolute before:bottom-4 before:left-4 before:top-4 before:w-0.5 before:-translate-x-1/2 before:bg-v2-strong before:content-['']">
              {DOCUMENT_ROWS.map(({ name, record, check }, i) => (
                <li key={name} className="relative grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'z-10 flex size-8 items-center justify-center rounded-full bg-v2-surface text-[13px] font-semibold tabular-nums ring-2 ring-inset',
                      check ? 'text-v2-text-accent ring-v2-accent' : 'ring-v2-strong'
                    )}
                  >
                    {i + 1}
                  </span>
                  <dl className="min-w-0">
                    <div className="flex min-w-0 flex-col gap-0.5 rounded-v2-md bg-v2-surface-muted px-3.5 py-2.5">
                      <dt className="order-2 text-[13px] leading-[18px] tracking-[-0.01em]">
                        <span>{name}</span>
                      </dt>
                      <dd className="order-1 text-[14px] leading-5 text-v2-text-secondary">
                        <span className="text-[13px] text-v2-text-muted">Moves the case to</span>{' '}
                        <b className="font-medium text-v2-text">{record}</b>
                        {check ? (
                          <span className="mt-1 block w-fit rounded-full bg-v2-data-lavender-soft px-2.5 py-0.5 text-[12px] font-medium leading-4 text-v2-text">
                            Waits for your check
                          </span>
                        ) : null}
                      </dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ol>
            <p className="mt-2 rounded-v2-md bg-v2-tint-lavender px-3.5 py-3 v2-body text-v2-text">
              Clear matches update the booking. Loan approvals, signed SPAs and unclear papers wait for your check.
            </p>
          </WidgetCard>
        </div>
        <input
          ref={pickRef}
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,.docx,.heic,.heif"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            take([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
        {touch ? (
          <input
            ref={photoRef}
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              take([...(e.target.files ?? [])])
              e.target.value = ''
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
