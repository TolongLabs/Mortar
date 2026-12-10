import { forecastInsights, weeklySummary, type Snapshot } from '@mortar/core'

export const CHANNEL_SUMMARY_COOLDOWN_MS = 60_000

const ringgit = new Intl.NumberFormat('en-MY', { maximumFractionDigits: 0 })
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function readChannelWebhookUrl(raw: string | undefined): string | null {
  if (!raw) return null
  const url = URL.parse(raw)
  if (!url || url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('MORTAR_CHANNEL_WEBHOOK_URL must be an https address')
  }
  return raw
}

function formatRm(value: number): string {
  return `RM ${ringgit.format(value)}`
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`
}

function formatDate(value: string): string {
  const [year, month, day] = value.split('-')
  return `${Number(day)} ${months[Number(month) - 1]} ${year}`
}

export function summaryText(snapshot: Snapshot): string {
  const insights = forecastInsights(snapshot, snapshot.meta.referenceDate, { model: snapshot.forecastModel })
  const { asOf, rate, bookedRm, expectedRm, newStalls, newStallIds } = weeklySummary(snapshot, insights)
  const recorded = rate.rate === null ? 'No bookings in this window.' : formatPercent(rate.rate)
  const supported = insights.forecast.support === 'supported'
  return [
    `Forecast Weekly Summary | Records To ${formatDate(asOf)}`,
    `30-Day SPA Rate: ${recorded} (${rate.signedByDay30} of ${rate.enrolled} bookings, ${formatDate(rate.from)} to ${formatDate(rate.to)})`,
    `Booked Value: ${formatRm(bookedRm)}`,
    `Expected By Day 30: ${supported ? formatRm(expectedRm) : 'Not enough history for an estimate.'}`,
    `New Stalls In The Past Week: ${newStalls}`,
    `New Stalls: ${newStallIds.join(', ') || 'None'}`
  ].join('\n')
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
