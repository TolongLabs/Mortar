import { useRef, useState } from 'react'
import { BriefcaseBusiness, CalendarDays, Camera, FileText, Landmark, Lock, Pen, Upload } from 'lucide-react'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { UploadResultCard } from '@/components/documents/UploadResult'
import { Button } from '@/components/ui/button'
import { CARD, WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { uploadDocument, type UploadedDocument, type UploadResult } from '@/lib/api'
import { useCases, useSnapshot } from '@/lib/data'
import { heicToJpeg, isHeicFile } from '@/lib/heic'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'

const MAX_BYTES = 15 * 1024 * 1024
const ALLOWED = /\.(pdf|jpe?g|png|docx)$/i
const HAS_EXTENSION = /[^.]\.[^.\s]+$/
const REFUSAL = 'Upload a JPG, PNG, PDF or Word file.'

// The reader groups these file types by the booking update they record (packages/core/src/documents/decide.ts).
const DOCUMENT_ROWS = [
  { icon: Landmark, name: 'Bank Approval Letter (Letter Of Offer)', record: 'Loan Approved' },
  { icon: CalendarDays, name: 'SPA Appointment Letter', record: 'SPA Appointment Set' },
  { icon: Pen, name: 'Signed SPA', record: 'SPA Signed' },
  { icon: FileText, name: 'Signed Loan Agreement', record: 'Loan Agreement Signed' },
  {
    icon: BriefcaseBusiness,
    name:
      [
        DOCUMENT_LABELS.payslip,
        DOCUMENT_LABELS.epf_statement,
        DOCUMENT_LABELS.employment_letter,
        DOCUMENT_LABELS.bank_statement,
        DOCUMENT_LABELS.ic_copy
      ].join(', ') + ` Or ${DOCUMENT_LABELS.tax_form}`,
    record: 'Documents Received'
  }
]

type Phase =
  | { kind: 'idle'; error?: string }
  | { kind: 'reading'; name: string }
  | { kind: 'result'; document: UploadedDocument; result: UploadResult }

export function UploadDocumentPage() {
  const { snapshot, refresh } = useSnapshot()
  const cases = useCases()
  const { profile } = usePersona()
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [dragging, setDragging] = useState(false)
  const pickRef = useRef<HTMLInputElement>(null)
  const photoRef = useRef<HTMLInputElement>(null)
  const touch = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches

  // A ref, so a second drop in the same tick as the first is also ignored.
  const reading = useRef(false)

  async function take(file: File | undefined) {
    if (!file || reading.current) return
    const heic = isHeicFile(file)
    if (!heic && HAS_EXTENSION.test(file.name) && !ALLOWED.test(file.name)) {
      return setPhase({ kind: 'idle', error: REFUSAL })
    }
    if (!heic && file.size > MAX_BYTES) {
      // Rounded up to one decimal, so 15.02 MB never reads as "15 MB. Limit Is 15 MB."
      const mb = Math.ceil((file.size / (1024 * 1024)) * 10) / 10
      return setPhase({ kind: 'idle', error: `Too Big: ${mb} MB. Limit Is 15 MB.` })
    }
    reading.current = true
    setPhase({ kind: 'reading', name: file.name })
    try {
      const ready = heic ? await heicToJpeg(file) : file
      if (heic && ready.size > MAX_BYTES) {
        const mb = Math.ceil((ready.size / (1024 * 1024)) * 10) / 10
        return setPhase({ kind: 'idle', error: `Too Big: ${mb} MB. Limit Is 15 MB.` })
      }
      const { document, result } = await uploadDocument(ready)
      setPhase({ kind: 'result', document, result })
      if (result.outcome !== 'no_match') void refresh()
    } catch (e) {
      setPhase({ kind: 'idle', error: e instanceof Error ? e.message : 'Something Went Wrong. Try Again.' })
    } finally {
      reading.current = false
    }
  }

  const reset = () => setPhase({ kind: 'idle' })
  const error = phase.kind === 'idle' ? phase.error : undefined

  return (
    <div className="flex min-w-0 flex-col gap-8 p-2 font-v2-sans text-v2-text">
      <HeroCard
        image="intake"
        numeral="00"
        title="Upload Document"
        meta="Mortar reads it and, when the match is clear, updates the booking for you."
        className="max-sm:[&_h1]:whitespace-normal max-sm:[&_p]:self-start max-sm:[&_p]:text-right max-sm:[&_p]:whitespace-normal"
      />

      <div className="@container px-2 pb-10 lg:px-6">
        <div className="grid grid-cols-1 items-start gap-4 @min-[55rem]:grid-cols-[minmax(0,2.07fr)_minmax(22rem,1fr)] @min-[65rem]:grid-cols-[minmax(0,2.07fr)_minmax(min-content,1fr)]">
          {phase.kind === 'result' ? (
            <UploadResultCard
              key={phase.document.id}
              document={phase.document}
              result={phase.result}
              bookings={snapshot?.bookings ?? []}
              applications={snapshot?.applications ?? []}
              cases={cases}
              today={snapshot?.meta.referenceDate ?? new Date().toLocaleDateString('en-CA')}
              reviewer={profile.name}
              onAnother={reset}
              onChanged={refresh}
            />
          ) : (
            <section
              aria-labelledby="upload-drop-title"
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                void take(e.dataTransfer.files[0])
              }}
              className={cn(
                CARD,
                'flex min-h-70 min-w-0 flex-col items-center justify-center self-stretch border-dashed px-4 py-8 text-center transition-colors duration-[var(--motion-fast)] motion-reduce:transition-none',
                dragging ? 'border-v2-focus bg-v2-hover' : 'border-v2-strong'
              )}
            >
              <span className="mb-5 flex size-12 items-center justify-center rounded-v2-md bg-v2-tint-lavender">
                <Upload aria-hidden="true" className="size-5" />
              </span>
              <h2 id="upload-drop-title" className="text-[17px] font-medium leading-6 tracking-[-0.01em]">
                Drop A File Here, Or Pick One
              </h2>
              {phase.kind === 'reading' ? (
                <p
                  role="status"
                  className="mt-1 max-w-full wrap-anywhere text-[13px] leading-[18px] text-v2-text-muted"
                >
                  Reading {phase.name}…
                </p>
              ) : error ? (
                <p role="alert" className="mt-1 max-w-full wrap-anywhere text-[13px] leading-[18px] text-v2-danger-fg">
                  {error}
                </p>
              ) : (
                <p className="mt-1 text-[13px] leading-[18px] text-v2-text-muted">
                  PDF, JPG, PNG Or Word (.docx). Up to 15 MB.
                </p>
              )}
              <Button
                type="button"
                variant="ghost"
                className="mt-5 rounded-full bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-offset-2 focus-visible:ring-offset-v2-surface disabled:bg-v2-surface-muted disabled:text-v2-text-muted motion-reduce:transition-none"
                disabled={phase.kind === 'reading'}
                onClick={() => pickRef.current?.click()}
              >
                Choose A File
              </Button>
              {touch ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-2 rounded-full text-v2-text"
                  disabled={phase.kind === 'reading'}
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
          )}

          <WidgetCard title="What Mortar Reads" className="gap-3 p-5">
            <dl className="flex flex-col gap-2">
              {DOCUMENT_ROWS.map(({ icon: Icon, name, record }) => (
                <div
                  key={name}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-1.5 @min-[65rem]:grid-cols-[minmax(max-content,1fr)_max-content]"
                >
                  <dt className="flex items-start gap-1.5 text-[13px] leading-4 tracking-[-0.01em]">
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    <span>{name}</span>
                  </dt>
                  <dd className="text-right text-[12px] leading-4 text-v2-text-secondary">{record}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 v2-body text-v2-text">
              Clear matches update the booking. Anything Mortar is unsure of waits for your check.
            </p>
          </WidgetCard>
        </div>
        <input
          ref={pickRef}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,.docx,.heic,.heif"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            void take(e.target.files?.[0])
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
              void take(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        ) : null}
      </div>
    </div>
  )
}
