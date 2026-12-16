import { useId, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import type { NextStepTried, WhatWorksResult } from '@mortar/core'
import { Button } from '@/components/ui/button'
import { CARD } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { STEP_WORDING, count, percent, signedOf, signedShare } from './wording'

/** One collapsed row that opens on the five parts. Every figure is read from the result. */
export function HowMortarLearned({ result, before }: { result: WhatWorksResult; before: NextStepTried | null }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const reduce = useReducedMotion()
  return (
    <div className={CARD}>
      <h2>
        <Button
          type="button"
          variant="ghost"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="h-auto w-full justify-between rounded-v2-lg px-6 py-4 text-left text-[15px] leading-[22px]"
        >
          How Mortar Learned This
          <ChevronDown aria-hidden="true" className={cn('size-5', open && 'rotate-180')} />
        </Button>
      </h2>
      <div id={id} hidden={!open}>
        {open && (
          <motion.dl
            initial={{ opacity: 0, y: reduce ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0.12 : 0.2 }}
            className="divide-y divide-v2-hairline px-6 pb-3"
          >
            <Part title="What Changed">{whatChanged(result, before)}</Part>
            <Part title="Why">
              <Why result={result} />
            </Part>
            <Part title="How It Was Checked">
              <HowChecked result={result} />
            </Part>
            <Part title="Also Tried">{alsoTried(result)}</Part>
            <Part title="About This Sample">
              <p>{aboutSample(result)}</p>
              <p>Simulated. Not a result from real buyers.</p>
            </Part>
          </motion.dl>
        )}
      </div>
    </div>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-x-6 gap-y-1 py-4 sm:grid-cols-[180px_minmax(0,1fr)]">
      <dt className="text-[13px] font-medium leading-[22px] text-v2-text">{title}</dt>
      <dd className="v2-body max-w-[68ch] space-y-1 text-v2-text-secondary">{children}</dd>
    </div>
  )
}

/** The first step before this run and after it. With no step kept, Call The Buyer comes first. */
function whatChanged({ outcome, step }: WhatWorksResult, before: NextStepTried | null): string {
  const name = (kept: NextStepTried | null) => (kept ? STEP_WORDING[kept].name : 'Call The Buyer')
  const was = name(before)
  const now = name(outcome === 'kept' ? step : null)
  const when = 'When a buyer says another project is cheaper,'
  return was === now ? `Nothing. ${when} ${now} still comes first.` : `${when} ${was} came first. Now ${now} does.`
}

function Why({ result: { step, past } }: { result: WhatWorksResult }) {
  const row = past.find((p) => p.step === step)
  if (!row)
    return (
      <p>
        Mortar studied four steps in past bookings, comparing buyers recorded as keen with each other, and unsure with
        each other. None held up.
      </p>
    )
  return (
    <>
      <p>
        In past bookings with this step, {signedOf(row.with)} ({signedShare(row.with)}). Without it,{' '}
        {signedOf(row.without)} ({signedShare(row.without)}).
      </p>
      <p>That looks good, but staff may have chosen it for buyers who were already keen. So Mortar tested it.</p>
    </>
  )
}

function HowChecked({ result: { step, trial } }: { result: WhatWorksResult }) {
  if (!step || !trial) return <p>With no step to test, Mortar tried nothing on new bookings.</p>
  return (
    <>
      <p>
        Mortar split {count(trial.asked.total + trial.usual.total)} new bookings into two groups by chance, like tossing
        a coin, so both had about the same mix of buyers.
      </p>
      <p>
        Staff were asked to take the step for the first group, and did on {count(trial.followed)} of its bookings:{' '}
        {signedOf(trial.asked)} ({signedShare(trial.asked)}). The other group carried on as usual:{' '}
        {signedOf(trial.usual)} ({signedShare(trial.usual)}).
      </p>
      <p>
        Mortar keeps a step only when the first group signs clearly more often.
        {trial.finding === 'no_clear_difference' && ' A gap this small can be luck.'}
      </p>
    </>
  )
}

function alsoTried({ step, past }: WhatWorksResult): string {
  const others = past.filter((p) => p.step !== step)
  const names = (rows: typeof others) => rows.map((p) => STEP_WORDING[p.step].name).join(', ')
  const close = others.filter((p) => p.stoodOut)
  const none = others.filter((p) => !p.stoodOut)
  return [
    none.length > 0 && `${names(none)}. None held up in past bookings.`,
    close.length > 0 && `${names(close)} also looked good, but less so, and was not tested.`
  ]
    .filter(Boolean)
    .join(' ')
}

/** What was planted, and whether this run found it. */
function aboutSample({ sample, outcome, step, hidden }: WhatWorksResult): string {
  const { signs, compared, comparisonAdds } = hidden
  const helps = comparisonAdds > 0
  const planted = helps
    ? `In Sample ${sample}, comparing was made to help: it adds ${Math.round(comparisonAdds * 100)} points to a buyer's chance of signing.`
    : `In Sample ${sample}, comparing was made to change nothing. Keen buyers had a ${percent(signs.keen)} chance of signing and unsure buyers ${percent(signs.unsure)}. Keen buyers also had a ${percent(compared.keen)} chance of getting a comparison, and unsure buyers ${percent(compared.unsure)}. So comparing only looked good.`
  const gotItRight = helps ? outcome === 'kept' && step === 'compare_nearby' : outcome !== 'kept'
  return gotItRight ? planted : `${planted} This run got it wrong, which chance sometimes does.`
}
