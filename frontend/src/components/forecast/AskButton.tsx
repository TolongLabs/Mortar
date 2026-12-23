import { FORECAST_CARD_QUESTIONS } from '@mortar/core'
import { Sparkles } from 'lucide-react'
import { askMortarAI } from '@/components/brain/askBus'
import { Button } from '@/components/ui/button'

/** Sends a Forecast card's own question to the Ask window. */
export function AskButton({ card, about }: { card: keyof typeof FORECAST_CARD_QUESTIONS; about: string }) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      aria-label={`Ask Mortar AI About ${about}`}
      onClick={() => askMortarAI(FORECAST_CARD_QUESTIONS[card])}
      className="h-7 shrink-0 px-2.5"
    >
      <Sparkles aria-hidden="true" />
      Ask
    </Button>
  )
}
