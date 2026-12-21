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

/** Try Asking: the desk's own questions as a 2 by 2 grid of grey tiles, each with its icon. */
export function SuggestionChips({
  questions,
  onAsk,
  icons = true
}: {
  questions: { id: string; question: string }[]
  onAsk: (question: string) => void
  icons?: boolean
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] font-medium leading-4 text-v2-text-secondary">Try Asking</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {questions.map((q) => {
          const Icon = QUESTION_ICONS[q.id] ?? MessageCircleQuestion
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onAsk(q.question)}
              className={cn(
                'flex min-h-[52px] w-full items-center gap-3 rounded-v2-md p-3 text-left text-[14px] leading-5 text-v2-text outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus active:scale-[0.98] motion-reduce:active:scale-100',
                // The muted fill disappears on the page's own shell.
                icons ? 'bg-v2-surface-muted' : 'border border-v2-hairline'
              )}
            >
              {icons && (
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-v2-tint-lavender text-v2-link"
                >
                  <Icon className="size-4" />
                </span>
              )}
              <span className="min-w-0 flex-1">{q.question}</span>
              {icons && <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-v2-text-muted" />}
            </button>
          )
        })}
      </div>
    </div>
  )
}
