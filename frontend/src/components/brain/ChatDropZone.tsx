import { useState, type ReactNode } from 'react'
import { FileUp } from 'lucide-react'
import type { Ask } from './useAsk'

/** Text drags still use the browser's selection and editing behavior. */
export function ChatDropZone({
  composer,
  className,
  children
}: {
  composer?: Ask
  className: string
  children: ReactNode
}) {
  const [dragging, setDragging] = useState(false)
  return (
    <div
      className={className}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = composer ? 'copy' : 'none'
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return
        event.preventDefault()
        setDragging(false)
        composer?.attach(event.dataTransfer.files)
      }}
    >
      {children}
      {dragging && composer && (
        <div className="pointer-events-none absolute inset-3 z-50 flex flex-col items-center justify-center gap-2 rounded-v2-xl border-2 border-dashed border-v2-focus bg-v2-surface/95 p-4 text-center">
          <FileUp aria-hidden="true" className="size-6" />
          <p className="font-medium">Drop A Booking Sheet, Photo Or Scan</p>
          <p className="text-sm text-v2-text-secondary">CSV, XLSX, TSV, TXT, PNG, JPG or WebP</p>
        </div>
      )}
    </div>
  )
}
