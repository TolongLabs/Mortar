import { expect, test } from 'bun:test'
import type { Reading } from '@mortar/core'
import { withAi } from '../pipeline'

const empty: Reading = { ics: [], name: null, unit: null, docType: null, bank: null, dates: [], appointmentDate: null }

test('a low script docType and appointment date yield to the AI reading; a high one wins', () => {
  const ai: Reading = {
    ...empty,
    docType: { value: 'spa_appointment_letter', confidence: 'low' },
    appointmentDate: { value: '2026-12-05', confidence: 'low' }
  }
  const low = withAi(
    {
      ...empty,
      docType: { value: 'signed_spa', confidence: 'low' },
      appointmentDate: { value: '2026-01-01', confidence: 'low' }
    },
    ai
  )
  expect(low.docType?.value).toBe('spa_appointment_letter')
  expect(low.appointmentDate?.value).toBe('2026-12-05')
  const high = withAi(
    {
      ...empty,
      docType: { value: 'signed_spa', confidence: 'high' },
      appointmentDate: { value: '2026-01-01', confidence: 'high' }
    },
    ai
  )
  expect(high.docType?.value).toBe('signed_spa')
  expect(high.appointmentDate?.value).toBe('2026-01-01')
})
