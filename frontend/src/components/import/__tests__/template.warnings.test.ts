/** AC-A35: the XLSX template hands out units inside the demo layout and free of every demo booking. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  DEFAULT_PROJECT_SETTINGS,
  DEFAULT_SEED,
  REFERENCE_DATE,
  STORIES,
  generate,
  projectUnits,
  readBookingSheet,
  unitKey,
  type ReadSheetOptions
} from '@mortar/core'
import { readSheetFile } from '../readSheetFile'

// jsdom's Blob has no `arrayBuffer()`; every browser the desks run does.
if (!('arrayBuffer' in Blob.prototype)) {
  Object.defineProperty(Blob.prototype, 'arrayBuffer', {
    value(this: Blob) {
      return new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as ArrayBuffer)
        reader.onerror = () => reject(reader.error)
        reader.readAsArrayBuffer(this)
      })
    }
  })
}

const TEMPLATE = resolve(process.cwd(), 'public/booking-sheet-template.xlsx')
const SALES = ['Nurul Aina', 'Farah Izzati']
const DEFAULTS = {
  project: DEFAULT_PROJECT_SETTINGS.projectName,
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Unassigned'
}

describe('booking-sheet-template.xlsx', { timeout: 30_000 }, () => {
  beforeAll(() => {
    process.env.TZ = 'Asia/Kuala_Lumpur'
  })

  it('reads back inside the layout, clear of the demo bookings, with nothing to warn about for a Manager', async () => {
    const demo = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
    const held = new Map(
      [...demo.bookings, ...STORIES.map((s) => s.booking)].map((b) => [unitKey(b.project, b.unit), b.id] as const)
    )
    const cells = await readSheetFile(
      new File([readFileSync(TEMPLATE)], 'booking-sheet-template.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      })
    )
    const options = {
      referenceDate: '2026-09-18',
      defaults: DEFAULTS,
      settings: DEFAULT_PROJECT_SETTINGS,
      held,
      viewer: { persona: 'manager', name: 'Robert Khoo' },
      salesProfiles: SALES
    } as ReadSheetOptions
    const reading = readBookingSheet(cells, options)
    const codes = new Set(projectUnits(DEFAULT_PROJECT_SETTINGS).map((u) => u.code))
    expect(reading.rows.length).toBeGreaterThanOrEqual(3)
    for (const r of reading.rows) {
      expect(codes.has(r.draft?.unit ?? r.unit), `${r.unit} is inside the layout`).toBe(true)
      expect(r.errors, `row ${r.line}`).toEqual([])
      expect(r.warnings, `row ${r.line}`).toEqual([])
    }
  })
})
