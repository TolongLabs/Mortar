/**
 * The Ask MortarAI button in the top bar, plus its Cmd/Ctrl-K shortcut.
 *
 * It holds nothing but the open flag on purpose. Every data hook lives in
 * `AskPanel`, which Radix only mounts once the dialog opens, so carrying Ask
 * in the nav costs the closed pages nothing. The one thing it does read is the
 * case the route is on, so a person asking from a case gets an answer about
 * that case. A page can also open it with a question already sent
 * (`askMortarAI`), which goes into the same thread as any other, or with
 * questions to press (`offerQuestions`), forgotten when the window closes.
 */
import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react'
import { useMatch } from 'react-router-dom'
import { Sparkles } from 'lucide-react'
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Button } from '@/components/ui/button'
import { usePersonaSafe } from '@/lib/persona'
import { AskPanel } from './AskPanel'
import { ASK_EVENT, type AskRequest } from './askBus'

const DOUBLE_CLICK_MS = 500

/** `children` replaces the round icon button as the trigger, as the sidebar's Ask button does. */
export function AskTrigger({ children }: { children?: ReactElement } = {}) {
  const { profile } = usePersonaSafe()
  const [open, setOpen] = useState(false)
  // A question a page sent, and a counter so the same question twice
  // is sent twice.
  const [pending, setPending] = useState<{ question?: string; bookingId?: string; nonce: number }>({ nonce: 0 })
  const [offer, setOffer] = useState<readonly string[]>()
  // The case page or its flow, when one is open; nothing on the other routes.
  const caseMatch = useMatch('/bookings/:id/*')
  const bookingId = caseMatch?.params.id
  /** The page's button that asked, which gets the focus back when the window closes. */
  const askedFrom = useRef<HTMLElement | null>(null)
  const openedAt = useRef(0)

  /** Sent, so nothing that mounts the panel again can send it twice. */
  const asked = useCallback(() => setPending(({ nonce }) => ({ nonce })), [])
  // Closed before it was sent, a page's question is dropped, however the window was closed.
  const changeOpen = useCallback(
    (next: boolean) => {
      setOpen(next)
      if (next) openedAt.current = performance.now()
      else {
        asked()
        setOffer(undefined)
      }
    },
    [asked]
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      changeOpen(!open)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, changeOpen])

  useEffect(() => {
    const onAsk = (event: Event) => {
      const { detail } = event as CustomEvent<AskRequest>
      const question = 'question' in detail ? detail.question.trim() : ''
      if (!question && !('offer' in detail)) return
      askedFrom.current = document.activeElement as HTMLElement | null
      if ('offer' in detail) setOffer(detail.offer)
      else setPending((previous) => ({ question, bookingId, nonce: previous.nonce + 1 }))
      changeOpen(true)
    }
    window.addEventListener(ASK_EVENT, onAsk)
    return () => window.removeEventListener(ASK_EVENT, onAsk)
  }, [bookingId, changeOpen])

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {children ? (
        <DialogTrigger asChild>{children}</DialogTrigger>
      ) : (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <DialogTrigger asChild>
                <Button
                  data-tour="ask-mortar"
                  type="button"
                  aria-label="Ask Mortar AI"
                  variant="ghost"
                  size="icon"
                  className="shrink-0"
                >
                  <Sparkles className="h-5 w-5" />
                </Button>
              </DialogTrigger>
            </TooltipTrigger>
            <TooltipContent>Ask Mortar AI</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      )}
      <DialogContent
        // The second press of a double-click lands beside the window its first one opened.
        onPointerDownOutside={(event) => {
          if (performance.now() - openedAt.current < DOUBLE_CLICK_MS) event.preventDefault()
        }}
        onCloseAutoFocus={(event) => {
          const from = askedFrom.current
          askedFrom.current = null
          if (!from?.isConnected || from === document.body) return
          event.preventDefault()
          from.focus()
        }}
        className="flex h-[680px] max-h-[calc(100vh-3rem)] w-[960px] max-w-[calc(100vw-3rem)] flex-col gap-0 overflow-hidden p-0 [&>button]:hidden"
      >
        <AskPanel
          key={`${profile.id}:${pending.nonce}`}
          bookingId={bookingId}
          // Asked about the page it came from, so it is not sent once another booking is on screen.
          initialQuestion={pending.bookingId === bookingId ? pending.question : undefined}
          onAsked={asked}
          offer={offer}
          onNavigate={() => changeOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
