import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { booking, REFERENCE_DATE, stalledCase } from '@/pages/__tests__/mockSnapshot'
import { ApiError, postEvent } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'
import { CloseCaseDialog } from '../CloseCaseDialog'

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api')
  return {
    ...actual,
    postEvent: vi.fn(async () => ({}))
  }
})

vi.mock('@/components/ui/toastConfig', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }
}))

function renderDialog(overrides: Partial<React.ComponentProps<typeof CloseCaseDialog>> = {}) {
  const onOpenChange = vi.fn()
  const onClosed = vi.fn(async () => {})
  const b = overrides.booking ?? booking('BK-9001')
  const s = overrides.summary ?? stalledCase(b.id)
  render(
    <CloseCaseDialog
      open={true}
      onOpenChange={onOpenChange}
      booking={b}
      summary={s}
      referenceDate={REFERENCE_DATE}
      reportedBy="Nurul Aina"
      onClosed={onClosed}
      {...overrides}
    />
  )
  return { onOpenChange, onClosed, booking: b }
}

describe('CloseCaseDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('shows all five reason radios, a note field, a ticked release checkbox, and the warning text', () => {
    const { booking: b } = renderDialog()

    expect(screen.getByRole('dialog')).toBeTruthy()
    for (const label of [
      'Buyer Withdrew',
      'Loan Rejected By All Banks',
      'Buyer Did Not Respond (Lapsed)',
      'Duplicate Or Mistake',
      'Other'
    ]) {
      expect(screen.getByRole('radio', { name: label })).toBeTruthy()
    }

    expect(screen.getByRole('textbox', { name: 'Note' })).toBeTruthy()

    const release = screen.getByRole('checkbox', { name: new RegExp(`Release unit ${b.unit} back to sale`, 'i') })
    expect(release.getAttribute('aria-checked')).toBe('true')
    expect(release.hasAttribute('disabled')).toBe(false)

    expect(screen.getByText(/cannot be undone/i)).toBeTruthy()
    expect(screen.getByText(/withdrawn/i)).toBeTruthy()
  })

  it('records cancelled with reason and note when release stays ticked for non-lapsed reasons', async () => {
    const { onOpenChange, onClosed } = renderDialog()

    fireEvent.click(screen.getByRole('radio', { name: 'Loan Rejected By All Banks' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), {
      target: { value: 'All three banks declined' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Close Case' }))

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          track: 'sales',
          kind: 'cancelled',
          occurredOn: REFERENCE_DATE,
          reportedBy: 'Nurul Aina'
        })
      )
    )
    const call = vi.mocked(postEvent).mock.calls[0]?.[0]
    expect(call?.note).toContain('Loan Rejected By All Banks')
    expect(call?.note).toContain('All three banks declined')
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onClosed).toHaveBeenCalledTimes(1)
  })

  it('records lapsed and locks the release checkbox on with a reason when Buyer Did Not Respond (Lapsed) is chosen', async () => {
    const { booking: b } = renderDialog()

    fireEvent.click(screen.getByRole('radio', { name: 'Buyer Did Not Respond (Lapsed)' }))

    const release = screen.getByRole('checkbox', { name: new RegExp(`Release unit ${b.unit} back to sale`, 'i') })
    expect(release.getAttribute('aria-checked')).toBe('true')
    expect(release.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/released/i)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Close Case' }))

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          track: 'sales',
          kind: 'lapsed',
          occurredOn: REFERENCE_DATE,
          reportedBy: 'Nurul Aina'
        })
      )
    )
    expect(vi.mocked(postEvent).mock.calls[0]?.[0]?.note).toContain('Buyer Did Not Respond (Lapsed)')
  })

  it('records buyer_withdrew when release is unticked, and re-locks release when switching to a non-holdable reason', async () => {
    const { booking: b } = renderDialog()
    const release = screen.getByRole('checkbox', { name: new RegExp(`Release unit ${b.unit} back to sale`, 'i') })

    fireEvent.click(release)
    expect(release.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText(/stays open/i)).toBeTruthy()
    expect(screen.getByText(/decision to release/i)).toBeTruthy()

    // Switching to Duplicate Or Mistake must lock release back on.
    fireEvent.click(screen.getByRole('radio', { name: 'Duplicate Or Mistake' }))
    expect(release.getAttribute('aria-checked')).toBe('true')
    expect(release.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/released/i)).toBeTruthy()

    // Switching back to Buyer Withdrew and unticking records buyer_withdrew.
    fireEvent.click(screen.getByRole('radio', { name: 'Buyer Withdrew' }))
    expect(release.hasAttribute('disabled')).toBe(false)
    fireEvent.click(release)
    expect(release.getAttribute('aria-checked')).toBe('false')

    fireEvent.click(screen.getByRole('button', { name: 'Record Withdrawal' }))

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          track: 'sales',
          kind: 'buyer_withdrew',
          occurredOn: REFERENCE_DATE,
          reportedBy: 'Nurul Aina'
        })
      )
    )
    expect(vi.mocked(postEvent).mock.calls[0]?.[0]?.note).toContain('Buyer Withdrew')
  })

  it('requires text for Other and locks release on', async () => {
    const { booking: b } = renderDialog()

    fireEvent.click(screen.getByRole('radio', { name: 'Other' }))

    const release = screen.getByRole('checkbox', { name: new RegExp(`Release unit ${b.unit} back to sale`, 'i') })
    expect(release.getAttribute('aria-checked')).toBe('true')
    expect(release.hasAttribute('disabled')).toBe(true)

    const confirm = screen.getByRole<HTMLButtonElement>('button', { name: 'Close Case' })
    expect(confirm.disabled).toBe(true)

    const otherInput = screen.getByRole('textbox', { name: 'Other reason' })
    fireEvent.change(otherInput, { target: { value: '   ' } })
    expect(confirm.disabled).toBe(true)

    fireEvent.change(otherInput, { target: { value: 'Family relocation' } })
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), {
      target: { value: 'Confirmed by buyer' }
    })
    expect(confirm.disabled).toBe(false)

    fireEvent.click(confirm)

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          kind: 'cancelled'
        })
      )
    )
    const note = vi.mocked(postEvent).mock.calls[0]?.[0]?.note ?? ''
    expect(note).toContain('Other')
    expect(note).toContain('Family relocation')
    expect(note).toContain('Confirmed by buyer')
  })

  it('locks release on when the buyer has already withdrawn', () => {
    const b = booking('BK-9001')
    renderDialog({ booking: b, summary: stalledCase(b.id, { buyerWithdrew: true }) })

    const release = screen.getByRole('checkbox', { name: new RegExp(`Release unit ${b.unit} back to sale`, 'i') })
    expect(release.getAttribute('aria-checked')).toBe('true')
    expect(release.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/already withdrawn/i)).toBeTruthy()
  })

  it('does not record on Keep Booking and reports errors without calling onClosed', async () => {
    const { onOpenChange, onClosed } = renderDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Keep Booking' }))
    expect(vi.mocked(postEvent)).not.toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)

    vi.mocked(postEvent).mockRejectedValueOnce(new ApiError('Server refused update', 409))
    fireEvent.click(screen.getByRole('button', { name: 'Close Case' }))

    await waitFor(() => expect(vi.mocked(notify.error)).toHaveBeenCalledWith('Server refused update'))
    expect(onClosed).not.toHaveBeenCalled()
  })

  it('blocks closing when the hold option becomes invalid after Release Unit was unticked', async () => {
    const b = booking('BK-9001')
    const onOpenChange = vi.fn()
    const onClosed = vi.fn(async () => {})
    const props = (summary: ReturnType<typeof stalledCase>) => (
      <CloseCaseDialog
        open={true}
        onOpenChange={onOpenChange}
        booking={b}
        summary={summary}
        referenceDate={REFERENCE_DATE}
        reportedBy="Nurul Aina"
        onClosed={onClosed}
      />
    )
    const { rerender } = render(props(stalledCase(b.id)))

    const release = screen.getByRole('checkbox', { name: new RegExp(`Release unit ${b.unit} back to sale`, 'i') })
    fireEvent.click(release)
    expect(release.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Record Withdrawal' }).disabled).toBe(false)

    rerender(props(stalledCase(b.id, { buyerWithdrew: true })))

    const releaseAfter = screen.getByRole('checkbox', { name: new RegExp(`Release unit ${b.unit} back to sale`, 'i') })
    expect(releaseAfter.getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText(/review the close reason again/i)).toBeTruthy()
    const confirm = screen.getByRole<HTMLButtonElement>('button', { name: 'Close Case' })
    expect(confirm.disabled).toBe(true)
    expect(vi.mocked(postEvent)).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('radio', { name: 'Loan Rejected By All Banks' }))
    expect(confirm.disabled).toBe(false)

    fireEvent.click(confirm)
    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          kind: 'cancelled'
        })
      )
    )
  })

  it('hides the stays-open sentence when the SPA is signed', () => {
    const b = booking('BK-9001')
    renderDialog({ booking: b, summary: stalledCase(b.id, { spaSigned: true }) })

    const release = screen.getByRole('checkbox', { name: new RegExp(`Release unit ${b.unit} back to sale`, 'i') })
    fireEvent.click(release)
    expect(release.getAttribute('aria-checked')).toBe('false')
    expect(screen.queryByText(/stays open/i)).toBeNull()
    expect(screen.queryByText(/decision to release/i)).toBeNull()
  })
})
