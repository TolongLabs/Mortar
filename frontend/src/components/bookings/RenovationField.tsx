/**
 * The booking's Renovation Package: Sales Admin and Manager pick one (or none); everyone else reads it.
 * The price is set in Settings, so it shows here read-only.
 */
import { useState } from 'react'
import type { Booking } from '@mortar/core'
import { setBookingRenovation } from '@/lib/api'
import { useRenovationPackages } from '@/lib/renovation'
import { usePersona } from '@/lib/persona'
import { formatRm } from '@/components/case/format'
import { Card, CardContent } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { notify } from '@/components/ui/toastConfig'

const NONE = 'none'

export function RenovationField({ booking, onChanged }: { booking: Booking; onChanged: () => Promise<void> | void }) {
  const { persona } = usePersona()
  const { packages } = useRenovationPackages()
  const [busy, setBusy] = useState(false)
  const canEdit = persona === 'sales-admin' || persona === 'manager'
  const current = packages.find((p) => p.id === booking.renovationPackageId)

  // No packages set up and nothing picked: leave the page as it was.
  if (packages.length === 0 && !booking.renovationPackageId) return null

  const change = async (value: string) => {
    setBusy(true)
    try {
      await setBookingRenovation(booking.id, value === NONE ? null : value)
      await onChanged()
    } catch (cause) {
      notify.error(cause instanceof Error ? cause.message : 'The Renovation Package Could Not Be Saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4 md:p-6">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="booking-renovation">Renovation Package</Label>
          {canEdit ? (
            <Select value={current?.id ?? NONE} onValueChange={(v) => void change(v)} disabled={busy}>
              <SelectTrigger id="booking-renovation" className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>None</SelectItem>
                {packages.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {formatRm(p.priceRm)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm">{current ? `${current.name} · ${formatRm(current.priceRm)}` : 'None'}</p>
          )}
        </div>
        <p className="text-[13px] text-v2-text-secondary">
          {current
            ? `Price ${formatRm(current.priceRm)}, set in Settings. Not included in the SPA price.`
            : 'Packages are set in Settings.'}
        </p>
      </CardContent>
    </Card>
  )
}
