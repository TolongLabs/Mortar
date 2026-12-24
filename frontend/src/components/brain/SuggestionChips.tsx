import {
  ArrowUpRight,
  Ban,
  CalendarX,
  Clock,
  Coins,
  FileText,
  Hourglass,
  Landmark,
  ListChecks,
  MessageCircleQuestion,
  Scale,
  TriangleAlert,
  UserX,
  type LucideIcon
} from 'lucide-react'
import { cn } from '@/lib/utils'

/** Each suggested question's icon, as the Start frame draws them; any other question takes the question mark. */
const QUESTION_ICONS: Record<string, LucideIcon> = {
  'ASK-MINE': ListChecks,
  'ASK-001': Coins,
  'ASK-002': Landmark,
  'ASK-003': TriangleAlert,
  'ASK-004': FileText,
  'ASK-005': Clock,
  'ASK-006': Ban,
  'ASK-007': Hourglass,
  'ASK-008': UserX,
  'ASK-009': ListChecks,
  'ASK-010': Scale,
  'ASK-011': CalendarX
}

/**
 * Suggested questions. In the modal, Try Asking: the thread's own as grey tiles in one column, each with its icon.
 * Under an unanswered question on the Mortar AI page (`icons={false}`), a centred row of pills with no label. Under an
 * answer (`start`), the same pills in line with its words.
 */
export function SuggestionChips({
  questions,
  onAsk,
  icons = true,
  disabled = false,
  start = false
}: {
  questions: { id: string; label?: string; question: string }[]
  onAsk: (question: string) => void
  icons?: boolean
  /** Pills only: nothing can be asked just now. */
  disabled?: boolean
  start?: boolean
}) {
  if (questions.length === 0) return null
  if (!icons)
    return (
      <div className={cn('flex flex-wrap gap-2', !start && 'justify-center')}>
        {questions.map((q) => (
          <button
            key={q.id}
            type="button"
            disabled={disabled}
            onClick={() => onAsk(q.question)}
            className="disabled:opacity-50 min-h-9 rounded-full border border-v2-hairline px-3.5 py-1.5 text-[13px] leading-[18px] text-v2-text-secondary outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover hover:text-v2-text focus-visible:ring-2 focus-visible:ring-v2-focus active:scale-[0.98] motion-reduce:active:scale-100"
          >
            {q.label ?? q.question}
          </button>
        ))}
      </div>
    )

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] font-medium leading-4 text-v2-text-secondary">Try Asking</p>
      <div className="flex flex-col gap-2">
        {questions.map((q) => {
          const Icon = QUESTION_ICONS[q.id] ?? MessageCircleQuestion
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onAsk(q.question)}
              className="flex min-h-[52px] w-full items-center gap-3 rounded-v2-md bg-v2-surface-muted p-3 text-left text-[14px] leading-5 text-v2-text outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <span
                aria-hidden="true"
                className="flex size-8 shrink-0 items-center justify-center rounded-full bg-v2-tint-lavender text-v2-link"
              >
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">{q.label ?? q.question}</span>
              <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-v2-text-muted" />
            </button>
          )
        })}
      </div>
    </div>
  )
}
