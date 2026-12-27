/** Asking a question: the composer's draft and photo, and the send that both surfaces share. */
import { useCallback, useMemo, useRef, useState } from 'react'
import { bookingOpening, buildAskContext, QUEUE_QUESTION, suggestedQuestions, type Snapshot } from '@mortar/core'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import type { AssistantAbout, AssistantBlock, AssistantImage, AssistantPage } from '@/lib/api'
import type { Chat, ChatSessions, Turn } from './chatSessions'
import { BOOKING_FILE_ACCEPT, isBookingFile, readBookingFile } from './bookingFile'
import { readBookingText, type Reading } from './bookingText'

/** Questions offered on Today before anything is asked, and again after one misses: `What Needs Me Today?` first. */
const QUESTIONS = 3

/** A photographed bank letter. Matched on the declared type and re-checked against the bytes. */
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const
const MAX_IMAGE_BYTES = 4 * 1024 * 1024
export const ACCEPT = [...IMAGE_TYPES, BOOKING_FILE_ACCEPT].join(',')

function readableSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The records of one booking, so a scripted answer in its thread speaks of nothing else. */
function only(snapshot: Snapshot, bookingId: string): Snapshot {
  const about = <T extends { bookingId: string }>(rows: T[]) => rows.filter((row) => row.bookingId === bookingId)
  return {
    ...snapshot,
    partial: true,
    bookings: snapshot.bookings.filter((b) => b.id === bookingId),
    applications: about(snapshot.applications),
    events: about(snapshot.events),
    messages: about(snapshot.messages),
    tasks: about(snapshot.tasks)
  }
}

/** What the scripted answers of a chat may count: everything on Today, and one booking in its thread. */
export const askContext = (snapshot: Snapshot, bookingId?: string) =>
  buildAskContext(bookingId ? only(snapshot, bookingId) : snapshot)

/** The row an answer was about, read off its drawing: a saved turn holds nothing else of it. */
function aboutOf(blocks: AssistantBlock[] = []): AssistantAbout | undefined {
  for (const block of blocks) {
    const { kind } = block
    if (kind === 'reading') return { kind, bookingId: block.bookingId, eventId: block.eventId }
    if (kind === 'next_step' || kind === 'bank_email') return { kind, bookingId: block.bookingId }
  }
}

export function useAsk(
  sessions: ChatSessions,
  chat: Chat,
  { bookingId, page }: { bookingId?: string; page?: AssistantPage } = {}
) {
  const { snapshot } = useSnapshot()
  const { persona } = usePersona()
  const [draft, setDraft] = useState('')
  const [image, setImage] = useState<{ name: string; preview: string; data: AssistantImage } | null>(null)
  const [imageError, setImageError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const [bookingRequest, setBookingRequest] = useState<(Reading & { fromFile?: boolean }) | null>(null)
  const [reading, setReading] = useState(false)
  const readToken = useRef(0)

  // The shared calculated context is built once per snapshot.
  const context = useMemo(() => (snapshot ? askContext(snapshot, chat.bookingId) : null), [snapshot, chat.bookingId])
  // A thread offers the same questions on the page and in the Ask window.
  const opening = useMemo(
    () => (chat.bookingId && context?.snapshot.bookings.length ? bookingOpening(context, chat.bookingId) : undefined),
    [context, chat.bookingId]
  )
  const questions: { id: string; label?: string; question: string }[] = useMemo(
    () =>
      chat.bookingId
        ? (opening?.questions ?? [])
        : [QUEUE_QUESTION, ...suggestedQuestions(persona)].slice(0, QUESTIONS),
    [chat.bookingId, opening, persona]
  )
  const last = chat.turns[chat.turns.length - 1]
  const missed = !chat.pending && !!last && !last.restored && !last.answer && !last.reply
  /** The person took the page off the question they are writing. */
  const [pageOff, setPageOff] = useState(false)
  const shownPage = pageOff ? undefined : page

  const attach = useCallback(
    async (files: FileList | null) => {
      const file = files?.[0]
      const multiple = files && files.length > 1
      if (fileRef.current) fileRef.current.value = ''
      if (!file || bookingRequest) return
      const token = ++readToken.current
      setReading(false)
      if (multiple) {
        setImageError('Choose one file at a time.')
        return
      }
      setImageError(null)
      if (isBookingFile(file)) {
        if (image) {
          setImageError('Remove the photo before adding a booking sheet.')
          return
        }
        setReading(true)
        const request = await readBookingFile(file)
        if (token !== readToken.current) return
        setReading(false)
        setBookingRequest({ ...request, fromFile: true })
        return
      }
      const mime = IMAGE_TYPES.find((type) => type === file.type)
      if (!mime) {
        setImageError('That File Is Not An Image Or A Booking Sheet. Choose CSV, XLSX, TSV, TXT, PNG, JPG Or WebP.')
        return
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setImageError(`That Image Is ${readableSize(file.size)}. The Limit Is 4 MB.`)
        return
      }
      const reader = new FileReader()
      reader.onload = () => {
        if (token !== readToken.current) return
        const data = String(reader.result ?? '').split(',')[1] ?? ''
        if (data.length === 0) {
          setImageError('That Image Could Not Be Read. Try Another One.')
          return
        }
        setImageError(null)
        // The data URL the reader already produced previews the image, so nothing
        // is held in an object URL that has to be revoked.
        setImage({ name: file.name, preview: reader.result as string, data: { mimeType: mime, data } })
      }
      reader.onerror = () => {
        if (token === readToken.current) setImageError('That Image Could Not Be Read. Try Another One.')
      }
      reader.readAsDataURL(file)
    },
    [bookingRequest, image]
  )

  const dropImage = useCallback(() => {
    setImage(null)
    setImageError(null)
  }, [])

  const { send } = sessions
  const submit = useCallback(
    async (question: string, photo?: AssistantImage, about?: AssistantAbout) => {
      if (!question.trim() || !context || chat.pending) return false
      // The next question is typed where this one was.
      fieldRef.current?.focus()
      setPageOff(false)
      return send(chat, { question, context, persona, bookingId, page: shownPage, image: photo, about })
    },
    [send, chat, context, persona, bookingId, shownPage]
  )

  const ask = useCallback(
    async (question: string) => {
      if (!question.trim() || !context || chat.pending || reading || bookingRequest) return
      // Read new bookings before the assistant can match a name to an existing case or save the pasted details.
      const request = readBookingText(question)
      if (request) {
        if (image) {
          setImageError('Remove the photo before starting a booking. Paste the booking details as text.')
          return
        }
        ++readToken.current
        setBookingRequest(request)
        return
      }
      if (image) setImageError(null)
      setDraft('')
      const sent = await submit(question, image?.data)
      // A photo attached since then belongs to the next question.
      if (sent) setImage((now) => (now === image ? null : now))
    },
    [submit, context, chat.pending, image, reading, bookingRequest]
  )

  /** A question the person did not type, leaving what they typed or attached alone. */
  const pass = useCallback((question: string) => void submit(question), [submit])

  /** The same question and photo as a new turn, leaving what is typed or attached since alone. */
  const retry = useCallback(
    (turn: Turn) => void submit(turn.question, turn.image, turn.about ?? aboutOf(turn.blocks)),
    [submit]
  )

  return {
    draft,
    setDraft,
    bookingRequest,
    reading,
    closeBooking: () => setBookingRequest(null),
    image,
    imageError,
    attach,
    dropImage,
    page: shownPage,
    dropPage: () => setPageOff(true),
    fileRef,
    fieldRef,
    context,
    opening,
    questions,
    missed,
    ask,
    pass,
    retry
  }
}

export type Ask = ReturnType<typeof useAsk>
