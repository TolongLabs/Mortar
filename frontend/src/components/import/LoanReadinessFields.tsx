import { FINANCING_LABELS, MAX_BANK_APPLIED, PRE_APPROVAL_LABELS, type Financing, type PreApproval } from '@mortar/core'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export type LoanReadiness = { financing: Financing | ''; bankApplied: string; preApproval: PreApproval | '' }

function Choice<T extends string>({
  label,
  labels,
  value,
  onChange
}: {
  label: string
  labels: Record<T, string>
  value: T | ''
  onChange: (value: T | '') => void
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium">{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {(Object.keys(labels) as T[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={value === key}
            onClick={() => onChange(value === key ? '' : key)}
            className={cn(
              'h-9 rounded-v2-xs border px-3 text-sm transition-colors motion-reduce:transition-none',
              value === key ? 'border-v2-text bg-v2-text/10 font-medium' : 'border-v2-hairline text-v2-text-muted'
            )}
          >
            {labels[key]}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Optional answers; nothing here is ever required, and picking a choice again clears it. */
export function LoanReadinessFields({
  index,
  value,
  onChange
}: {
  index: number
  value: LoanReadiness
  onChange: (next: LoanReadiness) => void
}) {
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-v2-xs border border-v2-hairline p-3">
      <div>
        <h4 className="text-sm font-semibold">Loan Readiness At Booking</h4>
        <p className="text-xs text-v2-text-muted">Optional: never blocks the booking.</p>
      </div>
      <Choice
        label="Financing"
        labels={FINANCING_LABELS}
        value={value.financing}
        onChange={(financing) => onChange({ ...value, financing })}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-medium" htmlFor={`bank-applied-${index}`}>
            Bank Applied
          </label>
          <Input
            id={`bank-applied-${index}`}
            aria-label={`Bank Applied For Booking ${index + 1}`}
            maxLength={MAX_BANK_APPLIED}
            value={value.bankApplied}
            onChange={(event) => onChange({ ...value, bankApplied: event.target.value })}
            className="h-9"
          />
        </div>
        <Choice
          label="Pre-Approval"
          labels={PRE_APPROVAL_LABELS}
          value={value.preApproval}
          onChange={(preApproval) => onChange({ ...value, preApproval })}
        />
      </div>
    </div>
  )
}
