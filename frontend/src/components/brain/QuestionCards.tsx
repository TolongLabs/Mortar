/** What a chat with nothing asked yet offers: up to three cards, each with the picture of the page it is about. */
import { motion, useReducedMotion } from 'framer-motion'
import { CARD } from '@/components/v2/Card'
import type { HeroImage } from '@/components/v2/HeroCard'
import { useResolvedTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/utils'

/** The page each question is about, by its picture in the sidebar. Any other question is about the bookings. */
const PICTURES: Record<string, HeroImage> = {
  'ASK-MINE': 'overview',
  'ASK-001': 'forecast',
  'ASK-004': 'intake',
  'ASK-006': 'forecast',
  'ASK-010': 'legal',
  'BOOKING-PAPERS': 'intake',
  'BOOKING-FOLLOW-UP': 'overview'
}

export function QuestionCards({
  questions,
  onAsk
}: {
  questions: { id: string; label?: string; question: string }[]
  onAsk: (question: string) => void
}) {
  const theme = useResolvedTheme()
  const reduce = useReducedMotion()
  // A card alone is as wide as the column, so its picture sits beside its words as on a phone.
  const upright = questions.length > 1 && 'sm:flex-col sm:items-start sm:p-4'
  // With no room for the pictures (`useFit`) each is one line, side by side as far as they go.
  return (
    <div className="grid grid-cols-1 gap-3 group-data-[gone~=pictures]/pane:flex group-data-[gone~=pictures]/pane:flex-wrap group-data-[gone~=pictures]/pane:justify-center group-data-[gone~=pictures]/pane:gap-2 sm:auto-cols-fr sm:grid-flow-col sm:gap-4">
      {questions.map(({ id, label, question }, i) => (
        <motion.button
          key={id}
          type="button"
          onClick={() => onAsk(question)}
          initial={{ opacity: 0, y: reduce ? 0 : 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1], delay: i * 0.04 }}
          className={cn(
            CARD,
            'flex min-w-0 items-center gap-3 p-3 text-left text-[14px] font-medium leading-5 text-v2-text outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus',
            upright,
            'group-data-[gone~=pictures]/pane:min-h-9 group-data-[gone~=pictures]/pane:rounded-[18px] group-data-[gone~=pictures]/pane:px-3.5 group-data-[gone~=pictures]/pane:py-1.5 group-data-[gone~=pictures]/pane:text-[13px]'
          )}
        >
          <img
            src={`/heroes/${PICTURES[id] ?? 'bookings'}${theme === 'dark' ? '-dark' : ''}.webp`}
            alt=""
            draggable={false}
            className="size-10 shrink-0 rounded-v2-sm object-cover group-data-[gone~=pictures]/pane:hidden"
          />
          <span className="min-w-0">{label ?? question}</span>
        </motion.button>
      ))}
    </div>
  )
}
