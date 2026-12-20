/**
 * The control that answers one Mortar need: a yes button, a file picker, the deposit amount or the missing eSPA
 * details. It uses the same API calls as the flow page (no new write path), and Mortar sends nothing: a person
 * clicks, the server records it. A failure is thrown as a plain sentence for the page to show.
 */
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ESPA_DETAIL_LABELS,
  type EspaBuyerDetails,
  type EspaDetailKey,
  type EspaWitnessDetails,
  type Need
} from '@mortar/core'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  buyerReady,
  confirmDeposit,
  fetchFlowView,
  keyedIntoHims,
  reviewEvent,
  saveEspaDetails,
  saveOption,
  uploadDocument,
  type FlowView
} from '@/lib/api'

export interface NeedContext {
  bookingId: string
  reviewer: string
  /** The waiting (provisional) spa_signed update, if one is on the case. */
  signedProposalId?: string
  /** The deposit the person saw. `id` is missing on the all-bookings page, which then reads it fresh. */
  option?: { id?: string; paidSen: number | null }
}

/** Runs one change, shows a failure as a plain sentence and reloads the page's data. */
export type RunNeed = (change: () => Promise<unknown>) => Promise<void>

/** Whether the row can answer this need itself; the rest link to the booking. */
/** `run` that says whether its request is still in flight, so a button can disable itself. */
function useBusy(run: RunNeed): [boolean, RunNeed] {
  const [busy, setBusy] = useState(false)
  return [
    busy,
    async (change) => {
      setBusy(true)
      try {
        await run(change)
      } finally {
        setBusy(false)
      }
    }
  ]
}

export const answersInPlace = (need: Need, ctx: Pick<NeedContext, 'signedProposalId'>) =>
  need.kind === 'yes' && (need.action !== 'confirm_signed' || ctx.signedProposalId !== undefined)

async function answerYes(need: Need, ctx: NeedContext) {
  const { bookingId } = ctx
  switch (need.action) {
    case 'buyer_ready':
      return buyerReady(bookingId)
    case 'key_into_hims':
      return keyedIntoHims(bookingId)
    case 'confirm_signed':
      return reviewEvent(ctx.signedProposalId ?? '', { decision: 'confirm', reviewer: ctx.reviewer })
    case 'confirm_deposit': {
      // The server binds the confirmation to the deposit the person saw: send that record, never a guess.
      const seen = ctx.option?.id ? ctx.option : (await fetchFlowView(bookingId)).option
      if (!seen || seen.paidSen === null || !seen.id) throw new Error('Open The Booking To Check The Deposit First.')
      if (ctx.option && ctx.option.paidSen !== seen.paidSen) throw new Error('The Deposit Changed. Check It Again.')
      return confirmDeposit(bookingId, { optionId: seen.id, paidSen: seen.paidSen })
    }
    default:
      throw new Error('Open The Booking To Do This One.')
  }
}

const BUYER_KEYS = ['address', 'postcode', 'city', 'state', 'country', 'citizenship', 'race'] as const

export function NeedControl({
  need,
  ctx,
  run,
  main = false,
  espa
}: {
  need: Need
  ctx: NeedContext
  run: RunNeed
  /** The one coral button of its group. */
  main?: boolean
  /** The booking's eSPA details; with them an eSPA `fields` need is answered here. */
  espa?: NonNullable<FlowView['espaDetails']>
}) {
  const variant = main ? 'accent' : 'secondary'
  const [busy, busyRun] = useBusy(run)
  if (need.kind === 'yes' && answersInPlace(need, ctx))
    return (
      <Button
        variant={variant}
        disabled={busy}
        {...(main ? { 'data-flow-main': '' } : {})}
        onClick={() => void busyRun(() => answerYes(need, ctx))}
      >
        {need.label}
      </Button>
    )
  if (need.kind === 'file') return <FileButton label={need.label} variant={variant} main={main} run={run} />
  if (need.kind === 'fields' && need.fields?.[0] === 'paidSen')
    return <AmountField ctx={ctx} run={run} variant={variant} />
  if (need.kind === 'fields' && espa)
    return <EspaFields keys={need.fields as EspaDetailKey[]} ctx={ctx} espa={espa} run={run} main={main} />
  return (
    <Button asChild variant="secondary">
      <Link to={`/bookings/${ctx.bookingId}${need.kind === 'fields' ? '/needs' : '/flow'}`}>
        {need.kind === 'fields' ? 'Add Details' : need.kind === 'open' ? need.label : 'Open Booking'}
      </Link>
    </Button>
  )
}

function FileButton({
  label,
  variant,
  main,
  run
}: {
  label: string
  variant: 'accent' | 'secondary'
  main: boolean
  run: RunNeed
}) {
  const input = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  return (
    <>
      <Button
        variant={variant}
        disabled={reading}
        {...(main ? { 'data-flow-main': '' } : {})}
        onClick={() => input.current?.click()}
      >
        {reading ? 'Reading The Files...' : label}
      </Button>
      <input
        ref={input}
        type="file"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose files"
        accept=".pdf,.jpg,.jpeg,.png,.docx,.heic"
        onChange={async (event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          if (files.length === 0) return
          setReading(true)
          await run(async () => {
            for (const file of files) await uploadDocument(file)
          })
          setReading(false)
        }}
      />
    </>
  )
}

function AmountField({ ctx, run, variant }: { ctx: NeedContext; run: RunNeed; variant: 'accent' | 'secondary' }) {
  const [rm, setRm] = useState('')
  const [busy, busyRun] = useBusy(run)
  const save = () => {
    const amount = Number(rm.replace(/,/g, ''))
    return busyRun(async () => {
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Type The Deposit In Ringgit, For Example 12000.')
      await saveOption(ctx.bookingId, { paidSen: Math.round(amount * 100) })
    })
  }
  return (
    <div className="flex items-center gap-2">
      <Input
        inputMode="decimal"
        aria-label="Deposit paid (RM)"
        placeholder="12000"
        value={rm}
        onChange={(event) => setRm(event.target.value)}
        className="h-9 w-32"
      />
      <Button variant={variant} disabled={busy} onClick={() => void save()}>
        Save
      </Button>
    </div>
  )
}

function EspaFields({
  keys,
  ctx,
  espa,
  run,
  main
}: {
  keys: EspaDetailKey[]
  ctx: NeedContext
  espa: NonNullable<FlowView['espaDetails']>
  run: RunNeed
  main: boolean
}) {
  const [values, setValues] = useState<Partial<Record<EspaDetailKey, string>>>({})
  const [busy, busyRun] = useBusy(run)
  const typed = keys.filter((key) => (values[key] ?? '').trim() !== '')
  const save = () =>
    busyRun(async () => {
      const { groups } = espa
      const buyer = Object.fromEntries(BUYER_KEYS.map((key) => [key, groups.buyer[key]])) as unknown as EspaBuyerDetails
      const witness: EspaWitnessDetails = { ...groups.witness }
      for (const key of typed) {
        const [group, field] = key.split('.') as ['buyer' | 'witness', string]
        const value = (values[key] ?? '').trim()
        if (group === 'buyer') (buyer as unknown as Record<string, string | null>)[field] = value
        else (witness as unknown as Record<string, string | null>)[field] = value
      }
      await saveEspaDetails(ctx.bookingId, { buyer, witness })
    })
  return (
    <div className="space-y-3">
      {keys.map((key) => (
        <div key={key} className="max-w-md space-y-1">
          <Label htmlFor={`need-${key}`}>{ESPA_DETAIL_LABELS[key]}</Label>
          <Input
            id={`need-${key}`}
            value={values[key] ?? ''}
            onChange={(event) => setValues((before) => ({ ...before, [key]: event.target.value }))}
          />
        </div>
      ))}
      <Button
        variant={main ? 'accent' : 'secondary'}
        disabled={typed.length === 0 || busy}
        {...(main ? { 'data-flow-main': '' } : {})}
        onClick={() => void save()}
      >
        {typed.length > 0 ? `Save ${typed.length} ${typed.length === 1 ? 'Detail' : 'Details'}` : 'Save Details'}
      </Button>
    </div>
  )
}
