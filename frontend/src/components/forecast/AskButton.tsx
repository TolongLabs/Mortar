import { FORECAST_CARD_QUESTIONS } from '@mortar/core'
import { Sparkles } from 'lucide-react'
import { askMortarAI, offerQuestions } from '@/components/brain/askBus'
import { Button } from '@/components/ui/button'

type Card = keyof typeof FORECAST_CARD_QUESTIONS

/** Sends a Forecast card's own question to the Ask window. With several, it offers them to press instead. */
export function AskButton({ card, about }: { card: Card | readonly Card[]; about: string }) {
  const ask = () =>
    typeof card === 'string'
      ? askMortarAI(FORECAST_CARD_QUESTIONS[card])
      : offerQuestions(card.map((one) => FORECAST_CARD_QUESTIONS[one]))
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      aria-label={`Ask Mortar AI About ${about}`}
      onClick={ask}
      className="h-7 shrink-0 px-2.5"
    >
      <Sparkles aria-hidden="true" />
      Ask
    </Button>
  )
}
