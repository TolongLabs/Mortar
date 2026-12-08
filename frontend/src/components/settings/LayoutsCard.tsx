/**
 * Layouts card (Manager): one DXF floor plan per layout, which units use which layout
 * (block + unit range), and an optional site plan that fills the rest. Settings ranges win.
 */
import { useEffect, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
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

const LAYER_RULE =
  'Mortar looks for the layers M-WALL (required), M-ROOM, M-DOOR, M-WINDOW and M-FURN. A site plan needs M-UNIT. Rename the layers in AutoCAD and upload again.'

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
  const [extra, setExtra] = useState<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const target = useRef<string | 'site-plan'>('site-plan')

  const apply = (next: LayoutsOverview) => {
    setData(next)
    setRules(next.rules)
    setDirty(false)
    setLoadError(null)
  }
  const load = () =>
    fetchLayouts()
      .then(apply)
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
      await load()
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
              text="Upload A DXF Per Layout. Mortar Raises Walls, Doors And Windows Into 3D."
            />
          </h2>
          <p className="text-[13px] text-muted-foreground">
            Upload A DXF Per Layout. DWG? Save As DXF From AutoCAD, Then Upload.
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
        <fieldset disabled={!canEdit || busy} className="grid grid-cols-1 gap-6 disabled:opacity-60 lg:grid-cols-2">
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
            <div className="flex items-center gap-2">
              <Input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="New layout name, e.g. C"
                aria-label="New layout name"
                className="h-9"
                maxLength={40}
              />
              <Button type="button" variant="secondary" size="sm" onClick={addLayout}>
                <Plus /> Add Layout
              </Button>
            </div>
            {failure && (
              <div role="alert" className="rounded-md border border-status-danger bg-status-danger-bg p-3 text-sm">
                <p className="font-semibold text-status-danger-fg">{failure.file} Could Not Be Read</p>
                <p className="mt-1 break-words text-[13px] text-status-danger-fg">{failure.message}</p>
                <p className="mt-1 text-[13px] text-status-danger-fg">{LAYER_RULE}</p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  className="mt-2"
                  onClick={() => choose(target.current)}
                >
                  Choose Another File
                </Button>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <p className="text-sm font-medium">Unit To Layout</p>
            <div className="flex flex-col gap-2">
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
                    aria-label={`Remove range ${i + 1}`}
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
              {rules.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Block, First Unit, Last Unit, Layout. Units Look Like 01 Or 03A.
                </p>
              )}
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
              <Button type="button" size="sm" disabled={!dirty} onClick={() => void save()}>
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
      </CardContent>
    </Card>
  )
}
