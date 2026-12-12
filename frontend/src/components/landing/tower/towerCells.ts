export type TowerCell = {
  unit: string
  floor: number
  index: number
  state: 'signed' | 'bank' | 'booked' | 'watch' | 'risk'
  owner?: string
}

const MAP = `F14 KKBKKK
F13 KBKWKS
F12 SBBKBW
F11 BSKBSK
F10 SBSWSB
F09 SSBSRS
F08 BSSKSB
F07 SSWSSB
F06 SBSSSK
F05 SSSRSS
F04 SWSSBS
F03 SSSSKS
F02 KSSSSS
F01 SSBSSS`

const STATES: Record<string, TowerCell['state']> = {
  S: 'signed',
  B: 'bank',
  K: 'booked',
  W: 'watch',
  R: 'risk'
}

const OWNERS = ['Nurul Aina', 'Farah Izzati']

function buildCells(): TowerCell[] {
  let ownerIndex = 0
  return MAP.split('\n').flatMap((row) => {
    const floorCode = row.slice(1, 3)
    return Array.from(row.slice(4), (letter, index) => {
      const state = STATES[letter]
      const unit = `A-${floorCode}-${String(index + 1).padStart(2, '0')}`
      const cell: TowerCell = { unit, floor: Number(floorCode), index, state }
      if (state === 'bank' || state === 'booked') {
        cell.owner = OWNERS[ownerIndex % OWNERS.length]
        ownerIndex += 1
      }
      return cell
    })
  })
}

export const TOWER_CELLS = buildCells()
export const FOCUS_UNIT = 'A-12-03'

export function towerCounts() {
  const counts = { total: TOWER_CELLS.length, signed: 0, bank: 0, booked: 0, watch: 0, risk: 0 }
  for (const { state } of TOWER_CELLS) counts[state] += 1
  return counts
}
