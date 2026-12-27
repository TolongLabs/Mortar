import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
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
  const reduce = useReducedMotion()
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
        void composer?.attach(event.dataTransfer.files)
      }}
    >
      {children}
      <AnimatePresence initial={false}>
        {dragging && composer && (
          <motion.div
            key="drop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] }}
            exit={{ opacity: 0, transition: { duration: 0.12, ease: [0.4, 0, 1, 1] } }}
            className="pointer-events-none absolute inset-3 z-50 grid rounded-v2-xl border border-v2-glass-edge bg-v2-glass-float p-2 shadow-v2-glass backdrop-blur-[24px]"
          >
            <div className="flex flex-col items-center justify-center gap-2 rounded-v2-lg border-2 border-dashed border-v2-text-muted/45 p-4 text-center">
              <FileUp aria-hidden="true" className="mb-1 size-6" />
              <p className="font-medium">Drop A Booking Sheet, Photo Or Scan</p>
              <p className="text-sm text-v2-text-secondary">CSV, XLSX, TSV, TXT, PNG, JPG or WebP</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
