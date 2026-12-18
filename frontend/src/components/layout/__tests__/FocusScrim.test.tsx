/** The Focus Scrim leaves its trigger in focus: a hole over the trigger, the rest of the page dimmed. */
import { describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { FocusScrim, holePath } from '@/components/layout/FocusScrim'

describe('FocusScrim', () => {
  it('cuts exactly the trigger, corners included, out of the whole viewport', () => {
    const rect = { left: 20, top: 100, width: 80, height: 32 } as DOMRect
    const path = holePath(rect, 8, 1440, 900)
    expect(path.startsWith('path(evenodd, "M0 0H1440V900H0Z ')).toBe(true)
    // The hole is exactly the trigger, (20, 100) to (100, 132), with its 8 px corner.
    expect(path).toContain('M28 100H92A8 8 0 0 1 100 108V124')
    expect(path).toContain('A8 8 0 0 1 20 124V108A8 8 0 0 1 28 100Z')
  })

  it('keeps the corner no rounder than half the hole', () => {
    const rect = { left: 0, top: 0, width: 10, height: 10 } as DOMRect
    expect(holePath(rect, 100, 100, 100)).toContain('M5 0H5A5 5 0 0 1 10 5')
  })

  it('looks for its trigger while open, and not while closed', async () => {
    const around = vi.fn(() => null)
    const { rerender } = render(<FocusScrim open={false} around={around} />)
    expect(around).not.toHaveBeenCalled()
    rerender(<FocusScrim open around={around} />)
    await waitFor(() => expect(around).toHaveBeenCalled())
  })
})
