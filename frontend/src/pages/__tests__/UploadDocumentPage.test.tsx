/**
 * Upload Document on the v2 shell, with the existing upload and review flows.
 * Contract: page `frontend/src/pages/UploadDocumentPage.tsx` (named export `UploadDocumentPage`) at
 * `/documents/upload`, using `uploadDocument`, `undoDocument`, `reviewEvent`, `linkDocument` from `@/lib/api`
 * and the snapshot's bookings (already limited to what the profile may see) for the booking picker.
 */
import { act, fireEvent, isInaccessible, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PersonaProvider } from '@/lib/persona'
import { buildSnapshot } from '@/components/bookings/__tests__/snapshotFixture'
// Radix positions popovers with floating-ui, which stalls jsdom: open the date popover inline (see inlinePopover).
vi.mock('@/components/ui/popover', () => import('@/components/bookings/__tests__/inlinePopover'))
for (const observer of ['ResizeObserver', 'IntersectionObserver'] as const) {
  vi.stubGlobal(
    observer,
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
}
// Radix Select needs pointer capture and scrolling that jsdom lacks.
Element.prototype.scrollIntoView = () => {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = () => {}

import { UploadDocumentPage } from '../UploadDocumentPage'

const api = vi.hoisted(() => ({
  uploadDocument: vi.fn(),
  undoDocument: vi.fn(),
  reviewEvent: vi.fn(),
  linkDocument: vi.fn(),
  dismissDocument: vi.fn()
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))
const snapshot = buildSnapshot()
vi.mock('@/lib/data', () => ({
  useSnapshot: () => ({ snapshot, loading: false, error: null, refresh: async () => {}, ensure: () => {} }),
  useCases: () => []
}))

const DOC = {
  id: 'D1',
  fileName: 'SPA-signed.pdf',
  mime: 'application/pdf',
  size: 1000,
  bookingId: 'BK-9001',
  uploadedBy: 'Nurul Aina',
  uploadedAt: '2026-12-08T04:00:00Z'
}
const inAnHour = () => new Date(Date.now() + 3600_000).toISOString()

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/documents/upload']}>
      <PersonaProvider>
        <UploadDocumentPage />
      </PersonaProvider>
    </MemoryRouter>
  )
const pick = (file: File) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement
  fireEvent.change(input, { target: { files: [file] } })
}
const pdf = (name = 'SPA-signed.pdf', size = 1000) => {
  const f = new File(['x'], name, { type: 'application/pdf' })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('the page', () => {
  it('has the title, the lead line and says matching only searches bookings the user may see', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'Upload Document' })).toBeTruthy()
    expect(screen.getByText(/matched to their booking/i)).toBeTruthy()
    expect(screen.getByText(/bookings you can (open|see)/i)).toBeTruthy()
    expect(screen.getByText(/Drop Files Here, Or Pick Them/i)).toBeTruthy()
    expect(screen.getByText(/15 MB/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Choose Files/i })).toBeTruthy()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Paste A Message Instead' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Recent Uploads' })).toBeNull()
    expect(screen.queryByText('waiting for your check')).toBeNull()
  })

  it('shows what each recognised kind of document records', () => {
    renderPage()
    expect(screen.getByRole('heading', { name: 'What Mortar Reads' })).toBeTruthy()
    for (const [name, record] of [
      [/Bank Approval Letter/, 'Loan Approved'],
      [/SPA Appointment Letter/, 'SPA Appointment Set'],
      [/Signed SPA/, 'SPA Signed'],
      [/Signed Loan Agreement/, 'Loan Agreement Signed'],
      [/Payslip, EPF Statement, Employment Letter, Bank Statement, IC Copy Or Tax Form/, 'Documents Received']
    ] as const) {
      const row = screen.getByText(name).closest('dt')?.parentElement
      expect(row).toBeTruthy()
      expect(within(row!).getByText(record)).toBeTruthy()
    }
    expect(
      screen.getByText(
        'Clear matches update the booking. Loan approvals, signed SPAs and unclear papers wait for your check.'
      )
    ).toBeTruthy()
  })

  it('opens the hidden file picker from Choose Files', () => {
    renderPage()
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    const openPicker = vi.spyOn(input, 'click')
    fireEvent.click(screen.getByRole('button', { name: 'Choose Files' }))
    expect(openPicker).toHaveBeenCalledTimes(1)
    expect(input.tabIndex).toBe(-1)
    expect(input.getAttribute('aria-hidden')).toBe('true')
  })

  it('does not promise HEIC (the server refuses it)', () => {
    renderPage()
    expect(screen.queryByText(/HEIC/i)).toBeNull()
  })

  it('"Take A Photo" is offered on touch devices only', () => {
    renderPage()
    expect(screen.queryByRole('button', { name: /Take A Photo/i })).toBeNull()
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('coarse'),
      media: q,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      onchange: null,
      dispatchEvent: () => false
    }))
    document.body.innerHTML = ''
    renderPage()
    expect(screen.queryByRole('button', { name: /Take A Photo/i })).toBeTruthy()
    vi.unstubAllGlobals()
  })
})

describe('refusals before anything is sent', () => {
  it('a file over 15 MB says how big it is and what the limit is, and is not uploaded', async () => {
    renderPage()
    pick(pdf('big.pdf', 22 * 1024 * 1024))
    // The size and the limit sit in one message; the page hint also names 15 MB.
    expect(await screen.findByText(/22 MB.*15 MB/)).toBeTruthy()
    expect(api.uploadDocument).not.toHaveBeenCalled()
  })

  it.each(['run.exe', 'notes.txt'])('%s -> the plain sentence and no upload', async (name) => {
    renderPage()
    pick(new File(['x'], name, { type: 'application/octet-stream' }))
    expect(await screen.findByText('Upload a JPG, PNG, PDF or Word file.')).toBeTruthy()
    expect(api.uploadDocument).not.toHaveBeenCalled()
  })

  it("a server refusal is shown in the server's own words", async () => {
    api.uploadDocument.mockRejectedValue(
      Object.assign(new Error('Upload a JPG, PNG, PDF or Word file.'), { status: 415 })
    )
    renderPage()
    pick(pdf())
    expect(await screen.findByText('Upload a JPG, PNG, PDF or Word file.')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toBe('Upload a JPG, PNG, PDF or Word file.')
    expect(api.uploadDocument).toHaveBeenCalledTimes(1)
  })
})

describe('while it reads', () => {
  it('shows a text line with the file name in the Bring In list, not a bare spinner', async () => {
    api.uploadDocument.mockReturnValue(new Promise(() => {}))
    renderPage()
    pick(pdf('Payslip-Mar.pdf'))
    expect(await screen.findByText(/Reading Payslip-Mar\.pdf/)).toBeTruthy()
    expect(screen.getByRole('status').textContent).toMatch(/1\s+in.*still reading/i)
    expect(screen.getByRole('button', { name: 'Choose Files' }).hasAttribute('disabled')).toBe(false)
  })

  it('a second file picked while the first uploads is queued and uploaded after it', async () => {
    let resolveFirst!: (v: unknown) => void
    let resolveSecond!: (v: unknown) => void
    api.uploadDocument
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockImplementationOnce(() => new Promise((r) => (resolveSecond = r)))

    renderPage()
    pick(pdf('first.pdf'))
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    expect((api.uploadDocument.mock.calls[0]![0] as File).name).toBe('first.pdf')

    pick(pdf('second.pdf'))
    expect(await screen.findByText(/Waiting For second\.pdf/)).toBeTruthy()
    expect(api.uploadDocument).toHaveBeenCalledTimes(1)

    await act(async () => {
      resolveFirst({
        document: { ...DOC, fileName: 'first.pdf' },
        result: {
          outcome: 'auto',
          bookingId: 'BK-9001',
          eventId: 'EV-1',
          undoUntil: inAnHour(),
          message: 'Updated automatically from first.pdf',
          reasons: []
        }
      })
    })

    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(2))
    expect((api.uploadDocument.mock.calls[1]![0] as File).name).toBe('second.pdf')

    await act(async () => {
      resolveSecond({
        document: { ...DOC, id: 'D2', fileName: 'second.pdf' },
        result: {
          outcome: 'auto',
          bookingId: 'BK-9001',
          eventId: 'EV-2',
          undoUntil: inAnHour(),
          message: 'Updated automatically from second.pdf',
          reasons: []
        }
      })
    })

    expect(await screen.findByText(/Updated automatically from second\.pdf/)).toBeTruthy()
  })

  it('drag and drop works like picking', async () => {
    api.uploadDocument.mockReturnValue(new Promise(() => {}))
    renderPage()
    fireEvent.drop(screen.getByText(/Drop Files Here, Or Pick Them/i), {
      dataTransfer: { files: [pdf('dropped.pdf')] }
    })
    await waitFor(() => expect(api.uploadDocument).toHaveBeenCalledTimes(1))
    expect((api.uploadDocument.mock.calls[0]![0] as File).name).toBe('dropped.pdf')
  })
})

describe('result: updated automatically', () => {
  const auto = (undoUntil: string | null = inAnHour()) =>
    api.uploadDocument.mockResolvedValue({
      document: DOC,
      result: {
        outcome: 'auto',
        bookingId: 'BK-9001',
        eventId: 'EV-1',
        undoUntil,
        message: 'Updated automatically from SPA-signed.pdf',
        reasons: []
      }
    })

  it('says where the update came from, offers Undo and a link to the booking', async () => {
    auto()
    renderPage()
    pick(pdf())
    expect(await screen.findByText(/Updated automatically from/i)).toBeTruthy()
    expect(screen.getAllByText(/SPA-signed\.pdf/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /^Undo$/ })).toBeTruthy()
    const link = screen.getByRole('link', { name: /Open Booking/i })
    expect(link.getAttribute('href')).toBe('/bookings/BK-9001')
  })

  it('Undo asks first, then calls the server with the document id and shows the result', async () => {
    auto()
    api.undoDocument.mockResolvedValue({ event: { id: 'EV-1', status: 'superseded' } })
    renderPage()
    pick(pdf())
    fireEvent.click(await screen.findByRole('button', { name: /^Undo$/ }))
    const dialog = await screen.findByRole('dialog')
    expect(api.undoDocument).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: /undo/i }))
    await waitFor(() => expect(api.undoDocument).toHaveBeenCalledWith('D1'))
    expect(await screen.findByText(/undone|stays in history/i)).toBeTruthy()
  })

  it("a refused Undo shows the server's reason", async () => {
    auto()
    api.undoDocument.mockRejectedValue(
      Object.assign(new Error('Later updates on this booking depend on this one, so it can no longer be undone.'), {
        status: 409
      })
    )
    renderPage()
    pick(pdf())
    fireEvent.click(await screen.findByRole('button', { name: /^Undo$/ }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /undo/i }))
    expect(await screen.findByText(/depend on this one/)).toBeTruthy()
  })

  it('once the server deadline has passed there is no Undo, only the closed note', async () => {
    auto(new Date(Date.now() - 1000).toISOString())
    renderPage()
    pick(pdf())
    expect(await screen.findByText(/Undo Closed\. Stays In History\./)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Undo$/ })).toBeNull()
  })
})

describe('result: needs your check (proposal)', () => {
  const proposal = () =>
    api.uploadDocument.mockResolvedValue({
      document: DOC,
      result: {
        outcome: 'proposal',
        bookingId: 'BK-9001',
        eventId: 'EV-2',
        undoUntil: null,
        message: 'Read from LO-scan.jpg',
        reasons: ['The name on the document does not match the booking.']
      }
    })

  it('shows the reasons, the three controls, and never claims to be sure', async () => {
    proposal()
    renderPage()
    pick(pdf('LO-scan.pdf'))
    expect(await screen.findByText(/does not match the booking/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Confirm/ })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Pick Another Booking/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Dismiss/ })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/\bsure\b/i)
    expect(screen.queryByRole('button', { name: /^Undo$/ })).toBeNull()
  })

  it('Confirm and Dismiss use the existing review route with the event id', async () => {
    proposal()
    api.reviewEvent.mockResolvedValue({})
    renderPage()
    pick(pdf())
    fireEvent.click(await screen.findByRole('button', { name: /Confirm/ }))
    await waitFor(() =>
      expect(api.reviewEvent).toHaveBeenCalledWith('EV-2', expect.objectContaining({ decision: 'confirm' }))
    )
  })

  it('Dismiss sends decision dismiss', async () => {
    proposal()
    api.reviewEvent.mockResolvedValue({})
    renderPage()
    pick(pdf())
    fireEvent.click(await screen.findByRole('button', { name: /Dismiss/ }))
    await waitFor(() =>
      expect(api.reviewEvent).toHaveBeenCalledWith('EV-2', expect.objectContaining({ decision: 'dismiss' }))
    )
  })
})

describe('result: could not match', () => {
  const nomatch = () =>
    api.uploadDocument.mockResolvedValue({
      document: { ...DOC, bookingId: null, fileName: 'IMG_2041.jpg' },
      result: {
        outcome: 'no_match',
        bookingId: null,
        eventId: null,
        undoUntil: null,
        message: 'We could not match IMG_2041.jpg',
        reasons: ['No IC number could be read. The photo may be blurred.']
      }
    })

  it('says so, lists the reasons in plain words and offers the two next steps', async () => {
    nomatch()
    renderPage()
    pick(pdf('IMG_2041.pdf'))
    expect(await screen.findByText(/could not match/i)).toBeTruthy()
    expect(screen.getByText(/No IC number could be read/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /Choose Another File/i })).toBeTruthy()
    expect(screen.getByRole('button', { name: /Attach To A Booking/i })).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/no_match|NO_MATCH|\bundefined\b/)
  })

  it('"Attach To A Booking" offers only the bookings in the signed-in profile\'s snapshot', async () => {
    nomatch()
    renderPage()
    pick(pdf())
    fireEvent.click(await screen.findByRole('button', { name: /Attach To A Booking/i }))
    for (const b of snapshot.bookings) expect(await screen.findAllByText(new RegExp(b.unit))).toBeTruthy()
  })
})

describe('attaching a document by hand: what is it?', () => {
  const booking = snapshot.bookings[0]!
  const bankApp = snapshot.applications.find((a) => a.bookingId === booking.id)

  const open = async () => {
    api.uploadDocument.mockResolvedValue({
      document: { ...DOC, bookingId: null },
      result: {
        outcome: 'no_match',
        bookingId: null,
        eventId: null,
        undoUntil: null,
        message: 'We could not match it',
        reasons: ['No IC number could be read.']
      }
    })
    api.linkDocument.mockResolvedValue({ document: { ...DOC }, event: { id: 'EV-9' } })
    renderPage()
    pick(pdf())
    fireEvent.click(await screen.findByRole('button', { name: /Attach To A Booking/i }))
    const unit = (await screen.findAllByText(new RegExp(booking.unit)))[0]!
    fireEvent.click(unit.closest('button') ?? unit)
  }
  /**
   * Opens each house Select (Radix, role combobox) until one offers `option`, then picks it. The page may
   * show one control after another (kind, then bank or document), so the first that has it wins.
   */
  const choose = async (option: string | RegExp) => {
    for (const box of screen.getAllByRole('combobox')) {
      fireEvent.click(box)
      const found = await screen.findByRole('option', { name: option }, { timeout: 400 }).catch(() => null)
      if (found) return fireEvent.click(found)
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    }
    throw new Error(`no select offers ${String(option)}`)
  }
  /** Opens the house date field (Calendar in a Popover) and picks a day by the name the calendar gives it. */
  const pickDay = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name: /date/i }))
    fireEvent.click(await screen.findByLabelText(name))
  }
  const confirm = () => fireEvent.click(screen.getAllByRole('button', { name: /^(Attach|Link|Record|Save)/i }).at(-1)!)

  it('uses the house controls, never a native select or date input (DESIGN.md)', async () => {
    await open()
    expect(document.querySelector('select, input[type="date"]')).toBeNull()
  })

  it('offers the five kinds the server accepts', async () => {
    await open()
    fireEvent.click(screen.getAllByRole('combobox')[0]!)
    const options = within(await screen.findByRole('listbox'))
    for (const label of [
      'Signed SPA',
      'Letter Of Offer',
      'Buyer Document',
      'Loan Agreement Signed',
      'SPA Appointment Letter'
    ]) {
      expect(options.getByRole('option', { name: label })).toBeTruthy()
    }
  })

  it.each([
    ['Signed SPA', 'spa_signed'],
    ['Loan Agreement Signed', 'loan_agreement_signed']
  ])('%s -> linkDocument with kind %s and the chosen booking', async (label, kind) => {
    await open()
    await choose(label)
    confirm()
    await waitFor(() => expect(api.linkDocument).toHaveBeenCalledTimes(1))
    expect(api.linkDocument).toHaveBeenCalledWith('D1', expect.objectContaining({ bookingId: booking.id, kind }))
  })

  it('Buyer Document asks which one and sends documents_received with that document', async () => {
    await open()
    await choose('Buyer Document')
    await choose(/Payslip/)
    confirm()
    await waitFor(() => expect(api.linkDocument).toHaveBeenCalled())
    expect(api.linkDocument).toHaveBeenCalledWith(
      'D1',
      expect.objectContaining({ bookingId: booking.id, kind: 'documents_received', document: 'payslip' })
    )
  })

  it('Letter Of Offer needs the bank application and sends loan_approved on it', async () => {
    if (!bankApp) throw new Error('fixture booking has no bank application')
    await open()
    await choose('Letter Of Offer')
    confirm()
    expect(api.linkDocument).not.toHaveBeenCalled() // no bank chosen yet
    await choose(new RegExp(bankApp.bank))
    confirm()
    await waitFor(() => expect(api.linkDocument).toHaveBeenCalled())
    expect(api.linkDocument).toHaveBeenCalledWith(
      'D1',
      expect.objectContaining({ bookingId: booking.id, kind: 'loan_approved', applicationId: bankApp.id })
    )
  })

  it('SPA Appointment Letter needs a date and sends it as occurredOn', async () => {
    await open()
    await choose('SPA Appointment Letter')
    confirm()
    expect(api.linkDocument).not.toHaveBeenCalled() // no date yet
    await pickDay('Friday, September 25th, 2026')
    confirm()
    await waitFor(() => expect(api.linkDocument).toHaveBeenCalled())
    expect(api.linkDocument).toHaveBeenCalledWith(
      'D1',
      expect.objectContaining({ bookingId: booking.id, kind: 'spa_appointment_set', occurredOn: '2026-09-25' })
    )
  })

  it("the server's refusal is shown in its own words and the dialog stays open", async () => {
    await open()
    api.linkDocument.mockRejectedValue(
      Object.assign(new Error('This booking is cancelled, so it takes no more updates.'), { status: 400 })
    )
    await choose('Signed SPA')
    confirm()
    expect(await screen.findByText(/takes no more updates/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^(Attach|Link|Record|Save)/i }).length).toBeGreaterThan(0)
  })
})

describe('What Mortar Reads path (#640)', () => {
  const STEPS = [
    {
      step: 'Documents Received',
      papers: [/Payslip/, /EPF Statement/, /Employment Letter/, /Bank Statement/, /IC Copy/, /Tax Form/],
      check: false
    },
    { step: 'Loan Approved', papers: [/Bank Approval Letter/, /Letter Of Offer/], check: true },
    { step: 'SPA Appointment Set', papers: [/SPA Appointment Letter/], check: false },
    { step: 'SPA Signed', papers: [/Signed SPA/], check: true },
    { step: 'Loan Agreement Signed', papers: [/Signed Loan Agreement/], check: false }
  ]

  function path() {
    const heading = screen.getByRole('heading', { name: 'What Mortar Reads' })
    const lists = screen
      .getAllByRole('list')
      .filter((l) => within(l).queryAllByRole('listitem').length === 5 && /Moves the case to/.test(l.textContent ?? ''))
    expect(lists).toHaveLength(1)
    const list = lists[0]!
    expect(list.tagName).toBe('OL')
    expect(heading.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    return within(list).getAllByRole('listitem')
  }

  it('shows the five steps in order, each with Moves the case to its step', () => {
    renderPage()
    const items = path()
    STEPS.forEach((s, i) => {
      expect(items[i]!.textContent).toMatch(new RegExp(`Moves the case to\\s*${s.step}`))
    })
  })

  it('names the papers on each step', () => {
    renderPage()
    const items = path()
    STEPS.forEach((s, i) => {
      for (const paper of s.papers) expect(items[i]!.textContent).toMatch(paper)
    })
  })

  it('marks exactly the loan approval and the signed SPA as waiting for your check', () => {
    renderPage()
    const items = path()
    STEPS.forEach((s, i) => {
      const marker = within(items[i]!).queryByText('Needs Your Check')
      if (s.check) {
        expect(marker).toBeTruthy()
        expect(isInaccessible(marker!)).toBe(false)
      } else {
        expect(marker).toBeNull()
      }
    })
    expect(screen.getAllByText('Needs Your Check')).toHaveLength(2)
  })

  it('numbers the steps 1 to 5', () => {
    renderPage()
    const items = path()
    items.forEach((item, i) => {
      expect(within(item).getByText(String(i + 1))).toBeTruthy()
    })
  })

  it('keeps the same actions: one choose-files button, no second primary button in the path', () => {
    renderPage()
    expect(screen.getAllByRole('button', { name: /Choose Files/i })).toHaveLength(1)
    const items = path()
    for (const item of items) expect(within(item).queryAllByRole('button')).toHaveLength(0)
  })

  it('shows Choose Files, Fill An Example and Read This Message, with Choose Files the only accent button', () => {
    renderPage()
    expect(screen.getByRole('button', { name: 'Choose Files' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Fill An Example' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Read This Message' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Message To Read'), {
      target: { value: 'Please call me about my booking.' }
    })
    const accent = [...document.querySelectorAll('a, button')].filter((el) => el.classList.contains('bg-v2-accent'))
    expect(accent).toHaveLength(1)
    expect(accent[0]!.textContent?.trim()).toBe('Choose Files')
  })
})
