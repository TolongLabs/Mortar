import { profileFor } from '@mortar/core'
import { expect, it } from 'vitest'
import { TOWER_CELLS } from '@/components/landing/tower/towerCells'
import { lightsCell } from '../ProfileChooser'

it.each([
  ['sales-nurul-aina', 'Nurul Aina'],
  ['sales-farah-izzati', 'Farah Izzati']
])('lights only cells owned by %s', (id, name) => {
  const profile = profileFor(id)!
  expect(TOWER_CELLS.filter((cell) => lightsCell(profile, cell))).toEqual(
    TOWER_CELLS.filter((cell) => cell.owner === name)
  )
})

it.each([
  { id: 'loan-tan-mei-ling', states: ['bank'] },
  { id: 'legal-admin', states: ['booked'] },
  { id: 'manager', states: ['watch', 'risk'] }
])('lights only $states for $id', ({ id, states }) => {
  const profile = profileFor(id)!
  expect(TOWER_CELLS.filter((cell) => lightsCell(profile, cell))).toEqual(
    TOWER_CELLS.filter((cell) => states.includes(cell.state))
  )
})
