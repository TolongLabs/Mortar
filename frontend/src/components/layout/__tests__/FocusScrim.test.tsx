/** The Focus Scrim leaves its trigger in focus: a hole over the trigger, the rest of the page dimmed. */
import { describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { FocusScrim, holeShape, scrimMask } from '@/components/layout/FocusScrim'

describe('FocusScrim', () => {
  it('cuts exactly the trigger, corners included, out of the mask', () => {
    const rect = { left: 20, top: 100, width: 80, height: 32 } as DOMRect
    expect(holeShape(rect, 8)).toBe('<rect x="20" y="100" width="80" height="32" rx="8" fill="#000"/>')
  })

  it('keeps the corner no rounder than half the hole', () => {
    const rect = { left: 0, top: 0, width: 10, height: 10 } as DOMRect
    expect(holeShape(rect, 100)).toContain('rx="5"')
  })

  it('dims the whole viewport and leaves each hole black', () => {
    const mask = scrimMask(1440, 900, ['<rect fill="#000"/>'])
    expect(decodeURIComponent(mask)).toContain('<rect width="1440" height="900" fill="#fff"/><rect fill="#000"/>')
  })

  it('looks for its trigger while open, and not while closed', async () => {
    const around = vi.fn(() => null)
    const { rerender } = render(<FocusScrim open={false} around={around} />)
    expect(around).not.toHaveBeenCalled()
    rerender(<FocusScrim open around={around} />)
    await waitFor(() => expect(around).toHaveBeenCalled())
  })
})
