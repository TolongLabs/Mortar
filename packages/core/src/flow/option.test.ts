import { describe, expect, it } from 'vitest'
import { formatSen, latestOption, optionConfirmed, optionDaysLeft, optionLimitSen, overOptionLimit } from '../index'
import type { FlowRecord } from '../index'

const opt = (id: string, at: string, paidSen: number | null, extra: object = {}): FlowRecord =>
  ({
    kind: 'option',
    id,
    createdAt: at,
    paidSen,
    slipDocumentIds: [],
    slipDate: null,
    reference: null,
    endsOn: null,
    by: 'x',
    ...extra
  }) as FlowRecord
const conf = (optionId: string, at: string, paidSen: number): FlowRecord =>
  ({ kind: 'option_confirmed', id: `C-${optionId}-${at}`, createdAt: at, optionId, paidSen, by: 'x' }) as FlowRecord

describe('optionLimitSen and overOptionLimit', () => {
  it.each([
    [500_000, 2_500_000],
    [550_000, 2_750_000],
    [123_457, 617_285],
    [123_456.78, 617_283], // 5% is 6,172.839: floored to whole sen
    [100_000.01, 500_000], // 5% is 5,000.0005
    [0, 0]
  ])('5%% of RM %d is %d sen', (price, sen) => {
    expect(optionLimitSen(price)).toBe(sen)
  })
  it('RM 25,000.00 passes on RM 500,000 and RM 25,000.01 is over', () => {
    expect(overOptionLimit(2_500_000, 500_000)).toBe(false)
    expect(overOptionLimit(2_500_001, 500_000)).toBe(true)
    expect(overOptionLimit(0, 500_000)).toBe(false)
    expect(overOptionLimit(617_283, 123_456.78)).toBe(false)
    expect(overOptionLimit(617_284, 123_456.78)).toBe(true)
  })
})

describe('latestOption', () => {
  it('is undefined with no option record and ignores other kinds', () => {
    expect(latestOption([])).toBeUndefined()
    expect(latestOption([conf('a', '2026-12-16T10:00:00+08:00', 1)])).toBeUndefined()
  })
  it('is the newest option record; a tie goes to the later one in the list', () => {
    const a = opt('A', '2026-12-16T10:00:00+08:00', 100)
    const b = opt('B', '2026-12-17T10:00:00+08:00', 200)
    const c = opt('C', '2026-12-17T10:00:00+08:00', 300)
    expect(latestOption([a, b])?.id).toBe('B')
    expect(latestOption([a, b, c])?.id).toBe('C')
  })
})

describe('optionConfirmed', () => {
  const a = opt('A', '2026-12-16T10:00:00+08:00', 1_000_000)
  it('is false with no confirmation or no record', () => {
    expect(optionConfirmed([])).toBe(false)
    expect(optionConfirmed([a])).toBe(false)
  })
  it('is true while the newest confirmation names the newest total', () => {
    expect(optionConfirmed([a, conf('A', '2026-12-16T11:00:00+08:00', 1_000_000)])).toBe(true)
  })
  it('stays true when a newer snapshot only changes the end date', () => {
    const b = opt('B', '2026-12-17T10:00:00+08:00', 1_000_000, { endsOn: '2026-12-30' })
    expect(optionConfirmed([a, conf('A', '2026-12-16T11:00:00+08:00', 1_000_000), b])).toBe(true)
  })
  it('is false when the total changed after the confirmation', () => {
    const b = opt('B', '2026-12-17T10:00:00+08:00', 1_100_000)
    expect(optionConfirmed([a, conf('A', '2026-12-16T11:00:00+08:00', 1_000_000), b])).toBe(false)
  })
  it('is false when the newest total is unknown', () => {
    const b = opt('B', '2026-12-17T10:00:00+08:00', null)
    expect(optionConfirmed([a, conf('A', '2026-12-16T11:00:00+08:00', 1_000_000), b])).toBe(false)
  })
})

describe('optionDaysLeft', () => {
  it.each([
    ['2026-12-28', '2026-12-18', 10],
    ['2026-12-18', '2026-12-18', 0],
    ['2026-12-15', '2026-12-18', -3],
    ['2027-01-02', '2026-12-30', 3]
  ])('%s from %s is %i', (endsOn, today, n) => {
    expect(optionDaysLeft(endsOn, today)).toBe(n)
  })
  it('is null without an end date', () => {
    expect(optionDaysLeft(null, '2026-12-18')).toBeNull()
  })
})

describe('formatSen', () => {
  it.each([
    [1_200_000, 'RM 12,000'],
    [2_500_001, 'RM 25,000.01'],
    [1_200_050, 'RM 12,000.50'],
    [0, 'RM 0'],
    [99, 'RM 0.99'],
    [100, 'RM 1'],
    [123_456_789, 'RM 1,234,567.89'],
    [2_500_000, 'RM 25,000']
  ])('%i sen reads %s', (sen, text) => {
    expect(formatSen(sen)).toBe(text)
  })
})
