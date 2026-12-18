/** The Focus Scrim leaves its trigger in focus: a hole over the trigger, the rest of the page dimmed. */
import { describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { FocusScrim, holePath } from '@/components/layout/FocusScrim'

describe('FocusScrim', () => {
  it('cuts a rounded hole 4 px around the trigger out of the whole viewport', () => {
    const rect = { left: 20, top: 100, width: 80, height: 32 } as DOMRect
    const path = holePath(rect, 8, 1440, 900)
    expect(path.startsWith('path(evenodd, "M0 0H1440V900H0Z ')).toBe(true)
    // The hole runs from (16, 96) to (104, 136), with a 12 px corner.
    expect(path).toContain('M28 96H92A12 12 0 0 1 104 108V124')
    expect(path).toContain('A12 12 0 0 1 16 124V108A12 12 0 0 1 28 96Z')
  })

  it('keeps the corner no rounder than half the hole', () => {
    const rect = { left: 0, top: 0, width: 10, height: 10 } as DOMRect
    expect(holePath(rect, 100, 100, 100)).toContain('M5 -4H5A9 9 0 0 1 14 5')
  })

  it('looks for its trigger while open, and not while closed', async () => {
    const around = vi.fn(() => null)
    const { rerender } = render(<FocusScrim open={false} around={around} />)
    expect(around).not.toHaveBeenCalled()
    rerender(<FocusScrim open around={around} />)
    await waitFor(() => expect(around).toHaveBeenCalled())
  })
})
