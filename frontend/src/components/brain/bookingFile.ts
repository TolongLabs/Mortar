import { parseCsv } from '@mortar/core'
import { readSheetFile } from '../import/readSheetFile'
import { readBookingRows, readBookingText } from './bookingText'

export const BOOKING_FILE_ACCEPT = '.csv,.xlsx,.tsv,.txt'
const MAX_BYTES = 10 * 1024 * 1024
type Reading = NonNullable<ReturnType<typeof readBookingText>>

export function isBookingFile(file: File): boolean {
  return BOOKING_FILE_ACCEPT.split(',').some((extension) => file.name.toLowerCase().endsWith(extension))
}

function invalid(error: string): Reading {
  return { kind: 'suggest', fields: {}, error }
}

export async function readBookingFile(file: File): Promise<Reading> {
  if (!isBookingFile(file)) return invalid('Choose a CSV, XLSX, TSV or TXT file.')
  if (!file.size) return invalid('The file is empty. Choose a file with one booking.')
  if (file.size > MAX_BYTES) return invalid('Choose a booking file of 10 MB or less.')

  try {
    const name = file.name.toLowerCase()
    let reading: Reading | null
    if (name.endsWith('.txt')) reading = readBookingText(await file.text())
    else if (name.endsWith('.tsv')) reading = readBookingRows(parseCsv(await file.text()))
    else reading = readBookingRows(await readSheetFile(file))

    if (reading?.error) return { ...reading, kind: 'suggest' }
    if (!reading || !Object.keys(reading.fields).length) return invalid('Choose a file with details for one booking.')
    return { kind: 'suggest', fields: reading.fields }
  } catch {
    return invalid('The booking file could not be read. Save it again and retry.')
  }
}
