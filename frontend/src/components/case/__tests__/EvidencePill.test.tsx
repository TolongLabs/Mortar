import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EvidencePill, type EvidenceState } from '../EvidencePill'

const CASES: { status: EvidenceState; label: string; tone: string }[] = [
  { status: 'confirmed', label: 'Confirmed', tone: 'bg-v2-positive-bg' },
  { status: 'provisional', label: 'Unconfirmed', tone: 'bg-v2-warning-bg' },
  { status: 'disputed', label: 'Queried', tone: 'bg-v2-danger-bg' },
  { status: 'superseded', label: 'Replaced', tone: 'bg-v2-neutral-bg' },
  { status: 'fresh', label: 'Up To Date', tone: 'bg-v2-positive-bg' },
  { status: 'unknown', label: 'No Recent Update', tone: 'bg-v2-warning-bg' }
]

describe('EvidencePill', () => {
  it.each(CASES)('renders $status as "$label" with the right tone', ({ status, label, tone }) => {
    render(<EvidencePill status={status} />)
    expect(screen.getByText(label).className).toContain(tone)
  })
})
