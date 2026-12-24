import { useId } from 'react'
import type { FollowUpLanguage } from '@mortar/core'
import { PILL_OPTION, PILL_TRACK, SlidingPill } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'ms', label: 'Bahasa Malaysia' }
] as const

/** The English or Bahasa Malaysia switch above a message staff copy to a buyer. */
export function MessageLanguage({
  value,
  onChange
}: {
  value: FollowUpLanguage
  onChange: (language: FollowUpLanguage) => void
}) {
  const pill = useId()
  return (
    <div role="group" aria-label="Message Language" className={PILL_TRACK}>
      {LANGUAGES.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            PILL_OPTION,
            'h-8 flex-1',
            value === id ? 'text-v2-text' : 'text-v2-text-secondary hover:text-v2-text'
          )}
        >
          {value === id && <SlidingPill id={pill} chosen={value} />}
          {label}
        </button>
      ))}
    </div>
  )
}
