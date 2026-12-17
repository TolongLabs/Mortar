/**
 * The offers a bank has sent, as plain tiles (one offer) or a comparison table (several). Fields the server could not
 * read are editable ("Not found, type it in"); fields an AI reading filled in are labelled so staff check the letter.
 */
import { useState } from 'react'
import type { FlowOffer } from '@mortar/core'
import { formatDate, formatRm } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { documentFileUrl } from '@/lib/api'

type Field = 'amountRm' | 'ratePct' | 'monthlyRm' | 'acceptBy'
const FIELDS: { id: Field; label: string; show: (o: FlowOffer) => string }[] = [
  { id: 'amountRm', label: 'Loan', show: (o) => formatRm(o.amountRm) },
  { id: 'ratePct', label: 'Interest', show: (o) => `${o.ratePct}% a year` },
  { id: 'monthlyRm', label: 'A month', show: (o) => formatRm(o.monthlyRm) },
  { id: 'acceptBy', label: 'Accept by', show: (o) => formatDate(o.acceptBy) }
]

/** True when Says Yes may be pressed: the bank and the loan amount are filled in. */
export const offerIsComplete = (offer: FlowOffer | undefined): boolean =>
  Boolean(offer && offer.bank.trim() !== '' && offer.amountRm !== null)

export function OfferPanel({
  offers,
  selectedId,
  onSelect,
  canEdit,
  onSave
}: {
  offers: FlowOffer[]
  selectedId: string | null
  onSelect: (id: string) => void
  /** The server listed `edit_offer` for this person. */
  canEdit: boolean
  onSave: (offerId: string, fields: Record<string, string | number>) => Promise<boolean>
}) {
  // Typed values per offer, kept as text until saved.
  const [typed, setTyped] = useState<Record<string, Partial<Record<Field | 'bank', string>>>>({})
  const [typeError, setTypeError] = useState<string | null>(null)
  if (offers.length === 0) return null

  const set = (offer: FlowOffer, field: Field | 'bank', value: string) =>
    setTyped((all) => ({ ...all, [offer.id]: { ...all[offer.id], [field]: value } }))

  const save = async (offer: FlowOffer) => {
    const entry = typed[offer.id] ?? {}
    const fields: Record<string, string | number> = {}
    for (const [key, value] of Object.entries(entry)) {
      const text = (value ?? '').trim()
      if (text === '') continue
      fields[key] = key === 'bank' || key === 'acceptBy' ? text : Number(text.replace(/,/g, ''))
    }
    if (Object.values(fields).some((v) => typeof v === 'number' && !Number.isFinite(v))) {
      setTypeError('Type the amount and rate as numbers, and the date as YYYY-MM-DD.')
      return
    }
    setTypeError(null)
    // A failed save keeps what was typed.
    if (await onSave(offer.id, fields)) setTyped((all) => ({ ...all, [offer.id]: {} }))
  }

  const cell = (offer: FlowOffer, f: (typeof FIELDS)[number]) => {
    const value = offer[f.id]
    if (value !== null && value !== undefined) {
      return (
        <>
          {f.show(offer)}
          {offer.aiRead.includes(f.id) && (
            <span className="ml-2 text-[12px] font-normal text-v2-text-secondary">Read by AI, check the letter</span>
          )}
        </>
      )
    }
    return canEdit ? (
      <Input
        aria-label={`${offer.bank} ${f.label}: Not found, type it in`}
        placeholder="Not found, type it in"
        inputMode={f.id === 'acceptBy' ? 'text' : 'decimal'}
        value={typed[offer.id]?.[f.id] ?? ''}
        onChange={(event) => set(offer, f.id, event.target.value)}
        className="h-9"
      />
    ) : (
      <span className="text-v2-text-secondary">Not found</span>
    )
  }

  const dirty = (offer: FlowOffer) => Object.values(typed[offer.id] ?? {}).some((v) => (v ?? '').trim() !== '')
  const bankCell = (offer: FlowOffer) =>
    offer.bank.trim() !== '' ? (
      offer.bank
    ) : canEdit ? (
      <Input
        aria-label="Bank: Not found, type it in"
        placeholder="Not found, type it in"
        value={typed[offer.id]?.bank ?? ''}
        onChange={(event) => set(offer, 'bank', event.target.value)}
        className="h-9"
      />
    ) : (
      'Bank not found'
    )

  const saveRow = (offer: FlowOffer) =>
    dirty(offer) && (
      <>
        <Button type="button" variant="secondary" size="sm" onClick={() => void save(offer)}>
          Save Offer Details
        </Button>
        {typeError && (
          <span role="alert" className="text-[13px] text-v2-danger-fg">
            {typeError}
          </span>
        )}
      </>
    )
  const letter = (offer: FlowOffer) =>
    offer.documentId && (
      <a
        className="text-[13px] text-v2-link underline-offset-4 hover:underline"
        href={documentFileUrl(offer.documentId)}
        target="_blank"
        rel="noreferrer"
      >
        Open the offer letter
      </a>
    )
  const checkNote = (offer: FlowOffer) =>
    offer.nameUnit !== 'match' && (
      <p className="text-[13px] text-v2-warning-fg">
        {offer.nameUnit === 'mismatch'
          ? 'The name or unit on this letter differs from the booking. Check the letter.'
          : 'Check the name and unit on the letter yourself.'}
      </p>
    )

  if (offers.length === 1) {
    const offer = offers[0]
    return (
      <div className="space-y-3">
        <p className="text-[15px] font-medium text-v2-text">{bankCell(offer)}</p>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FIELDS.map((f) => (
            <div key={f.id} className="rounded-v2-md bg-v2-surface-muted p-3">
              <dt className="text-[12px] text-v2-text-secondary">{f.label}</dt>
              <dd className="mt-1 text-[15px] font-medium text-v2-text">{cell(offer, f)}</dd>
            </div>
          ))}
        </dl>
        {checkNote(offer)}
        <div className="flex flex-wrap items-center gap-3">
          {saveRow(offer)}
          {letter(offer)}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <RadioGroup
        value={selectedId ?? ''}
        onValueChange={onSelect}
        aria-label="Choose an offer"
        className="overflow-x-auto"
      >
        <table className="w-full min-w-[480px] border-collapse text-left text-[14px]">
          <thead>
            <tr>
              <th scope="col" className="p-2" />
              {offers.map((offer) => (
                <th key={offer.id} scope="col" className="p-2 align-top font-medium">
                  <div className="flex items-start gap-2">
                    <RadioGroupItem
                      value={offer.id}
                      id={`offer-${offer.id}`}
                      aria-label={`Choose ${offer.bank || 'this offer'}`}
                    />
                    <Label htmlFor={`offer-${offer.id}`} className="font-medium">
                      {bankCell(offer)}
                    </Label>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FIELDS.map((f) => (
              <tr key={f.id} className="border-t border-v2-hairline">
                <th scope="row" className="p-2 text-[13px] font-normal text-v2-text-secondary">
                  {f.label}
                </th>
                {offers.map((offer) => (
                  <td key={offer.id} className="p-2">
                    {cell(offer, f)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </RadioGroup>
      {offers.map((offer, index) => (
        <div key={offer.id} className="space-y-1">
          {offers.findIndex((other) => other.nameUnit === offer.nameUnit) === index && checkNote(offer)}
          <div className="flex flex-wrap items-center gap-3">
            {saveRow(offer)}
            {letter(offer)}
          </div>
        </div>
      ))}
    </div>
  )
}
