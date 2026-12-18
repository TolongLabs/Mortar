import { describe, expect, it } from 'vitest'
import { FIXED_HOLIDAYS, earliestReminderDay, isWorkingDay, reminderDay, workingDayBefore } from '../index'

describe('isWorkingDay', () => {
  it.each([
    ['2026-12-18', true], // Friday
    ['2026-12-19', false], // Saturday
    ['2026-12-20', false], // Sunday
    ['2026-12-25', false], // Christmas, a Friday
    ['2026-08-31', false], // National Day, a Monday
    ['2026-09-16', false], // Malaysia Day, a Wednesday
    ['2026-05-01', false], // Labour Day, a Friday
    ['2027-01-01', false],
    ['2027-02-01', false],
    ['2026-12-24', true]
  ])('%s is a working day: %s', (day, expected) => {
    expect(isWorkingDay(day)).toBe(expected)
  })
  it('lists the fixed holidays', () => {
    expect([...FIXED_HOLIDAYS].sort()).toEqual(['01-01', '02-01', '05-01', '08-31', '09-16', '12-25'])
  })
})

describe('reminderDay', () => {
  it('31 Dec 2026 gives Thu 24 Dec 2026 (27 Dec is a Sunday, 25 Dec a holiday)', () => {
    expect(reminderDay('2026-12-31', '2026-12-17')).toBe('2026-12-24')
  })
  it('a plain weekday is exactly 4 days before', () => {
    expect(reminderDay('2026-12-22', '2026-12-10')).toBe('2026-12-18')
  })
  it('a Saturday result moves back to Friday', () => {
    // 2026-12-10 Thu minus 4 = Sun 6 Dec, back to Fri 4 Dec
    expect(reminderDay('2026-12-10', '2026-11-30')).toBe('2026-12-04')
    // 2026-12-09 Wed minus 4 = Sat 5 Dec, back to Fri 4 Dec
    expect(reminderDay('2026-12-09', '2026-11-30')).toBe('2026-12-04')
  })
  it('Malaysia Day moves the reminder back off 16 Sep 2026', () => {
    expect(reminderDay('2026-09-20', '2026-09-01')).toBe('2026-09-15')
  })
  it('crosses a year end: 1 Jan 2027 is a holiday', () => {
    expect(reminderDay('2027-01-05', '2026-12-17')).toBe('2026-12-31')
  })
  it('Federal Territory Day 1 Feb 2027 is skipped', () => {
    expect(reminderDay('2027-02-05', '2027-01-20')).toBe('2027-01-29')
  })
  it('null when the accept-by date is missing', () => {
    expect(reminderDay(null, '2026-12-17')).toBeNull()
  })
  it('null when the reminder day would be today or earlier', () => {
    expect(reminderDay('2026-12-20', '2026-12-17')).toBeNull() // 16 Dec
    expect(reminderDay('2026-12-21', '2026-12-17')).toBeNull() // 17 Dec = today
    expect(reminderDay('2026-12-18', '2026-12-17')).toBeNull()
    expect(reminderDay('2026-12-22', '2026-12-17')).toBe('2026-12-18')
  })
  it('null for a date that is not a date', () => {
    expect(reminderDay('31/12/2026', '2026-12-17')).toBeNull()
    expect(reminderDay('2026-02-30', '2026-12-17')).toBeNull()
  })
})

describe('earliestReminderDay', () => {
  it('takes the earliest usable reminder day across the offers, skipping one whose deadline leaves none', () => {
    expect(earliestReminderDay([{ acceptBy: '2026-09-19' }, { acceptBy: '2026-12-31' }], '2026-09-18')).toBe(
      '2026-12-24'
    )
  })
  it('takes the earliest usable day when several offers leave one', () => {
    expect(earliestReminderDay([{ acceptBy: '2027-01-05' }, { acceptBy: '2026-12-31' }], '2026-12-17')).toBe(
      '2026-12-24'
    )
  })
  it('is null when no offer leaves a usable day', () => {
    expect(earliestReminderDay([{ acceptBy: '2026-09-19' }, { acceptBy: null }], '2026-09-18')).toBeNull()
    expect(earliestReminderDay([], '2026-09-18')).toBeNull()
  })
})

describe('workingDayBefore', () => {
  it('a Monday signing is reminded on the Friday', () => {
    expect(workingDayBefore('2026-12-21', '2026-12-17')).toBe('2026-12-18')
  })
  it('a Tuesday signing is reminded on the Monday', () => {
    expect(workingDayBefore('2026-12-22', '2026-12-17')).toBe('2026-12-21')
  })
  it('skips a holiday: Monday 28 Dec is reminded on Thu 24 Dec, not the holiday Friday', () => {
    expect(workingDayBefore('2026-12-28', '2026-12-17')).toBe('2026-12-24')
  })
  it('is never earlier than today', () => {
    expect(workingDayBefore('2026-12-18', '2026-12-18')).toBe('2026-12-18')
    expect(workingDayBefore('2026-12-18', '2026-12-17')).toBe('2026-12-17')
    expect(workingDayBefore('2026-12-17', '2026-12-17')).toBe('2026-12-17')
  })
})
