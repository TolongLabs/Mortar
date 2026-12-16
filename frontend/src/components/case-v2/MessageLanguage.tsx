import { useId } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { FollowUpLanguage } from '@mortar/core'
import { Button } from '@/components/ui/button'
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
  const pillId = useId()
  const reduce = useReducedMotion()
  return (
    <div role="group" aria-label="Message Language" className="flex gap-1 rounded-v2-sm bg-v2-hover p-1">
      {LANGUAGES.map(({ id, label }) => (
        <Button
          key={id}
          type="button"
          size="sm"
          variant="ghost"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            'relative flex-1 rounded-v2-xs outline-none hover:bg-transparent focus-visible:ring-2 focus-visible:ring-v2-focus',
            value === id ? 'text-v2-text' : 'text-v2-text-secondary hover:text-v2-text'
          )}
        >
          {value === id && (
            <motion.span
              aria-hidden="true"
              layoutId={reduce ? undefined : pillId}
              initial={reduce ? { opacity: 0 } : false}
              animate={{ opacity: 1 }}
              transition={{ duration: reduce ? 0.12 : 0.2 }}
              className="absolute inset-0 rounded-v2-xs bg-v2-surface shadow-v2-raised"
            />
          )}
          <span className="relative">{label}</span>
        </Button>
      ))}
    </div>
  )
}
