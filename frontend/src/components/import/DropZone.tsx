import { useId, useRef, useState, type ReactNode } from 'react'
import { FileSpreadsheet, Lock, Upload, X } from 'lucide-react'
import { CARD } from '@/components/v2/Card'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { loadSample, PreviewSampleLink, UseSampleButton, type SampleFile } from '@/components/samples/samples'
import { sheetKind } from './readSheetFile'

const ACCEPT = '.xlsx,.csv'
const MAX_BYTES = 10 * 1024 * 1024

function readableSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function DropZone({
  onFile,
  detail,
  badge,
  sample,
  children,
  className
}: {
  onFile?: (file: File | null) => void
  /** What the page found in the held file, e.g. `146 Rows Read`; the size shows until then. */
  detail?: ReactNode
  /** A status pill beside the file, e.g. `3 To Review`. */
  badge?: ReactNode
  /** A bundled demo file; adds a Fill An Example button that feeds it through the same path as a picked file. */
  sample?: SampleFile
  children?: ReactNode
  className?: string
}) {
  const [dragging, setDragging] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [fromSample, setFromSample] = useState(false)
  const [loadingSample, setLoadingSample] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const headingId = useId()
  const describedBy = useId()

  function accept(next: File | null, sampled = false) {
    if (next && !sheetKind(next.name)) {
      setError('Only XLSX Or CSV Files Can Be Read. Save The Sheet In One Of Those Formats.')
      return
    }
    if (next && next.size > MAX_BYTES) {
      setError(`That File Is ${readableSize(next.size)}. The Limit Is 10 MB.`)
      return
    }
    setError(null)
    setFile(next)
    setFromSample(sampled && next !== null)
    onFile?.(next)
  }

  async function loadAndAccept() {
    if (!sample) return
    setLoadingSample(true)
    try {
      accept(await loadSample(sample), true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The example could not be loaded. Try again.')
    } finally {
      setLoadingSample(false)
    }
  }

  function clear() {
    accept(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  if (file) {
    return (
      <div className={cn(CARD, 'flex flex-wrap items-center gap-3 p-4', className)}>
        <FileSpreadsheet aria-hidden="true" className="size-5 shrink-0 text-v2-text-muted" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{file.name}</p>
          <p role="status" className="text-[13px] text-v2-text-muted tabular-nums">
            {detail ?? readableSize(file.size)}
          </p>
        </div>
        {badge}
        {fromSample && sample && <PreviewSampleLink sample={sample} />}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="motion-reduce:transition-none motion-reduce:active:scale-100"
          onClick={clear}
          aria-label={`Remove ${file.name}`}
        >
          <X aria-hidden="true" className="size-4" />
          Remove
        </Button>
        {children && (
          <div className="flex w-full flex-wrap items-center gap-1 border-t border-v2-hairline pt-2">{children}</div>
        )}
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <section
        data-tour="import-drop"
        aria-labelledby={headingId}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          accept(e.dataTransfer.files[0] ?? null)
        }}
        className={cn(
          CARD,
          'flex min-h-[280px] flex-col items-center justify-center gap-5 border-dashed px-4 py-8 text-center transition-colors duration-[var(--motion-fast)] motion-reduce:transition-none',
          dragging ? 'border-v2-focus bg-v2-hover' : 'border-v2-strong'
        )}
      >
        <div className="grid size-12 place-items-center rounded-v2-md bg-v2-tint-lavender">
          <Upload aria-hidden="true" className="size-5" />
        </div>
        <div>
          <h2 id={headingId} className="text-[17px] font-medium leading-6 tracking-[-0.01em]">
            {dragging ? 'Release To Add The File' : 'Drop The Booking Sheet'}
          </h2>
          <p id={describedBy} className="mt-1 text-[13px] leading-[18px] text-v2-text-muted">
            XLSX Or CSV, Up To 10 MB
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1">
          <Button
            type="button"
            variant="accent"
            size="default"
            data-tour="import-choose-file"
            aria-describedby={describedBy}
            onClick={() => inputRef.current?.click()}
            className="motion-reduce:transition-none"
          >
            Choose A File
          </Button>
          {children}
          {sample && <UseSampleButton onClick={() => void loadAndAccept()} disabled={loadingSample} />}
        </div>
        <p className="flex items-center justify-center gap-2 text-[12px] leading-4 text-v2-text-muted">
          <Lock aria-hidden="true" className="size-3.5 shrink-0" />
          You review every row before anything is added.
        </p>
      </section>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        hidden
        tabIndex={-1}
        onChange={(e) => accept(e.target.files?.[0] ?? null)}
      />
      {error && (
        <p role="alert" className={cn(CARD, 'p-3 text-[13px] text-v2-danger-fg')}>
          {error}
        </p>
      )}
    </div>
  )
}
