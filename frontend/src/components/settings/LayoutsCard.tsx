/**
 * Layouts card (Manager): one DXF floor plan per layout, which units use which layout
 * (block + unit range), and an optional site plan that fills the rest. Settings ranges win.
 */
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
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
import { FoldItem } from '@/components/ui/fold'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/v2/Card'
import { notify } from '@/components/ui/toastConfig'
import { clearUnitLayoutCache } from '@/components/sales-chart/interior/layoutLookup'

const LABEL = 'text-xs leading-4 text-v2-text-secondary'
const FIELD =
  'h-10 min-w-0 rounded-v2-sm border-v2-hairline bg-v2-surface-muted text-[15px] focus:border-v2-focus focus:ring-v2-focus disabled:border-v2-hairline disabled:bg-v2-surface-muted disabled:text-v2-text-muted motion-reduce:transition-none'
const MOTION = 'motion-reduce:transition-none motion-reduce:active:scale-100'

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
  // Each range keeps a key of its own, so removing one folds away that row and no other.
  const [rules, setRules] = useState<(LayoutRule & { key: number })[]>([])
  const nextKey = useRef(0)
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
    const keys = next.rules.map(() => nextKey.current++)
    setRules((current) => next.rules.map((rule, i) => ({ ...rule, key: current[i]?.key ?? keys[i]! })))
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
  const locked = busy || data === null || loadError !== null

  const choose = (to: string | 'site-plan') => {
    target.current = to
    fileInput.current?.click()
  }
  const onFile = async (file: File | undefined) => {
    if (!canEdit || locked || !file) return
    const to = target.current
    setBusy(true)
    setFailure(null)
    try {
      if (to === 'site-plan') {
        const r = await uploadSitePlan(file)
        setSiteResult(`Site plan found ${r.found} units.${r.kept ? ` ${r.kept} already set here and kept.` : ''}`)
      } else {
        await uploadLayoutPlan(to, file)
        notify.success(`Layout ${to} Plan Saved.`, { href: '/settings' })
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
      await saveLayoutRules(rules.map(({ block, from, to, layout }) => ({ block, from, to, layout })))
      notify.success('Unit Ranges Saved.', { href: '/settings' })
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
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className={LABEL}>Unit Layouts</h3>
      {loadError ? (
        <p role="alert" className="text-sm text-v2-danger-fg">
          {loadError}
        </p>
      ) : data === null ? (
        <p role="status" className="text-[13px] text-v2-text-muted">
          Loading Layouts…
        </p>
      ) : names.length ? (
        <ul className="divide-y divide-v2-hairline">
          {names.map((name) => {
            const plan = planFor(name)
            return (
              <li key={name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
                <span className="min-w-0 break-words text-[15px]">Layout {name}</span>
                <div className="flex flex-wrap items-center gap-4">
                  {plan && (
                    <span className="text-[13px] text-v2-text-secondary">
                      {plan.rooms} {plan.rooms === 1 ? 'room' : 'rooms'}
                    </span>
                  )}
                  <StatusPill tone={plan ? 'positive' : 'neutral'}>{plan ? 'DXF Ready' : 'No Plan'}</StatusPill>
                  {canEdit && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className={MOTION}
                      disabled={locked}
                      onClick={() => choose(name)}
                      aria-label={`${plan ? 'Replace' : 'Upload'} DXF for layout ${name}`}
                    >
                      {plan ? 'Replace' : 'Upload DXF'}
                    </Button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-[13px] text-v2-text-muted">No Layouts Yet</p>
      )}
      {canEdit && (
        <input
          ref={fileInput}
          type="file"
          accept=".dxf,.dwg"
          className="hidden"
          aria-label="Choose a DXF file"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      )}
      {canEdit && (
        <fieldset
          disabled={locked}
          className="grid min-w-0 grid-cols-1 gap-6 border-t border-v2-hairline pt-4 xl:grid-cols-2"
        >
          <div className="flex min-w-0 flex-col gap-3">
            <p className="text-[13px] text-v2-text-secondary">
              Upload one DXF per layout. If you have a DWG file, save it as DXF in AutoCAD first.
            </p>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-layout-name" className={LABEL}>
                New Layout Name
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id="new-layout-name"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="For example C"
                  className={FIELD}
                  maxLength={40}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className={`${MOTION} shrink-0 whitespace-nowrap`}
                  onClick={addLayout}
                >
                  <Plus aria-hidden="true" className="size-4" /> Add Layout
                </Button>
              </div>
            </div>
            {failure && (
              <div role="alert" className="rounded-v2-sm bg-v2-danger-bg p-3 text-sm">
                <p className="break-words text-[13px] text-v2-danger-fg">
                  <span className="font-medium">{failure.file} Could Not Be Read.</span> {plainFailure(failure.message)}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className={MOTION}
                    onClick={() => choose(target.current)}
                  >
                    Choose Another File
                  </Button>
                  <Button type="button" variant="ghost" size="sm" className={MOTION} onClick={() => setShowRule(true)}>
                    See Layer Rule
                  </Button>
                </div>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <p className={LABEL}>Unit To Layout</p>
            <div className="flex flex-col">
              {rules.length > 0 && (
                <div className="grid grid-cols-[3.5rem_1fr_1fr_1fr_auto] items-center gap-2" aria-hidden="true">
                  <span className={LABEL}>Block</span>
                  <span className={LABEL}>First Unit</span>
                  <span className={LABEL}>Last Unit</span>
                  <span className={LABEL}>Layout</span>
                  <span className="w-9" />
                </div>
              )}
              {/* Mounted with the saved ranges, so only a range added or removed here moves. */}
              {data && (
                <AnimatePresence initial={false}>
                  {rules.map((r, i) => (
                    <FoldItem key={r.key}>
                      <div className="grid grid-cols-[3.5rem_1fr_1fr_1fr_auto] items-center gap-2 pt-2">
                        <Input
                          value={r.block}
                          onChange={(e) => edit(i, 'block', e.target.value)}
                          aria-label={`Block, range ${i + 1}`}
                          className={`${FIELD} px-2`}
                        />
                        <Input
                          value={r.from}
                          onChange={(e) => edit(i, 'from', e.target.value)}
                          aria-label={`First unit, range ${i + 1}`}
                          className={`${FIELD} px-2`}
                        />
                        <Input
                          value={r.to}
                          onChange={(e) => edit(i, 'to', e.target.value)}
                          aria-label={`Last unit, range ${i + 1}`}
                          className={`${FIELD} px-2`}
                        />
                        <Input
                          value={r.layout}
                          onChange={(e) => edit(i, 'layout', e.target.value)}
                          aria-label={`Layout, range ${i + 1}`}
                          className={`${FIELD} px-2`}
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className={MOTION}
                          aria-label={`Remove Range ${i + 1}`}
                          onClick={() => {
                            setRules((current) => current.filter((_, j) => j !== i))
                            setDirty(true)
                          }}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </FoldItem>
                  ))}
                </AnimatePresence>
              )}
              {rules.length === 0 && <p className="text-[13px] text-v2-text-muted">No Ranges Set Yet</p>}
              {rules.length > 0 && (
                <p className="pt-2 text-xs text-v2-text-muted">Enter unit numbers like 01 or 03A.</p>
              )}
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={MOTION}
                onClick={() => {
                  const key = nextKey.current++
                  setRules((current) => [...current, { key, block: '', from: '01', to: '01', layout: names[0] ?? '' }])
                  setDirty(true)
                }}
              >
                <Plus aria-hidden="true" className="size-4" /> Add A Range
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className={MOTION}
                disabled={!dirty}
                onClick={() => void save()}
              >
                Save Ranges
              </Button>
            </div>

            <p className="mt-2 text-sm font-medium">Site Plan (Optional)</p>
            <button
              type="button"
              onClick={() => choose('site-plan')}
              className="rounded-v2-sm border border-dashed border-v2-strong p-3 text-left text-[13px] text-v2-text-secondary hover:bg-v2-hover focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-v2-focus disabled:text-v2-text-muted"
            >
              Choose Site Plan DXF
            </button>
            <p className="text-[13px] text-v2-text-secondary">
              The site plan fills units outside the ranges you set here.
            </p>
            {siteResult && <p className="text-[13px] text-v2-text-muted">{siteResult}</p>}
            {!siteResult && data && data.siteUnits > 0 && (
              <p className="text-[13px] text-v2-text-muted">Site Plan On File: {data.siteUnits} Units.</p>
            )}
          </div>
        </fieldset>
      )}
      <Dialog open={showRule} onOpenChange={setShowRule}>
        <DialogContent className="rounded-v2-lg border-v2-hairline bg-v2-surface font-v2-sans text-v2-text shadow-v2-card motion-reduce:animate-none">
          <DialogHeader>
            <DialogTitle>Layer Rule For Floor Plans</DialogTitle>
            <DialogDescription className="text-v2-text-secondary">
              Draw each shape on the layer named below, in millimetres, and save the drawing as DXF.
            </DialogDescription>
          </DialogHeader>
          <dl className="flex flex-col gap-2 text-sm">
            {LAYER_HELP.map(([layer, what]) => (
              <div key={layer}>
                <dt className="font-v2-mono font-medium">{layer}</dt>
                <dd className="text-v2-text-muted">{what}</dd>
              </div>
            ))}
          </dl>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secondary" size="sm" className={MOTION}>
                Close
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
