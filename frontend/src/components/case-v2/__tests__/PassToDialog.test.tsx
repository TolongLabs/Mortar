import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { booking, REFERENCE_DATE } from '@/pages/__tests__/mockSnapshot'
import { ApiError, postEvent } from '@/lib/api'
import { PassToDialog } from '../PassToDialog'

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

function renderDialog(overrides: Partial<React.ComponentProps<typeof PassToDialog>> = {}) {
  const onOpenChange = vi.fn()
  const onPassed = vi.fn(async () => {})
  const b = overrides.booking ?? booking('BK-9001')
  render(
    <PassToDialog
      open={true}
      onOpenChange={onOpenChange}
      booking={b}
      referenceDate={REFERENCE_DATE}
      reportedBy="Nurul Aina"
      onPassed={onPassed}
      {...overrides}
    />
  )
  return { onOpenChange, onPassed, booking: b }
}

describe('PassToDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  it('shows desk options, a required note field, and a warning that the sender may lose access', () => {
    renderDialog()

    expect(screen.getByRole('dialog')).toBeTruthy()
    for (const label of ['Sales Admin', 'Loan Admin', 'Legal Admin']) {
      expect(screen.getByRole('radio', { name: label })).toBeTruthy()
    }
    expect(screen.getByRole('textbox', { name: /note/i })).toBeTruthy()
    expect(screen.getByText(/lose access/i)).toBeTruthy()
  })

  it('refuses to submit without a note', async () => {
    renderDialog()

    fireEvent.click(screen.getByRole('radio', { name: 'Loan Admin' }))
    fireEvent.change(screen.getByRole('textbox', { name: /note/i }), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pass To' }))

    expect(vi.mocked(postEvent)).not.toHaveBeenCalled()
  })

  it('refuses to submit a note over 200 characters', async () => {
    renderDialog()

    fireEvent.click(screen.getByRole('radio', { name: 'Loan Admin' }))
    fireEvent.change(screen.getByRole('textbox', { name: /note/i }), { target: { value: 'x'.repeat(201) } })
    fireEvent.click(screen.getByRole('button', { name: 'Pass To' }))

    expect(vi.mocked(postEvent)).not.toHaveBeenCalled()
  })

  it('records passed_to with targetDesk and note through postEvent on confirm', async () => {
    const { onOpenChange, onPassed } = renderDialog()

    fireEvent.click(screen.getByRole('radio', { name: 'Loan Admin' }))
    fireEvent.change(screen.getByRole('textbox', { name: /note/i }), {
      target: { value: 'Please review DSR' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Pass To' }))

    await waitFor(() =>
      expect(vi.mocked(postEvent)).toHaveBeenCalledWith(
        expect.objectContaining({
          bookingId: 'BK-9001',
          kind: 'passed_to',
          targetDesk: 'loan_admin',
          note: 'Please review DSR',
          occurredOn: REFERENCE_DATE,
          reportedBy: 'Nurul Aina'
        })
      )
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onPassed).toHaveBeenCalledTimes(1)
  })

  it('surfaces a server refusal without closing the dialog', async () => {
    vi.mocked(postEvent).mockRejectedValueOnce(new ApiError('Server refused handoff', 409))
    const { onOpenChange } = renderDialog()

    fireEvent.click(screen.getByRole('radio', { name: 'Legal Admin' }))
    fireEvent.change(screen.getByRole('textbox', { name: /note/i }), {
      target: { value: 'Ready for SPA' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Pass To' }))

    expect(await screen.findByText('Server refused handoff')).toBeTruthy()
    expect(onOpenChange).not.toHaveBeenCalledWith(false)
  })
})
