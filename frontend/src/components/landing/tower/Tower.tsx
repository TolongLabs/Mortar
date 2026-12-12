import { Fragment } from 'react'

import { cn } from '@/lib/utils'

import { FOCUS_UNIT, TOWER_CELLS, type TowerCell } from './towerCells'
import './tower.css'

type TowerProps = {
  size: 'stage' | 'pane' | 'panel'
  lit?: (cell: TowerCell) => boolean
  className?: string
}

export function Tower({ size, lit, className }: TowerProps) {
  return (
    <div aria-hidden="true" className={cn('tower', className)} data-tower data-size={size}>
      <span className="tower-roof" />
      {TOWER_CELLS.map((cell) => (
        <Fragment key={cell.unit}>
          {cell.index === 0 && <span className="tower-floor text-v2-muted">{String(cell.floor).padStart(2, '0')}</span>}
          <span
            data-cell
            data-state={cell.state}
            data-floor={cell.floor}
            data-unit={cell.unit}
            data-cell-focus={cell.unit === FOCUS_UNIT ? '' : undefined}
            data-lit={lit?.(cell)}
          />
        </Fragment>
      ))}
    </div>
  )
}
