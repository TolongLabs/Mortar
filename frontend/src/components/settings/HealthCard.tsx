/**
 * Status card: the server's own health report: the API itself, the database
 * connection, whether a TypeSafe key is configured for Jev, and whether the
 * Ask MortarAI assistant has a model to work with, naming its provider and
 * model (never a key or an address). The page owns the
 * `GET /api/health` fetch and re-checks after demo data changes.
 */

import type { Health } from '@/lib/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { StatusPill } from '@/components/ui/status-pill'
import { InfoTooltip } from '@/components/ui/InfoTooltip'

function row(
  label: string,
  ok: boolean | null,
  note: string,
  pills: { up: string; down: string } = { up: 'Connected', down: 'Unavailable' }
) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-2 last:border-b-0">
      <div>
        <p className="text-sm text-foreground">{label}</p>
        <p className="text-[13px] text-muted-foreground">{note}</p>
      </div>
      <StatusPill tone={ok === null ? 'neutral' : ok ? 'positive' : 'danger'}>
        {ok === null ? 'Checking' : ok ? pills.up : pills.down}
      </StatusPill>
    </div>
  )
}

const PROVIDER_NAMES = { gemini: 'Gemini', 'openai-compatible': 'OpenAI-compatible endpoint' } as const

/** Which provider and model answers, when the server names one. */
function assistantNote(health: Health | null): string {
  const ai = health?.aiProvider
  return ai ? `${PROVIDER_NAMES[ai.name]}, model ${ai.model}.` : 'Whether assistant answers are configured.'
}

export function HealthCard({ health, failed }: { health: Health | null; failed: boolean }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-base">System Status</CardTitle>
          <InfoTooltip
            label="About System Status"
            text="What The Server Reports Right Now. Mortar AI Falls Back To Cached Answers When Unavailable."
          />
        </div>
      </CardHeader>
      <CardContent>
        {row('API', failed ? false : health ? health.ok : null, 'The Bun Server And Its Routes')}
        {row('Database', failed ? false : health ? health.db : null, 'Where Your Bookings Are Stored')}
        {row(
          'Mortar AI Readings',
          failed ? false : health ? health.jev : null,
          'Whether message readings are configured.',
          {
            up: 'Configured',
            down: 'Missing'
          }
        )}
        {row('Ask Mortar AI', failed ? false : health ? health.assistant : null, assistantNote(health), {
          up: 'Configured',
          down: 'Missing'
        })}
      </CardContent>
    </Card>
  )
}
