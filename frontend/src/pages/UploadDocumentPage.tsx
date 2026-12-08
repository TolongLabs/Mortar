/**
 * Upload A Document (`/documents/upload`): drop or pick one file; the server reads it and answers
 * Updated Automatically, Needs Your Check or Could Not Match (UploadResultCard). Files that can
 * never be read (type, size) are refused here first, in plain words, without sending anything.
 */
import { useRef, useState } from 'react'
import { Camera, Upload } from 'lucide-react'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeaderCard } from '@/components/layout/PageHeaderCard'
import { UploadResultCard } from '@/components/documents/UploadResult'
import { Button } from '@/components/ui/button'
import { uploadDocument, type UploadedDocument, type UploadResult } from '@/lib/api'
import { useCases, useSnapshot } from '@/lib/data'
import { heicToJpeg, isHeicFile } from '@/lib/heic'
import { usePersona } from '@/lib/persona'
import { cn } from '@/lib/utils'

const MAX_BYTES = 15 * 1024 * 1024
const ALLOWED = /\.(pdf|jpe?g|png|docx)$/i
const HAS_EXTENSION = /[^.]\.[^.\s]+$/
const REFUSAL = 'Upload a JPG, PNG, PDF or Word file.'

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
    <PageContainer>
      <PageHeaderCard>
        <h1 className="text-[32px] font-semibold leading-[1.16] tracking-[-0.02em] text-foreground">
          Upload A Document
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Mortar reads it and, when the match is clear, updates the booking for you.
        </p>
        <p className="mt-1 text-[13px] text-muted-foreground">Matching only searches bookings you can open.</p>
      </PageHeaderCard>

      <div className="mt-6 flex max-w-3xl flex-col gap-4">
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
          <div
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
              'flex flex-col items-center gap-3 rounded-md border-dashed px-4 py-10 text-center transition-colors duration-[var(--motion-fast)]',
              dragging ? 'border-2 border-ring bg-selected' : 'border border-input bg-card'
            )}
          >
            <Upload aria-hidden="true" className="size-5 text-muted-foreground" />
            <p className="text-sm font-semibold">Drop A File Here, Or Pick One</p>
            {phase.kind === 'reading' ? (
              <p role="status" className="text-[13px] text-muted-foreground">
                Reading {phase.name}…
              </p>
            ) : error ? (
              <p role="alert" className="text-[13px] text-status-danger-fg">
                {error}
              </p>
            ) : (
              <p className="text-[13px] text-muted-foreground">PDF, JPG, PNG Or Word (.docx). Up to 15 MB.</p>
            )}
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <Button
                type="button"
                className="h-11 sm:h-9"
                disabled={phase.kind === 'reading'}
                onClick={() => pickRef.current?.click()}
              >
                Choose A File
              </Button>
              {touch ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="h-11 sm:h-9"
                  disabled={phase.kind === 'reading'}
                  onClick={() => photoRef.current?.click()}
                >
                  <Camera aria-hidden="true" />
                  Take A Photo
                </Button>
              ) : null}
            </div>
          </div>
        )}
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
    </PageContainer>
  )
}
