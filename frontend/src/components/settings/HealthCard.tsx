import type { Health } from '@/lib/api'
import { CARD, StatusPill } from '@/components/v2/Card'

function row(
  label: string,
  ok: boolean | null,
  note: string,
  pills: { up: string; down: string } = { up: 'Connected', down: 'Unavailable' }
) {
  return (
    <li className="flex items-center justify-between gap-4 border-b border-v2-hairline py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div>
        <p className="text-[15px]">{label}</p>
        <p className="text-[13px] text-v2-text-secondary">{note}</p>
      </div>
      <StatusPill tone={ok === null ? 'neutral' : ok ? 'positive' : 'danger'}>
        {ok === null ? 'Checking' : ok ? pills.up : pills.down}
      </StatusPill>
    </li>
  )
}

const PROVIDER_NAMES = {
  gemini: 'Gemini',
  anthropic: 'Anthropic',
  'openai-compatible': 'OpenAI-compatible endpoint'
} as const

/** Which provider and model answers, when the server names one. */
function assistantNote(health: Health | null): string {
  const ai = health?.aiProvider
  return ai ? `${PROVIDER_NAMES[ai.name]}, model ${ai.model}.` : 'Whether assistant answers are configured.'
}

export function HealthCard({ health, failed }: { health: Health | null; failed: boolean }) {
  return (
    <ul className={`${CARD} p-6`}>
      {row('Mortar Service', failed ? false : (health?.ok ?? null), 'Whether Mortar can be reached.')}
      {row('Database', failed ? false : (health?.db ?? null), 'Where your bookings are stored.')}
      {row('Mortar AI Readings', failed ? false : (health?.jev ?? null), 'Whether message readings are configured.', {
        up: 'Configured',
        down: 'Missing'
      })}
      {row('Ask Mortar AI', failed ? false : (health?.assistant ?? null), assistantNote(health), {
        up: 'Configured',
        down: 'Missing'
      })}
    </ul>
  )
}
