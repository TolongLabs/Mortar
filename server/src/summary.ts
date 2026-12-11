import { forecastInsights, weeklySummary, weeklySummaryText, type Snapshot } from '@mortar/core'

export const CHANNEL_SUMMARY_COOLDOWN_MS = 60_000

export function readChannelWebhookUrl(raw: string | undefined): string | null {
  if (!raw) return null
  const url = URL.parse(raw)
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('MORTAR_CHANNEL_WEBHOOK_URL must be an https address')
  }
  return raw
}

export function summaryText(snapshot: Snapshot): string {
  const insights = forecastInsights(snapshot, snapshot.meta.referenceDate, { model: snapshot.forecastModel })
  return weeklySummaryText(weeklySummary(snapshot, insights), insights.forecast.support === 'supported')
}

export interface PostSummaryOptions {
  timeoutMs?: number
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>
}

export async function postSummary(
  url: string,
  text: string,
  { timeoutMs = 5000, fetchImpl = fetch }: PostSummaryOptions = {}
): Promise<boolean> {
  const signal = AbortSignal.timeout(timeoutMs)
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      redirect: 'error',
      signal
    })
    if (response.ok) return true
    console.error('channel webhook:', response.status)
  } catch {
    console.error('channel webhook:', signal.aborted ? 'timed out' : 'request failed')
  }
  return false
}
