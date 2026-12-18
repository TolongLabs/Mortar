import { useEffect, useId, useState, type ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ChevronDown } from 'lucide-react'
import {
  bookedAgainstExpected,
  cohortResult,
  defaultCohortWindow,
  secondBankScenario,
  weeklySummary,
  weeklySummaryText,
  type Dataset,
  type ForecastInsights
} from '@mortar/core'
import { formatDate, formatPercent, formatRmCompact } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { notify } from '@/components/ui/toastConfig'
import { CARD } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { fetchHealth, sendWeeklySummary } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ForecastReports } from '../ForecastReports'
import { NearbyForecast } from '../NearbyForecast'
import { ForecastRate } from './ForecastRate'
import { SecondBankCard } from './SecondBankCard'
import { usePageNumeral } from '@/lib/persona'

type ForecastData = { dataset: Dataset; insights: ForecastInsights }

export function ManagerForecast({ data, children }: { data: ForecastData | null; children: ReactNode }) {
  const numeral = usePageNumeral('/forecast')
  const asOf = data?.insights.asOf
  const value = data && bookedAgainstExpected(data.insights)
  const intake = data && defaultCohortWindow(data.insights.asOf)
  const cohort = data && intake && cohortResult(data.dataset, intake.from, intake.to, data.insights.asOf)
  const supported = data?.insights.forecast.support === 'supported'
  const recordedRate = cohort?.rate == null ? 'No Data' : formatPercent(cohort.rate)
  const from = cohort && formatDate(cohort.from)
  const to = cohort && formatDate(cohort.to)

  async function copySummary() {
    if (!data) return
    const text = weeklySummaryText(weeklySummary(data.dataset, data.insights), supported)

    try {
      await navigator.clipboard.writeText(text)
      notify.success('Weekly summary copied to the clipboard.', { href: '/forecast' })
    } catch {
      notify.error('Could not copy the weekly summary. Try again.')
    }
  }

  // Send Weekly Summary shows only when the server has a team channel set up.
  const [channel, setChannel] = useState(false)
  const [sending, setSending] = useState(false)
  useEffect(() => {
    let current = true
    fetchHealth()
      .then((health) => current && setChannel(health.channelSummary === true))
      .catch(() => current && setChannel(false))
    return () => {
      current = false
    }
  }, [])
  const sendSummary = async () => {
    setSending(true)
    try {
      const result = await sendWeeklySummary()
      if (result.sent) notify.success('Weekly summary sent to the team channel.', { href: '/forecast' })
      else notify.error(result.error)
    } catch (error) {
      notify.error(error instanceof Error ? error.message : 'Could not send the weekly summary. Try again.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="@container mx-auto flex w-full max-w-[1600px] flex-col gap-8 px-2 pt-2 pb-12 font-v2-sans text-v2-text">
      <div data-tour="forecast-hero">
        <HeroCard
          image="forecast"
          numeral={numeral}
          title="Forecast"
          meta={asOf && `Records To ${formatDate(asOf)}`}
          stats={
            value
              ? [
                  { value: recordedRate, label: '30-day SPA rate' },
                  { value: supported ? formatRmCompact(value.expectedRm) : 'No Data', label: 'expected by day 30' }
                ]
              : []
          }
          action={
            data
              ? { label: 'Copy Weekly Summary', onClick: () => void copySummary(), tour: 'forecast-copy-summary' }
              : undefined
          }
          secondaryAction={
            data && channel
              ? {
                  label: 'Send Weekly Summary',
                  onClick: () => void sendSummary(),
                  disabled: sending,
                  tour: 'forecast-send-summary'
                }
              : undefined
          }
          className="@max-3xl:h-auto @max-3xl:min-h-[200px] @max-3xl:pt-14 @max-3xl:pb-5 @max-3xl:[&>div:last-child]:relative @max-3xl:[&>div:last-child]:inset-auto @max-3xl:[&>div:last-child]:mx-5 @max-3xl:[&>div:last-child]:flex-col @max-3xl:[&>div:last-child]:items-start @max-3xl:[&>div:last-child]:gap-3 @max-3xl:[&>div:last-child>div]:flex-wrap @max-3xl:[&_h1]:text-[48px] @max-3xl:[&_h1]:leading-[52px]"
        />
      </div>
      {children}
      {cohort && value && data ? (
        <>
          <section className="space-y-6 px-2 @3xl:px-6">
            <ForecastSectionHeader title="30-Day SPA Rate">
              {cohort.enrolled > 0
                ? `${cohort.signedByDay30} of ${cohort.enrolled} bookings made ${from} to ${to} signed by day 30, with ${cohort.signedLater} signed later, ${cohort.exited} exited and ${cohort.unsigned} unsigned.`
                : `No bookings were made from ${from} to ${to}.`}
            </ForecastSectionHeader>
            <ForecastRate cohort={cohort} rate={recordedRate} value={value} supported={supported} />
          </section>
          <section
            id="what-to-change"
            data-tour="forecast-what-to-change"
            aria-label="What To Change"
            className="space-y-6 px-2 @3xl:px-6"
          >
            <ForecastSectionHeader title="What To Change">
              Where one more action could turn a stalled booking into a signing.
            </ForecastSectionHeader>
            <SecondBankCard scenario={secondBankScenario(data.insights)} />
            <DetailedReports {...data} />
          </section>
          <NearbyForecast dataset={data.dataset} />
        </>
      ) : null}
    </div>
  )
}

function ForecastSectionHeader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="flex flex-col gap-2 @3xl:flex-row @3xl:items-center @3xl:justify-between @3xl:gap-6">
      <h2 className="text-[34px] leading-10 tracking-[-0.04em]">{title}</h2>
      <p className="w-full max-w-[420px] text-[15px] leading-[22px] tracking-[-0.005em] text-v2-text-secondary">
        {children}
      </p>
    </header>
  )
}

function DetailedReports({ insights, dataset }: ForecastData) {
  const [open, setOpen] = useState(false)
  const contentId = useId()
  const descriptionId = useId()
  const reduce = useReducedMotion()
  return (
    <div>
      <h2>
        <Button
          type="button"
          variant="ghost"
          aria-expanded={open}
          data-tour="forecast-reports"
          aria-controls={contentId}
          aria-describedby={descriptionId}
          onClick={() => setOpen(!open)}
          className={cn(
            CARD,
            'h-auto w-full justify-between gap-3 px-6 py-5 text-left whitespace-normal text-v2-text hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus'
          )}
        >
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-[17px] leading-6 tracking-[-0.01em]">Detailed Reports</span>
            <span
              id={descriptionId}
              aria-hidden="true"
              className="text-[13px] leading-[18px] font-normal text-v2-text-secondary"
            >
              Signing outlook, where bookings wait, conversion and lost bookings
            </span>
          </span>
          <ChevronDown aria-hidden="true" className={cn('size-5', open && 'rotate-180')} />
        </Button>
      </h2>
      <div id={contentId} hidden={!open}>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: reduce ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0.12 : 0.2 }}
          >
            <p className="mt-4 text-[13px] text-v2-text-secondary">All Bookings</p>
            <div className="mt-4 lg:flex lg:h-[max(38rem,calc(100dvh-12rem))] lg:flex-col">
              <ForecastReports insights={insights} dataset={dataset} />
            </div>
          </motion.div>
        ) : null}
      </div>
    </div>
  )
}
