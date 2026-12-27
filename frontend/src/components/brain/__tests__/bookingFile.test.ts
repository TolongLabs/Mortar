import { expect, it, vi } from 'vitest'
import { isBookingFile, readBookingFile } from '../bookingFile'

vi.mock('read-excel-file/browser', () => ({
  readSheet: async () => [
    ['Unit', 'Buyer'],
    ['A-18-06', 'Gin']
  ]
}))

// jsdom's File lacks the browser text reader.
function file(name: string, text: string) {
  return Object.assign(new File([text], name), { text: async () => text })
}

it.each([
  ['sheet.CSV', 'Unit,Buyer\nA-18-06,Gin'],
  ['sheet.tsv', 'Unit\tBuyer\nA-18-06\tGin'],
  ['sheet.xlsx', 'workbook'],
  ['note.txt', 'Create a booking for Gin, Unit: A-18-06']
])('only suggests a draft for %s, even when the file contains a command', async (name, text) => {
  const input = file(name, text)
  expect(isBookingFile(input)).toBe(true)
  expect(await readBookingFile(input)).toEqual({ kind: 'suggest', fields: { unit: 'A-18-06', buyerName: 'Gin' } })
})

it.each([
  file('Gin.csv.exe', 'Unit,Buyer\nA-18-06,Gin'),
  file('Gin.csv', ''),
  file('Gin.tsv', 'Unit\tBuyer\nA-18-06\tGin\nA-18-07\tTan'),
  file('Gin.txt', 'How do I add a booking?'),
  Object.assign(file('Gin.csv', 'x'), {
    text: async () => {
      throw new Error('Gin')
    }
  })
])('returns a local error without file or buyer details', async (input) => {
  const result = await readBookingFile(input)
  expect(result.fields).toEqual({})
  expect(result.error).toBeTruthy()
  expect(result.error).not.toContain('Gin')
})

it('rejects oversized files before reading them', async () => {
  const input = file('sheet.csv', 'Unit,Buyer\nA-18-06,Gin')
  Object.defineProperty(input, 'size', { value: 10 * 1024 * 1024 + 1 })
  const read = vi.spyOn(input, 'text')
  expect((await readBookingFile(input)).error).toBeTruthy()
  expect(read).not.toHaveBeenCalled()
})
