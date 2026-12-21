/**
 * The three HIMS eSPA signers (buyer, Buyer's Witness, Developer) with per-row Tick As Signed and
 * Take Tick Back actions, plus the fixed HIMS reminder note.
 */
import { useState } from 'react'
import type { IsoDate, Signer } from '@mortar/core'
import { Button } from '@/components/ui/button'
import type { FlowView } from '@/lib/api'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function shortDate(iso: IsoDate): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) return iso
  const month = MONTHS[Number(match[2]) - 1]
  return month ? `${Number(match[3])} ${month}` : iso
}

export function SignerList({
  signers,
  buyerName,
  canTick = true,
  onTick,
  onUntick
}: {
  signers: NonNullable<FlowView['signers']>
  buyerName: string
  canTick?: boolean
  onTick: (who: Signer) => Promise<void> | void
  onUntick: (who: Signer) => Promise<void> | void
}) {
  const [busy, setBusy] = useState<Signer | null>(null)
  const firstName = buyerName.trim().split(/\s+/)[0] || 'Buyer'

  const labelFor = (who: Signer): string => {
    if (who === 'buyer') return firstName
    if (who === 'buyer_witness') return "Buyer's Witness"
    return 'Developer'
  }

  const runRow = async (who: Signer, action: () => Promise<void> | void) => {
    setBusy(who)
    try {
      await action()
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-3">
      <ul aria-label="Signers" className="space-y-2">
        {signers.map((signer) => {
          const signed = signer.signedOn !== null
          return (
            <li
              key={signer.who}
              className="flex flex-wrap items-center justify-between gap-2 rounded-v2-md border border-v2-hairline px-3.5 py-2.5"
            >
              <span className="min-w-0 text-[15px] font-medium text-v2-text">{labelFor(signer.who)}</span>
              <div className="flex flex-wrap items-center gap-2">
                {signed ? (
                  <>
                    <span className="inline-flex whitespace-nowrap rounded-full bg-v2-positive-bg px-2.5 py-0.5 text-[12px] font-medium text-v2-positive-fg">
                      Signed on {shortDate(signer.signedOn!)}
                    </span>
                    {signer.canUntick && (
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        className="min-h-8 px-2"
                        disabled={busy !== null}
                        onClick={() => void runRow(signer.who, () => onUntick(signer.who))}
                      >
                        Take Tick Back
                      </Button>
                    )}
                  </>
                ) : (
                  <>
                    {signer.nudge && (
                      <span className="inline-flex whitespace-nowrap rounded-full bg-v2-warning-bg px-2.5 py-0.5 text-[12px] font-medium text-v2-warning-fg">
                        Waiting
                      </span>
                    )}
                    {canTick && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busy !== null}
                        onClick={() => void runRow(signer.who, () => onTick(signer.who))}
                      >
                        Tick As Signed
                      </Button>
                    )}
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      {signers.some((signer) => signer.signedOn === null) && (
        <p className="rounded-v2-md bg-v2-surface-muted p-3 text-[13px] text-v2-text-secondary">
          Mortar cannot see HIMS. Check the Status eSPA and Digital Signature page in HIMS, then tick.
        </p>
      )}
    </div>
  )
}
