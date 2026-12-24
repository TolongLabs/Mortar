/**
 * Renovation Packages card (Manager): the fit-out packages a booking can pick and a viewer can preview in a
 * unit. Each is a name, a price and one furniture-and-finish set from the interior assets.
 */
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { Plus, Trash2 } from 'lucide-react'
import { saveRenovationPackages, type RenovationPackage } from '@/lib/api'
import { useRenovationPackages } from '@/lib/renovation'
import { usePersona } from '@/lib/persona'
import { Button } from '@/components/ui/button'
import { CardContent } from '@/components/ui/card'
import { FoldItem } from '@/components/ui/fold'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NumberField } from '@/components/ui/NumberField'
import { CARD } from '@/components/v2/Card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { notify } from '@/components/ui/toastConfig'

const FIELD =
  'h-10 w-full min-w-0 rounded-v2-sm border-v2-hairline bg-v2-surface-muted text-[15px] focus:border-v2-focus focus:ring-v2-focus disabled:border-v2-hairline disabled:bg-v2-surface-muted disabled:text-v2-text-muted motion-reduce:transition-none'
const LABEL = 'text-xs leading-4 text-v2-text-secondary'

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
    if (!canEdit || busy || locked || !dirty) return
    if (rows.some((r) => !r.name.trim())) return notify.error('Every Package Needs A Name.')
    if (rows.some((r) => !Number.isFinite(r.priceRm))) return notify.error('Fix The Highlighted Prices Before Saving.')
    setBusy(true)
    try {
      set(await saveRenovationPackages(rows))
      setEdited(null)
      notify.success('Renovation Packages Saved.', { href: '/settings' })
    } catch (cause) {
      notify.error(cause instanceof Error ? cause.message : 'Renovation Packages Could Not Be Saved.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={CARD}>
      <CardContent className="flex min-w-0 flex-col gap-5 p-6">
        <p className="text-[15px] text-v2-text-secondary">
          Buyers can choose a package on their booking. Viewers can preview packages inside a unit.
        </p>
        {error && (
          <p role="alert" className="text-sm text-v2-danger-fg">
            {error} Reload the page before changing packages.
          </p>
        )}
        {!canEdit && (
          <p className="text-[15px] text-v2-text-secondary">Only a manager can change renovation packages.</p>
        )}
        <fieldset disabled={!canEdit || busy || locked} className="flex min-w-0 flex-col">
          {/* Mounted with the saved packages, so only a package added or removed here moves. */}
          {!loading && (
            <AnimatePresence initial={false}>
              {rows.map((r, i) => (
                <FoldItem key={r.id}>
                  <div className="pb-4 grid grid-cols-1 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,9rem)_minmax(0,11rem)_auto]">
                    <label className="flex min-w-0 flex-col gap-1">
                      <span className={LABEL}>Name</span>
                      <Input
                        value={r.name}
                        onChange={(e) => edit(i, { name: e.target.value })}
                        aria-label={`Name, package ${i + 1}`}
                        placeholder="Package name"
                        className={FIELD}
                        maxLength={60}
                      />
                    </label>
                    <label className="flex min-w-0 flex-col gap-1">
                      <span className={LABEL}>Price (RM)</span>
                      <NumberField
                        value={r.priceRm}
                        decimals
                        noun="Price"
                        onValue={(v) => edit(i, { priceRm: v })}
                        aria-label={`Price in RM, package ${i + 1}`}
                        className={`${FIELD} font-v2-mono tabular-nums`}
                      />
                    </label>
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <Label className={LABEL} htmlFor={`package-set-${i}`}>
                        Furniture Set
                      </Label>
                      <Select
                        value={r.packId}
                        disabled={!canEdit || busy || locked}
                        onValueChange={(v) => edit(i, { packId: v, finishId: v })}
                      >
                        <SelectTrigger
                          id={`package-set-${i}`}
                          aria-label={`Furniture set, package ${i + 1}`}
                          className={`${FIELD} data-[size=default]:h-10 disabled:[&>svg]:hidden`}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="rounded-v2-sm border-v2-hairline bg-v2-surface text-v2-text shadow-v2-card motion-reduce:animate-none">
                          {[...new Set([...sets, r.packId])].map((id) => (
                            <SelectItem className="focus:bg-v2-hover motion-reduce:transition-none" key={id} value={id}>
                              {label(id)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="mb-1 motion-reduce:transition-none motion-reduce:active:scale-100"
                        aria-label={`Remove package ${i + 1}`}
                        onClick={() => {
                          setEdited(rows.filter((_, j) => j !== i))
                        }}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </FoldItem>
              ))}
            </AnimatePresence>
          )}
          {loading && (
            <p role="status" className="pb-4 text-[13px] text-v2-text-muted">
              Loading Packages…
            </p>
          )}
          {!locked && rows.length === 0 && <p className="pb-4 text-sm text-v2-text-muted">No Packages Yet</p>}
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="motion-reduce:transition-none motion-reduce:active:scale-100"
                onClick={add}
              >
                <Plus className="size-4" /> Add Package
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="motion-reduce:transition-none motion-reduce:active:scale-100"
                disabled={!dirty || locked}
                onClick={() => void save()}
              >
                Save Packages
              </Button>
            </div>
          )}
        </fieldset>
      </CardContent>
    </div>
  )
}
