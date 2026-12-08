/**
 * Renovation Packages card (Manager): the fit-out packages a booking can pick and a viewer can preview in a
 * unit. Each is a name, a price and one furniture-and-finish set from the interior assets.
 */
import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { saveRenovationPackages, type RenovationPackage } from '@/lib/api'
import { useRenovationPackages } from '@/lib/renovation'
import { usePersona } from '@/lib/persona'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { notify } from '@/components/ui/toastConfig'

const FALLBACK_SETS = ['modern-warm', 'scandi-light']

/** Furniture sets the interior assets ship, without the empty `bare` one. */
function useSets(): string[] {
  const [sets, setSets] = useState(FALLBACK_SETS)
  useEffect(() => {
    let live = true
    fetch('/interior/manifest.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((m: { packs?: Record<string, unknown> } | null) => {
        const ids = Object.keys(m?.packs ?? {}).filter((id) => id !== 'bare')
        if (live && ids.length) setSets(ids)
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])
  return sets
}

const label = (id: string) =>
  id
    .split('-')
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join(' ')

export function RenovationPackagesCard() {
  const { profile } = usePersona()
  const canEdit = profile.persona === 'manager'
  const { packages, loading, error, set } = useRenovationPackages()
  const sets = useSets()
  const [edited, setEdited] = useState<RenovationPackage[] | null>(null)
  const rows = edited ?? packages
  const dirty = edited !== null
  const [busy, setBusy] = useState(false)
  // IDs are never handed out twice, even after the highest one is deleted before saving: bookings point at them.
  const issued = useRef(0)
  const locked = loading || error !== null

  const edit = (i: number, patch: Partial<RenovationPackage>) => {
    setEdited(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  }
  const add = () => {
    const highest = [...packages, ...rows].reduce(
      (max, r) => Math.max(max, Number(/^RP-(\d+)$/.exec(r.id)?.[1] ?? 0)),
      0
    )
    issued.current = Math.max(issued.current, highest) + 1
    const n = issued.current
    const first = sets[0] ?? 'modern-warm'
    setEdited([...rows, { id: `RP-${n}`, name: '', priceRm: 0, packId: first, finishId: first }])
  }
  const save = async () => {
    if (rows.some((r) => !r.name.trim())) return notify.error('Every Package Needs A Name.')
    setBusy(true)
    try {
      set(await saveRenovationPackages(rows))
      setEdited(null)
      notify.success('Renovation Packages Saved.')
    } catch (cause) {
      notify.error(cause instanceof Error ? cause.message : 'Renovation Packages Could Not Be Saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="border-border shadow-card">
      <CardContent className="flex flex-col gap-4 p-4 sm:p-5">
        <div>
          <h2 className="text-base font-semibold">Renovation Packages</h2>
          <p className="text-[13px] text-muted-foreground">
            Buyers Can Pick A Package On Their Booking. Viewers Can Preview Any Of Them Inside A Unit.
          </p>
        </div>
        {error && (
          <p role="alert" className="text-sm text-status-danger-fg">
            {error} Reload The Page Before Changing Packages.
          </p>
        )}
        {!canEdit && (
          <p className="rounded-md border border-border p-3 text-sm text-muted-foreground">
            Only A Manager Can Change Renovation Packages.
          </p>
        )}
        <fieldset disabled={!canEdit || busy || locked} className="flex flex-col gap-2 disabled:opacity-60">
          {rows.map((r, i) => (
            <div key={r.id} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_9rem_11rem_auto]">
              <Input
                value={r.name}
                onChange={(e) => edit(i, { name: e.target.value })}
                aria-label={`Name, package ${i + 1}`}
                placeholder="Package name"
                className="h-9"
                maxLength={60}
              />
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-muted-foreground">RM</span>
                <Input
                  value={r.priceRm || ''}
                  inputMode="numeric"
                  onChange={(e) => edit(i, { priceRm: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                  aria-label={`Price in RM, package ${i + 1}`}
                  className="h-9 pl-10 font-mono tabular-nums"
                />
              </div>
              <Select value={r.packId} onValueChange={(v) => edit(i, { packId: v, finishId: v })}>
                <SelectTrigger aria-label={`Furniture set, package ${i + 1}`} className="h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...new Set([...sets, r.packId])].map((id) => (
                    <SelectItem key={id} value={id}>
                      {label(id)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove package ${i + 1}`}
                onClick={() => {
                  setEdited(rows.filter((_, j) => j !== i))
                }}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          {rows.length === 0 && <p className="text-sm text-muted-foreground">No Packages Yet. Add One Below.</p>}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="secondary" size="sm" onClick={add}>
              <Plus /> Add Package
            </Button>
            <Button type="button" size="sm" onClick={() => void save()} disabled={!dirty || locked}>
              Save Packages
            </Button>
          </div>
        </fieldset>
      </CardContent>
    </Card>
  )
}
