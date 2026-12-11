import type { RiskLevel, Stage } from '@mortar/core'
import { STAGE_LABELS } from '@/components/case/StagePill'
import { RISK_LABELS } from '@/components/case/RiskChip'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { PipelineStageId } from './BookingPipelineFlow'

export type View = 'active' | 'closed'

export interface BookingFilter {
  stage: Stage | 'all'
  risk: RiskLevel | 'all'
  stalledOnly: boolean
  unknownOnly: boolean
}

export interface BookingFiltersProps {
  filter: BookingFilter
  onChange: (next: BookingFilter) => void
  stages: Stage[]
  view?: View
  onViewChange?: (view: View) => void
  activeCount?: number
  closedCount?: number
  onExportClosed?: () => void
  exporting?: boolean
  exportDisabled?: boolean
  holder?: PipelineStageId | null
  onHolderChange?: (holder: PipelineStageId | null) => void
}

const RISKS = Object.keys(RISK_LABELS) as RiskLevel[]
const HOLDERS: Record<PipelineStageId, string> = {
  buyer: 'Buyer',
  bank: 'Bank',
  solicitor: 'Solicitor',
  spa: 'Signed',
  developer: 'Us'
}

export function BookingFilters({
  filter,
  onChange,
  stages,
  view = 'active',
  onViewChange,
  activeCount,
  closedCount,
  onExportClosed,
  exporting = false,
  exportDisabled = false,
  holder = null,
  onHolderChange
}: BookingFiltersProps) {
  const check = (id: string, label: string, checked: boolean, onChange: (checked: boolean) => void) => (
    <div key={id} className="flex items-center gap-2 py-1">
      <Checkbox id={id} checked={checked} onCheckedChange={(value) => onChange(value === true)} />
      <Label htmlFor={id} className="cursor-pointer text-sm">
        {label}
      </Label>
    </div>
  )
  const active = view === 'active'
  const stageValues = [!active && 'Closed', filter.stage !== 'all' && STAGE_LABELS[filter.stage]].filter(Boolean)
  const riskFiltered = filter.risk !== 'all'
  const waitingOnValues = [
    active && holder !== null && HOLDERS[holder],
    filter.stalledOnly && 'Stalled Only',
    filter.unknownOnly && 'No Update 10+ Days'
  ].filter(Boolean)
  const stageFiltered = stageValues.length > 0
  const waitingOnFiltered = waitingOnValues.length > 0
  const chipActive = (filtered: boolean) => (filtered ? 'border-v2-data-lavender bg-v2-tint-lavender' : undefined)
  const panel =
    'max-h-[var(--radix-popover-content-available-height)] w-64 overflow-y-auto rounded-v2-md border-v2-hairline bg-v2-surface text-v2-text motion-reduce:animate-none'

  return (
    <div data-tour="booking-filters" className="flex flex-wrap items-center gap-3">
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="chip" aria-pressed={stageFiltered} className={chipActive(stageFiltered)}>
            Stage{stageFiltered && `: ${stageValues.join(', ')}`}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" aria-label="Stage Filters" className={panel}>
          {onViewChange && (
            <div className="mb-2 border-b border-v2-hairline pb-2">
              {check(
                'bookings-active',
                `Active${activeCount !== undefined ? ` (${activeCount})` : ''}`,
                active,
                (checked) => {
                  if (checked) onViewChange('active')
                }
              )}
              {check(
                'bookings-closed',
                `Closed${closedCount !== undefined ? ` (${closedCount})` : ''}`,
                !active,
                (checked) => {
                  if (checked) onViewChange('closed')
                }
              )}
            </div>
          )}
          {check('bookings-stage-all', 'All Stages', filter.stage === 'all', (checked) => {
            if (checked) onChange({ ...filter, stage: 'all' })
          })}
          {stages.map((stage) =>
            check(`bookings-stage-${stage}`, STAGE_LABELS[stage], filter.stage === stage, (checked) =>
              onChange({ ...filter, stage: checked ? stage : 'all' })
            )
          )}
          {!active && onExportClosed && (
            <Button
              variant="secondary"
              size="sm"
              className="mt-2 w-full"
              type="button"
              disabled={exportDisabled || exporting}
              onClick={onExportClosed}
            >
              {exporting ? 'Exporting…' : 'Export To Excel'}
            </Button>
          )}
        </PopoverContent>
      </Popover>
      <Popover>
        <PopoverTrigger asChild>
          <Button type="button" variant="chip" aria-pressed={riskFiltered} className={chipActive(riskFiltered)}>
            Risk{filter.risk !== 'all' && `: ${RISK_LABELS[filter.risk]}`}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" aria-label="Risk Filters" className={panel}>
          {check('bookings-risk-all', 'All Risk Levels', filter.risk === 'all', (checked) => {
            if (checked) onChange({ ...filter, risk: 'all' })
          })}
          {RISKS.map((level) =>
            check(`bookings-risk-${level}`, RISK_LABELS[level], filter.risk === level, (checked) =>
              onChange({ ...filter, risk: checked ? level : 'all' })
            )
          )}
        </PopoverContent>
      </Popover>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="chip"
            aria-pressed={waitingOnFiltered}
            className={chipActive(waitingOnFiltered)}
          >
            Waiting On{waitingOnFiltered && `: ${waitingOnValues.join(', ')}`}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" aria-label="Waiting On Filters" className={panel}>
          {active && onHolderChange && (
            <div className="mb-2 border-b border-v2-hairline pb-2">
              {check('bookings-holder-all', 'All Holders', holder === null, (checked) => {
                if (checked) onHolderChange(null)
              })}
              {(Object.keys(HOLDERS) as PipelineStageId[]).map((id) =>
                check(`bookings-holder-${id}`, HOLDERS[id], holder === id, (checked) =>
                  onHolderChange(checked ? id : null)
                )
              )}
            </div>
          )}
          {check('bookings-stalled-only', 'Stalled Only', filter.stalledOnly, (checked) =>
            onChange({ ...filter, stalledOnly: checked })
          )}
          {check('bookings-unknown-only', 'No Update 10+ Days', filter.unknownOnly, (checked) =>
            onChange({ ...filter, unknownOnly: checked })
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
}
