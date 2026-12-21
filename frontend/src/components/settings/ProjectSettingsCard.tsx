import { useState, type ReactNode } from 'react'
import { Check, Plus, Trash2 } from 'lucide-react'
import {
  DEFAULT_PROJECT_SETTINGS,
  MAX_PROJECT_UNITS,
  PANEL_LAW_FIRMS,
  formatUnitRangeDescription,
  projectInventorySize,
  type useProjectSettings
} from '@/lib/projectSettings'
import type { ProjectSettings, UnitModel } from '@/lib/projectSettings'
import { usePersona } from '@/lib/persona'
import { Button } from '@/components/ui/button'
import { CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NumberField } from '@/components/ui/NumberField'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CARD } from '@/components/v2/Card'
import { notify } from '@/components/ui/toastConfig'

const FIELD =
  'h-10 w-full min-w-0 rounded-v2-sm border-v2-hairline bg-v2-surface-muted text-[15px] text-v2-text focus:border-v2-focus focus:ring-v2-focus disabled:border-v2-hairline disabled:bg-v2-surface-muted disabled:text-v2-text-muted motion-reduce:transition-none'
const SELECT = `${FIELD} data-[size=default]:h-10 disabled:[&>svg]:hidden`
const MENU = 'rounded-v2-sm border-v2-hairline bg-v2-surface text-v2-text shadow-v2-card motion-reduce:animate-none'
const OPTION = 'focus:bg-v2-hover motion-reduce:transition-none'

// Trims, drops empty entries and repeats; used while typing (preview) and on blur (tidy).
const parseBlocks = (text: string) => [
  ...new Set(
    text
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)
  )
]

export function ProjectSettingsCard({
  projectSettings,
  onSaved,
  children
}: {
  projectSettings: ReturnType<typeof useProjectSettings>
  onSaved?: () => void | Promise<void>
  children?: ReactNode
}) {
  const { profile } = usePersona()
  const { settings, loading, error, updateSettings } = projectSettings
  const [draftChanges, setDraftChanges] = useState<ProjectSettings | null>(null)
  // Raw Blocks text while the user types, so commas and spaces are not reformatted under the cursor.
  const [blocksText, setBlocksText] = useState<string | null>(null)
  const draft = draftChanges ?? settings
  const dirty = draftChanges !== null
  const [saving, setSaving] = useState(false)
  const canEdit = profile.persona === 'manager'
  const inventoryTooLarge = projectInventorySize(draft) > MAX_PROJECT_UNITS

  const change = <K extends keyof ProjectSettings>(key: K, value: ProjectSettings[K]) => {
    setDraftChanges((current) => ({ ...(current ?? settings), [key]: value }))
  }
  const changeModel = (id: string, field: keyof UnitModel, value: string | number) => {
    setDraftChanges((current) => {
      const base = current ?? settings
      return { ...base, models: base.models.map((model) => (model.id === id ? { ...model, [field]: value } : model)) }
    })
  }
  const save = async () => {
    if (!canEdit || loading || saving || !dirty) return
    if (inventoryTooLarge) {
      notify.error(`Project Inventory Cannot Exceed ${MAX_PROJECT_UNITS.toLocaleString()} Units.`)
      return
    }
    const refused = [
      draft.minFloor,
      draft.maxFloor,
      draft.unitsPerFloor,
      draft.defaultPriceRm,
      ...draft.models.map((model) => model.priceRm)
    ].some((n) => !Number.isFinite(n))
    if (refused) {
      notify.error('Fix The Highlighted Numbers Before Saving.')
      return
    }
    setSaving(true)
    try {
      const normalized = {
        ...draft,
        blocks: [...new Set((draft.blocks ?? []).map((block) => block.trim()).filter(Boolean))]
      }
      normalized.blockPrefix = normalized.blocks[0] ?? ''
      await updateSettings(normalized)
      setDraftChanges(null)
      setBlocksText(null)
      notify.success('Project Settings Saved.', { href: '/settings' })
      await onSaved?.()
    } catch (cause) {
      notify.error(cause instanceof Error ? cause.message : 'Project Settings Could Not Be Saved.')
    } finally {
      setSaving(false)
    }
  }
  const reset = () => {
    setBlocksText(null)
    setDraftChanges({ ...DEFAULT_PROJECT_SETTINGS, projectName: settings.projectName })
  }
  const preview = formatUnitRangeDescription(draft)

  return (
    <div className={CARD}>
      <CardContent className="flex min-w-0 flex-col gap-5 p-6">
        {error && (
          <p role="alert" className="text-sm text-v2-danger-fg">
            {error}
          </p>
        )}
        {loading && <p className="text-sm text-v2-text-muted">Loading Project Settings…</p>}
        <fieldset
          disabled={!canEdit || loading || saving}
          className="flex min-w-0 flex-col gap-5 [&_label]:text-xs [&_label]:leading-4 [&_label]:text-v2-text-secondary"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="setting-project">Project Name</Label>
              <Input
                id="setting-project"
                data-tour="settings-project-name"
                value={draft.projectName}
                onChange={(e) => change('projectName', e.target.value)}
                className={FIELD}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="setting-blocks">Blocks</Label>
              <Input
                id="setting-blocks"
                value={blocksText ?? (draft.blocks ?? (draft.blockPrefix ? [draft.blockPrefix] : [])).join(', ')}
                onChange={(e) => {
                  setBlocksText(e.target.value)
                  change('blocks', parseBlocks(e.target.value))
                }}
                onBlur={() => {
                  if (blocksText === null) return
                  change('blocks', parseBlocks(blocksText))
                  setBlocksText(null)
                }}
                placeholder="A, B, C"
                className={FIELD}
              />
              {canEdit && <span className="text-xs text-v2-text-muted">Separate block names with commas.</span>}
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="setting-numbering">Floor And Unit Numbering</Label>
              <Select
                disabled={!canEdit || loading || saving}
                value={draft.numbering ?? 'plain'}
                onValueChange={(value) => change('numbering', value as ProjectSettings['numbering'])}
              >
                <SelectTrigger id="setting-numbering" className={SELECT}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className={MENU}>
                  <SelectItem className={OPTION} value="skip-four">
                    Skip Four (3A, 13A, 23A)
                  </SelectItem>
                  <SelectItem className={OPTION} value="plain">
                    Plain (04, 14, 24)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="setting-min-floor">First Floor</Label>
              <NumberField
                id="setting-min-floor"
                value={draft.minFloor}
                onValue={(v) => change('minFloor', v)}
                className={FIELD}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="setting-max-floor">Last Floor</Label>
              <NumberField
                id="setting-max-floor"
                value={draft.maxFloor}
                onValue={(v) => change('maxFloor', v)}
                className={FIELD}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="setting-units">Units Per Floor</Label>
              <NumberField
                id="setting-units"
                value={draft.unitsPerFloor}
                onValue={(v) => change('unitsPerFloor', v)}
                className={FIELD}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:col-span-3 sm:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor="setting-law-firm">Default Panel Law Firm</Label>
                <Select
                  disabled={!canEdit || loading || saving}
                  value={draft.defaultLawFirm}
                  onValueChange={(value) => change('defaultLawFirm', value)}
                >
                  <SelectTrigger id="setting-law-firm" className={SELECT}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className={MENU}>
                    {PANEL_LAW_FIRMS.map((firm) => (
                      <SelectItem className={OPTION} key={firm} value={firm}>
                        {firm}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <dl className="flex min-w-0 flex-col gap-1">
                <dt className="text-xs leading-4 text-v2-text-secondary">Unit Range</dt>
                <dd className="flex min-h-10 items-center rounded-v2-sm border border-v2-hairline bg-v2-surface-muted px-3 py-1 text-[15px] text-v2-text-muted">
                  {preview}
                </dd>
              </dl>
            </div>
          </div>
          {inventoryTooLarge && (
            <p role="alert" className="text-sm text-v2-danger-fg">
              Project Inventory Cannot Exceed {MAX_PROJECT_UNITS.toLocaleString()} Units.
            </p>
          )}
          <div hidden={!canEdit} className="flex flex-col gap-3 border-t border-v2-hairline pt-4 [&[hidden]]:hidden">
            <h3 className="text-[15px] font-medium">Layout Names And Prices</h3>
            <div className="flex min-w-0 flex-col gap-1.5">
              <Label htmlFor="setting-price">Default SPA Price</Label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-v2-text-muted">RM</span>
                <NumberField
                  id="setting-price"
                  decimals
                  noun="Price"
                  value={draft.defaultPriceRm}
                  onValue={(v) => change('defaultPriceRm', v)}
                  className={`${FIELD} pl-10 font-v2-mono tabular-nums`}
                />
              </div>
            </div>

            {draft.models.map((model) => (
              <div
                key={model.id}
                className="grid grid-cols-1 items-end gap-2 rounded-v2-sm border border-v2-hairline p-3 sm:grid-cols-3"
              >
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`model-name-${model.id}`}>Name</Label>
                  <Input
                    id={`model-name-${model.id}`}
                    value={model.name}
                    onChange={(e) => changeModel(model.id, 'name', e.target.value)}
                    className={FIELD}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`model-layout-${model.id}`}>Layout</Label>
                  <Input
                    id={`model-layout-${model.id}`}
                    value={model.layout}
                    onChange={(e) => changeModel(model.id, 'layout', e.target.value)}
                    className={FIELD}
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <Label htmlFor={`model-price-${model.id}`}>Price (RM)</Label>
                    <NumberField
                      id={`model-price-${model.id}`}
                      decimals
                      noun="Price"
                      value={model.priceRm}
                      onValue={(v) => changeModel(model.id, 'priceRm', v)}
                      className={`${FIELD} font-v2-mono`}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="motion-reduce:transition-none motion-reduce:active:scale-100"
                    aria-label={`Remove ${model.name}`}
                    disabled={draft.models.length <= 1}
                    onClick={() => {
                      change(
                        'models',
                        draft.models.filter((item) => item.id !== model.id)
                      )
                      if (draft.defaultModelId === model.id)
                        change('defaultModelId', draft.models.find((item) => item.id !== model.id)?.id ?? '')
                    }}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="self-end motion-reduce:transition-none motion-reduce:active:scale-100"
                onClick={() => {
                  const code = String.fromCharCode(65 + draft.models.length)
                  change('models', [
                    ...draft.models,
                    {
                      id: `model-${Date.now()}`,
                      name: `Type ${code}`,
                      code,
                      layout: '2 Bed · 2 Bath',
                      priceRm: draft.defaultPriceRm
                    }
                  ])
                }}
              >
                <Plus className="size-4" />
                Add Layout Name
              </Button>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="setting-default-model">Default Layout</Label>
                <Select
                  disabled={loading || saving}
                  value={draft.defaultModelId}
                  onValueChange={(id) => {
                    const selected = draft.models.find((model) => model.id === id)
                    change('defaultModelId', id)
                    if (selected) change('defaultPriceRm', selected.priceRm)
                  }}
                >
                  <SelectTrigger id="setting-default-model" className={SELECT}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className={MENU}>
                    {draft.models.map((model) => (
                      <SelectItem className={OPTION} key={model.id} value={model.id}>
                        {model.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </fieldset>
        {canEdit && (
          <div className="flex flex-wrap justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              className="motion-reduce:transition-none motion-reduce:active:scale-100"
              disabled={loading || saving}
              onClick={reset}
            >
              Reset Defaults
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              className="motion-reduce:transition-none"
              disabled={!dirty || loading || saving || inventoryTooLarge}
              onClick={() => void save()}
            >
              <Check className="size-4" />
              {saving ? 'Saving…' : 'Save Settings'}
            </Button>
          </div>
        )}
        {children}
      </CardContent>
    </div>
  )
}
