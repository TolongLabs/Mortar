/** The question field, with Attach and Send: pinned under a thread, or in the middle of an unasked Today. */
import { useLayoutEffect, useRef } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUp, Paperclip, Plus, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BookingDialog } from './BookingDialog'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { pageLabel } from './assistantPage'
import { ACCEPT, type Ask } from './useAsk'

/** How long after Stop turns back into Send a click still counts as a Stop. */
const MEANT_FOR_STOP_MS = 500

export function Composer({
  composer,
  busy,
  onStop,
  onNavigate,
  hint,
  multiline = false,
  className
}: {
  composer: Ask
  busy: boolean
  /** Ends the answer being written. */
  onStop: () => void
  onNavigate?: () => void
  hint?: string
  /** The page's field: a pill that grows with Shift+Enter. */
  multiline?: boolean
  /** Replaces the padding around the field. */
  className?: string
}) {
  const { draft, setDraft, image, imageError, attach, dropImage, page, dropPage, fileRef, fieldRef, context, ask } =
    composer
  const label = page && pageLabel(page)
  const reduceMotion = useReducedMotion()
  const sendRef = useRef<HTMLButtonElement>(null)
  const freeSince = useRef(-Infinity)
  const pressedStop = useRef(false)
  // Stop turns back into a Send that may be disabled, which would drop keyboard focus.
  useLayoutEffect(() => {
    if (busy)
      return () => {
        freeSince.current = performance.now()
      }
    if (document.activeElement === sendRef.current) fieldRef.current?.focus()
  }, [busy, fieldRef])
  return (
    <>
      {composer.bookingRequest && (
        <BookingDialog
          request={composer.bookingRequest}
          onClose={composer.closeBooking}
          onSaved={() => {
            if (!composer.bookingRequest?.fromFile) setDraft('')
          }}
          onNavigate={onNavigate}
        />
      )}
      <form
        className={cn('shrink-0', className ?? 'px-6 pb-4 pt-3')}
        onSubmit={(e) => {
          e.preventDefault()
          void ask(draft)
        }}
      >
        <div className={cn('mx-auto flex w-full flex-col gap-2', multiline ? 'max-w-[720px]' : 'max-w-[640px]')}>
          {image && (
            <div className="flex items-center gap-3 rounded-v2-md border border-v2-hairline bg-v2-surface p-2">
              <img src={image.preview} alt="" className="size-10 shrink-0 rounded-v2-xs object-cover" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium leading-[18px] text-v2-text">{image.name}</p>
                <p className="text-[13px] leading-[18px] text-v2-text-muted">Ready To Send With The Next Question</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={dropImage}
                aria-label={`Remove ${image.name}`}
                className="shrink-0"
              >
                <X aria-hidden="true" />
                Remove
              </Button>
            </div>
          )}

          {page && (
            <motion.span
              key={label}
              initial={reduceMotion === false ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.12 }}
              className={cn(
                'flex items-center self-start rounded-full px-2.5 py-1 font-v2-sans text-[12px] font-medium leading-4 text-v2-text-secondary',
                multiline ? 'bg-v2-surface' : 'bg-v2-surface-muted'
              )}
            >
              {label}
              {page.from && (
                <button
                  type="button"
                  aria-label={`Ask Without ${label}`}
                  onClick={() => {
                    dropPage()
                    fieldRef.current?.focus()
                  }}
                  // The mark is small, and the press reaches past it.
                  className="relative -mr-1 ml-1 rounded-full outline-none after:absolute after:-inset-2 hover:text-v2-text focus-visible:ring-2 focus-visible:ring-v2-focus"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              )}
            </motion.span>
          )}
          <div
            className={cn(
              'flex items-center border border-v2-hairline bg-v2-surface has-[textarea:focus-visible]:border-v2-focus',
              multiline
                ? 'min-h-14 gap-1 rounded-[28px] p-[9px] shadow-v2-raised'
                : 'min-h-[72px] gap-2 rounded-v2-lg p-3'
            )}
          >
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => fileRef.current?.click()}
                    disabled={!context || composer.reading}
                    aria-label="Attach A Booking Sheet, Photo Or Scan"
                    className="size-9 shrink-0 rounded-full text-v2-text-secondary hover:bg-v2-hover hover:text-v2-text"
                  >
                    {multiline ? (
                      <Plus aria-hidden="true" className="size-5" />
                    ) : (
                      <Paperclip aria-hidden="true" className="size-5" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Attach A Booking Sheet, Photo Or Scan</TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <textarea
              ref={fieldRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
                e.preventDefault()
                void ask(draft)
              }}
              enterKeyHint="send"
              placeholder="Ask about your bookings"
              aria-label="Ask about your bookings"
              disabled={!context}
              className={cn(
                'min-w-0 flex-1 resize-none self-center bg-transparent text-[15px] leading-[22px] text-v2-text outline-none [field-sizing:content] placeholder:text-v2-text-muted focus-visible:shadow-none',
                multiline ? 'max-h-[min(var(--field,10rem),30cqh)] px-1' : 'max-h-28'
              )}
            />
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    ref={sendRef}
                    type={busy ? 'button' : 'submit'}
                    size="icon"
                    disabled={!busy && (!context || composer.reading || draft.trim().length === 0)}
                    aria-label={busy ? 'Stop' : 'Ask'}
                    onPointerDown={() => (pressedStop.current = busy)}
                    onClick={
                      busy
                        ? (e) => {
                            // The button is a submit again before the click ends, which would send the draft.
                            e.preventDefault()
                            // The second click of a double click on Send is not a Stop. A key press counts none.
                            if (e.detail > 1) return
                            onStop()
                          }
                        : (e) => {
                            // A click meant for Stop, as the answer ends or as its second click, must not send the draft.
                            const late = performance.now() - freeSince.current < MEANT_FOR_STOP_MS
                            if (e.detail > 0 && (pressedStop.current || late)) e.preventDefault()
                          }
                    }
                    className="size-9 shrink-0 rounded-full bg-v2-accent text-v2-on-accent hover:bg-v2-accent-hover disabled:opacity-100 disabled:bg-v2-accent disabled:text-v2-on-accent"
                  >
                    {busy ? (
                      <Square aria-hidden="true" className="size-3.5 fill-current" />
                    ) : (
                      <ArrowUp aria-hidden="true" className="size-5" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{busy ? 'Stop' : 'Ask'}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
          {composer.reading && (
            <p role="status" className="text-sm text-v2-text-secondary">
              Reading Booking File...
            </p>
          )}
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => void attach(e.target.files)}
          />

          {imageError && (
            <p role="alert" className="text-[13px] leading-[18px] text-v2-danger-fg">
              {imageError}
            </p>
          )}
          {hint && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[12px] leading-4 text-v2-text-muted">
              <p>{hint}</p>
            </div>
          )}
        </div>
      </form>
    </>
  )
}
