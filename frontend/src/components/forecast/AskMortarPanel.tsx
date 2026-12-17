import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { CARD } from '@/components/v2/Card'
import { ApiError, analyseQuestion, type AnalyseAnswer } from '@/lib/api'
import { cn } from '@/lib/utils'

export const MAX_QUESTION = 300
export const UNAVAILABLE = 'Mortar AI is not available right now. The charts above still work.'
export const SAMPLE_LABEL = 'Sample data, not real figures'
const TRY = [
  'Which unit types sell fastest nearby?',
  'How many Bumiputera units have we sold compared with competitors within 5 km?'
]

export function SampleBadge({ children = SAMPLE_LABEL }: { children?: string }) {
  return (
    <span className="rounded-full bg-v2-tint-warm px-2.5 py-0.5 text-[12px] leading-4 font-semibold text-v2-text">
      {children}
    </span>
  )
}

export interface AskState {
  asked: string
  answer: AnalyseAnswer | null
  busy: boolean
  error: string | null
}

/** Runs one question at a time. The page owns it so Analyse With Mortar AI and the box share one answer. */
export function useAsk() {
  const [state, setState] = useState<AskState | null>(null)
  async function ask(question: string) {
    const asked = question.trim()
    if (!asked) return
    setState({ asked, answer: null, busy: true, error: null })
    try {
      setState({ asked, answer: await analyseQuestion(asked), busy: false, error: null })
    } catch (e) {
      // 503 is the server saying no AI is set up or it is out of reach: a plain line, not a retry loop.
      const error =
        e instanceof ApiError && e.status === 503
          ? UNAVAILABLE
          : e instanceof Error
            ? e.message
            : 'Mortar AI could not answer. Try again.'
      setState({ asked, answer: null, busy: false, error })
    }
  }
  return { state, ask }
}

export function AskMortarPanel({ state, ask }: ReturnType<typeof useAsk>) {
  const [text, setText] = useState('')
  const tooLong = text.trim().length > MAX_QUESTION
  const busy = state?.busy === true
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!tooLong) void ask(text)
  }
  const answer = state?.answer
  const top = Math.max(1, ...(answer?.chart.map((c) => c.value) ?? [1]))
  return (
    <section aria-label="Ask Mortar AI" className="space-y-4 px-2 @3xl:px-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[34px] leading-10 tracking-[-0.04em]">Ask Mortar AI</h2>
        <SampleBadge>Worked example, sample data</SampleBadge>
      </header>
      <form onSubmit={submit} className={cn(CARD, 'flex flex-wrap items-center gap-3 p-4')}>
        <input
          aria-label="Your question"
          value={text}
          aria-describedby="ask-count"
          aria-invalid={tooLong}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask anything about our sales or nearby projects"
          className="min-h-11 flex-1 basis-80 rounded-full border border-v2-strong bg-v2-surface px-4 text-v2-text focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:outline-none"
        />
        <Button type="submit" variant="secondary" disabled={busy || tooLong || text.trim() === ''}>
          Ask
        </Button>
        <p id="ask-count" className="basis-full text-[13px] text-v2-text-secondary">
          {text.length} / {MAX_QUESTION}
        </p>
        {tooLong ? (
          <p role="alert" className="basis-full text-[14px] font-semibold text-v2-danger-fg">
            Keep the question to {MAX_QUESTION} characters or fewer.
          </p>
        ) : null}
      </form>
      <div className="flex flex-wrap items-center gap-2 text-[13px] text-v2-text-secondary">
        <span>Try:</span>
        {TRY.map((q) => (
          <Button
            key={q}
            type="button"
            variant="chip"
            className="h-auto min-h-8 max-w-full py-1.5 text-left whitespace-normal"
            disabled={busy}
            onClick={() => (setText(q), void ask(q))}
          >
            {q}
          </Button>
        ))}
      </div>
      <div aria-live="polite">
        {state ? (
          <div className={cn(CARD, 'space-y-4 p-5')}>
            <p className="text-[12px] font-semibold tracking-wide text-v2-text-secondary uppercase">Your question</p>
            <h3 className="text-[20px] leading-7 font-semibold">{state.asked}</h3>
            {state.busy ? <p className="text-v2-text-secondary">Mortar AI is working this out.</p> : null}
            {state.error ? <p role="alert">{state.error}</p> : null}
            {answer ? (
              <>
                <p className="rounded-v2-lg bg-v2-hover px-4 py-3 whitespace-pre-line text-[17px] leading-6 font-semibold">
                  {answer.takeaway}
                </p>
                <div className="grid grid-cols-1 gap-5 @3xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[14px]">
                      <thead>
                        <tr className="text-left text-[12.5px] text-v2-text-secondary">
                          {answer.table.columns.map((c) => (
                            <th key={c} scope="col" className="px-2 py-2 font-semibold">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {answer.table.rows.map((row, ri) => (
                          <tr key={ri} className="border-t border-v2-hairline">
                            {row.map((cell, i) => (
                              <td key={i} className={cn('px-2 py-2', i === 0 && 'font-semibold')}>
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul aria-label="Chart" className="space-y-2.5">
                    {answer.chart.map((c, ci) => (
                      <li key={ci} className="grid grid-cols-[8rem_1fr_3rem] items-center gap-2 text-[14px]">
                        <span>{c.label}</span>
                        <span className="h-3 rounded-full bg-v2-hover">
                          <span
                            className="block h-3 rounded-full bg-v2-accent"
                            style={{ width: `${Math.round((c.value / top) * 100)}%` }}
                          />
                        </span>
                        <b className="text-right">{c.value}</b>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-v2-text-secondary">
                  <span>Mortar AI worked this out</span>
                  <span>Data used: {answer.dataUsed}</span>
                  {answer.sample ? <SampleBadge /> : null}
                </div>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  )
}
