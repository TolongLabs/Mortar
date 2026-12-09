/**
 * Layouts card (Manager): one DXF floor plan per layout, which units use which layout
 * (block + unit range), and an optional site plan that fills the rest. Settings ranges win.
 */
import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  fetchLayouts,
  saveLayoutRules,
  uploadLayoutPlan,
  uploadSitePlan,
  type LayoutRule,
  type LayoutsOverview
} from '@/lib/api'
import { usePersona } from '@/lib/persona'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { InfoTooltip } from '@/components/ui/InfoTooltip'
import { notify } from '@/components/ui/toastConfig'
import { clearUnitLayoutCache } from '@/components/sales-chart/interior/layoutLookup'

const EYEBROW = 'text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground'

/** The server names what is missing and what was found; say it once, in order, with the next step. */
function plainFailure(message: string): string {
  const m = /^The drawing is missing (.+?)\. Layers found: (.+?)\./.exec(message)
  if (!m) return message.replace(/\s*Draw the shapes[^.]*\./, '')
  const missing = m[1]!.replace(/, ([^,]+)$/, ' or $1')
  return `It has no ${missing} layer. Layers found: ${m[2]}. Rename them in AutoCAD and upload again.`
}

const LAYER_HELP = [
  ['M-WALL', 'Closed outlines of the wall solids. Required.'],
  [
    'M-ROOM',
    'One closed outline per room, with the room type written inside it (LIVING, DINING, KITCHEN, BED, MASTER BED, BATH, YARD, BALCONY). Required.'
  ],
  ['M-DOOR', 'One line or box across each door opening.'],
  ['M-WINDOW', 'One line or box across each window opening.'],
  ['M-FURN', 'Optional. A block or point named for the furniture slot, where it should stand.'],
  ['M-UNIT', 'Site plan only: one closed outline per unit, with the unit and layout written inside, like A-21-01 A.']
] as const

export function LayoutsCard() {
  const { profile } = usePersona()
  const canEdit = profile.persona === 'manager'
  const [data, setData] = useState<LayoutsOverview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [rules, setRules] = useState<LayoutRule[]>([])
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ file: string; message: string } | null>(null)
  const [siteResult, setSiteResult] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [showRule, setShowRule] = useState(false)
  const [extra, setExtra] = useState<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const target = useRef<string | 'site-plan'>('site-plan')

  const apply = (next: LayoutsOverview) => {
    setData(next)
    setRules(next.rules)
    setDirty(false)
    setLoadError(null)
  }
  // After an upload the plans refresh, but ranges the Manager is still editing stay as typed.
  const load = (keepEdits = false) =>
    fetchLayouts()
      .then((next) => (keepEdits && dirty ? setData(next) : apply(next)))
      .catch((cause) => setLoadError(cause instanceof Error ? cause.message : 'Layouts Could Not Be Loaded.'))
  useEffect(() => {
    let live = true
    fetchLayouts()
      .then((next) => live && apply(next))
      .catch((cause) => live && setLoadError(cause instanceof Error ? cause.message : 'Layouts Could Not Be Loaded.'))
    return () => {
      live = false
    }
  }, [])

  const names = [
    ...new Set([...(data?.plans.map((p) => p.name) ?? []), ...rules.map((r) => r.layout).filter(Boolean), ...extra])
  ].sort()
  const planFor = (name: string) => data?.plans.find((p) => p.name === name)

  const choose = (to: string | 'site-plan') => {
    target.current = to
    fileInput.current?.click()
  }
  const onFile = async (file: File | undefined) => {
    if (!file) return
    const to = target.current
    setBusy(true)
    setFailure(null)
    try {
      if (to === 'site-plan') {
        const r = await uploadSitePlan(file)
        setSiteResult(`Site plan found ${r.found} units.${r.kept ? ` ${r.kept} already set here and kept.` : ''}`)
      } else {
        await uploadLayoutPlan(to, file)
        notify.success(`Layout ${to} Plan Saved.`)
      }
      clearUnitLayoutCache()
      await load(true)
    } catch (cause) {
      setFailure({ file: file.name, message: cause instanceof Error ? cause.message : 'The File Could Not Be Read.' })
    } finally {
      setBusy(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  const edit = (i: number, field: keyof LayoutRule, value: string) => {
    setRules((current) => current.map((r, j) => (j === i ? { ...r, [field]: value } : r)))
    setDirty(true)
  }
  const save = async () => {
    setBusy(true)
    try {
      await saveLayoutRules(rules)
      notify.success('Unit Ranges Saved.')
      clearUnitLayoutCache()
      await load()
    } catch (cause) {
      notify.error(cause instanceof Error ? cause.message : 'Unit Ranges Could Not Be Saved.')
    } finally {
      setBusy(false)
    }
  }
  const addLayout = () => {
    const name = newName.trim()
    if (name && !names.includes(name)) setExtra((current) => [...current, name])
    setNewName('')
  }

  return (
    <Card className="border-border shadow-card">
      <CardContent className="flex flex-col gap-5 p-4 sm:p-5">
        <div>
          <h2 className="flex items-center text-base font-semibold">
            Layouts
            <InfoTooltip
              label="About Layouts"
              text="Upload A DXF Or DWG Per Layout. Mortar Raises Walls, Doors And Windows Into 3D."
            />
          </h2>
          <p className="text-[13px] text-muted-foreground">
            Upload A DXF Or DWG Per Layout. Mortar Converts A DWG On The Server.
          </p>
        </div>
        {!canEdit && (
          <p className="rounded-md border border-border p-3 text-sm text-muted-foreground">
            Only A Manager Can Change Layouts.
          </p>
        )}
        {loadError && (
          <p role="alert" className="text-sm text-status-danger-fg">
            {loadError}
          </p>
        )}
        <input
          ref={fileInput}
          type="file"
          accept=".dxf,.dwg"
          className="hidden"
          aria-label="Choose a DXF file"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <fieldset
          disabled={!canEdit || busy || data === null || loadError !== null}
          className="grid grid-cols-1 gap-6 disabled:opacity-60 lg:grid-cols-2"
        >
          <div className="flex flex-col gap-3">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1 pr-2 font-medium">Layout</th>
                    <th className="py-1 pr-2 font-medium">Plan</th>
                    <th className="py-1 pr-2 font-medium">Rooms</th>
                    <th className="py-1" />
                  </tr>
                </thead>
                <tbody>
                  {names.map((name) => {
                    const plan = planFor(name)
                    return (
                      <tr key={name} className="border-t border-border">
                        <td className="py-2 pr-2 font-medium">Layout {name}</td>
                        <td className="py-2 pr-2">
                          <StatusPill tone={plan ? 'positive' : 'neutral'}>{plan ? 'DXF Ready' : 'No Plan'}</StatusPill>
                        </td>
                        <td className="py-2 pr-2">{plan ? plan.rooms : 'None'}</td>
                        <td className="py-2 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant={plan ? 'secondary' : 'default'}
                            onClick={() => choose(name)}
                            aria-label={`${plan ? 'Replace' : 'Upload'} DXF for layout ${name}`}
                          >
                            {plan ? 'Replace' : 'Upload DXF'}
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                  {names.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-3 text-muted-foreground">
                        No Layouts Yet. Add One Below.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-layout-name" className="text-sm font-medium">
                New Layout Name
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id="new-layout-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="For example C"
                  className="h-9"
                  maxLength={40}
                />
                <Button type="button" variant="secondary" size="sm" onClick={addLayout}>
                  <Plus /> Add Layout
                </Button>
              </div>
            </div>
            {failure && (
              <div role="alert" className="rounded-md border border-status-danger bg-status-danger-bg p-3 text-sm">
                <p className="break-words text-[13px] text-status-danger-fg">
                  <span className="font-semibold">{failure.file} Could Not Be Read.</span>{' '}
                  {plainFailure(failure.message)}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={() => choose(target.current)}>
                    Choose Another File
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowRule(true)}>
                    See Layer Rule
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium">Unit To Layout</p>
            <div className="flex flex-col gap-2">
              {rules.length > 0 && (
                <div className="grid grid-cols-[3.5rem_1fr_1fr_1fr_auto] items-center gap-2" aria-hidden="true">
                  <span className={EYEBROW}>Block</span>
                  <span className={EYEBROW}>First Unit</span>
                  <span className={EYEBROW}>Last Unit</span>
                  <span className={EYEBROW}>Layout</span>
                  <span className="w-9" />
                </div>
              )}
              {rules.map((r, i) => (
                <div key={i} className="grid grid-cols-[3.5rem_1fr_1fr_1fr_auto] items-center gap-2">
                  <Input
                    value={r.block}
                    onChange={(e) => edit(i, 'block', e.target.value)}
                    aria-label={`Block, range ${i + 1}`}
                    className="h-9 px-2"
                  />
                  <Input
                    value={r.from}
                    onChange={(e) => edit(i, 'from', e.target.value)}
                    aria-label={`First unit, range ${i + 1}`}
                    className="h-9 px-2"
                  />
                  <Input
                    value={r.to}
                    onChange={(e) => edit(i, 'to', e.target.value)}
                    aria-label={`Last unit, range ${i + 1}`}
                    className="h-9 px-2"
                  />
                  <Input
                    value={r.layout}
                    onChange={(e) => edit(i, 'layout', e.target.value)}
                    aria-label={`Layout, range ${i + 1}`}
                    className="h-9 px-2"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove Range ${i + 1}`}
                    onClick={() => {
                      setRules((current) => current.filter((_, j) => j !== i))
                      setDirty(true)
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
              {rules.length === 0 && <p className="text-[13px] text-muted-foreground">No Ranges Set Yet.</p>}
              {rules.length > 0 && <p className="text-xs text-muted-foreground">Units Look Like 01 Or 03A.</p>}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setRules((current) => [...current, { block: '', from: '01', to: '01', layout: names[0] ?? '' }])
                  setDirty(true)
                }}
              >
                <Plus /> Add A Range
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!dirty || data === null || loadError !== null}
                onClick={() => void save()}
              >
                Save Ranges
              </Button>
            </div>

            <p className="mt-2 text-sm font-medium">Site Plan (Optional)</p>
            <button
              type="button"
              onClick={() => choose('site-plan')}
              className="rounded-md border border-dashed border-input p-3 text-left text-[13px] text-muted-foreground hover:bg-accent"
            >
              Choose site-plan.dxf. It Fills Units Not Covered Above; Ranges You Set By Hand Win.
            </button>
            {siteResult && <p className="text-[13px] text-muted-foreground">{siteResult}</p>}
            {!siteResult && data && data.siteUnits > 0 && (
              <p className="text-[13px] text-muted-foreground">Site Plan On File: {data.siteUnits} Units.</p>
            )}
          </div>
        </fieldset>
        <Dialog open={showRule} onOpenChange={setShowRule}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Layer Rule For Floor Plans</DialogTitle>
              <DialogDescription>
                Draw each shape on the layer named below, in millimetres, and save the drawing as DXF or DWG.
              </DialogDescription>
            </DialogHeader>
            <dl className="flex flex-col gap-2 text-sm">
              {LAYER_HELP.map(([layer, what]) => (
                <div key={layer}>
                  <dt className="font-mono font-semibold">{layer}</dt>
                  <dd className="text-muted-foreground">{what}</dd>
                </div>
              ))}
            </dl>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="secondary">
                  Close
                </Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  )
}
