import { describe, expect, it } from 'vitest'
import { summarizeCases, type ChartUnit } from '@mortar/core'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
import { quickViewRow } from '@/components/bookings/quickViewRow'
import { formatRm } from '@/components/case/format'
import { unitsForSnapshot } from '@/components/sales-chart/salesChart'
import { unitLocation, unitOverview } from '@/components/sales-chart/unitOverview'

const SNAP = buildSnapshot()
const CASES = summarizeCases(SNAP, SNAP.meta.referenceDate)
const UNITS = unitsForSnapshot(SNAP, CASES)
const unit = (code: string) => UNITS.find((u) => u.code === code)!

describe('unitLocation', () => {
  it('names the block, floor and unit in words', () => {
    expect(unitLocation(unit('A-12-03'))).toBe('Block A · Floor 12 · Unit 03')
  })

  it('leaves the block out when the project has none', () => {
    expect(unitLocation({ ...unit('A-12-03'), block: '' })).toBe('Floor 12 · Unit 03')
  })
})

describe('unitOverview case details', () => {
  it('omits the removed age, stalled, booked-on and loan-position fields', () => {
    const row = quickViewRow(SNAP, CASES, 'BK-9001')!
    const overview = unitOverview(unit('A-12-03'), row)
    expect(overview.kind).toBe('case')
    expect('age' in overview).toBe(false)
    expect('stalled' in overview).toBe(false)
    expect('bookedOn' in overview).toBe(false)
    expect('position' in overview).toBe(false)
  })

  it('formats the case next step with action, role and owner name', () => {
    const row = quickViewRow(SNAP, CASES, 'BK-9001')!
    const overview = unitOverview(unit('A-12-03'), row)
    expect(overview.kind).toBe('case')
    if (overview.kind !== 'case') return
    expect(overview.nextStep === null || /^.+ · .+ · .+$/.test(overview.nextStep)).toBe(true)
  })

  it('returns null nextStep when nobody owes a move on a signed booking', () => {
    const signedRow = CASES.map((c) => quickViewRow(SNAP, CASES, c.bookingId)).find((r) => r && r.summary.spaSigned)
    const target = signedRow ? UNITS.find((u) => u.bookingId === signedRow.booking.id) : undefined
    expect(signedRow).toBeTruthy()
    expect(target).toBeTruthy()
    if (!signedRow || !target) return
    const overview = unitOverview(target, signedRow)
    expect(overview.kind).toBe('case')
    if (overview.kind === 'case') expect(overview.nextStep).toBeNull()
  })

  it('falls back to Another when a held unit has no desk name', () => {
    const held: ChartUnit = {
      ...unit('C-03-01'),
      state: 'booked',
      bookingId: null,
      heldBy: null
    }
    expect(unitOverview(held, null)).toEqual({
      kind: 'held',
      code: 'C-03-01',
      location: 'Block C · Floor 03 · Unit 01',
      state: 'booked',
      heldBy: 'Another'
    })
  })

  it('leaves the block out of location on a case when the project has none', () => {
    const row = quickViewRow(SNAP, CASES, 'BK-9001')!
    const overview = unitOverview({ ...unit('A-12-03'), block: '' }, row)
    expect(overview.location).toBe('Floor 12 · Unit 03')
  })

  it('preserves the unit state on case overviews', () => {
    const row = quickViewRow(SNAP, CASES, 'BK-9001')!
    const overview = unitOverview({ ...unit('A-12-03'), state: 'loan_approved' }, row)
    expect(overview.state).toBe('loan_approved')
  })
})

describe('unitOverview', () => {
  it('gives a case on the viewer’s desk its buyer, price and next step', () => {
    const row = quickViewRow(SNAP, CASES, 'BK-9001')!
    const overview = unitOverview(unit('A-12-03'), row)
    expect(overview.kind).toBe('case')
    if (overview.kind !== 'case') return
    expect(overview.code).toBe('A-12-03')
    expect(overview.location).toBe('Block A · Floor 12 · Unit 03')
    expect(overview.buyer).toBe(row.booking.buyer.name)
    expect(overview.bookingId).toBe('BK-9001')
    expect(overview.price).toBe(formatRm(row.booking.priceRm))
    expect(overview.nextStep === null || / · /.test(overview.nextStep)).toBe(true)
  })

  it('names the desk holding a unit the viewer cannot open', () => {
    const held: ChartUnit = {
      ...unit('C-03-01'),
      state: 'needs_action',
      bookingId: null,
      heldBy: 'Farah Izzati'
    }
    expect(unitOverview(held, null)).toEqual({
      kind: 'held',
      code: 'C-03-01',
      location: 'Block C · Floor 03 · Unit 01',
      state: 'needs_action',
      heldBy: 'Farah Izzati'
    })
  })

  it('says an available unit is available', () => {
    const free: ChartUnit = {
      ...unit('C-03-01'),
      state: 'available',
      bookingId: null,
      heldBy: null
    }
    expect(unitOverview(free, null)).toEqual({
      kind: 'available',
      code: 'C-03-01',
      location: 'Block C · Floor 03 · Unit 01',
      state: 'available'
    })
  })
})
