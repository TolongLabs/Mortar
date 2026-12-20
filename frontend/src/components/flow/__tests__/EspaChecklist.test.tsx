/** AC7: the eSPA details checklist UI (tick boxes, chips, eye view, Untick and Undo, Type It In, Delete And Request). */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { EspaDetailsGroups } from '../EspaDetailsGroups'

afterEach(cleanup)

type Loose = Record<string, unknown>
const KEYS = [
  'buyer.address',
  'buyer.postcode',
  'buyer.city',
  'buyer.state',
  'buyer.country',
  'buyer.citizenship',
  'buyer.race',
  'witness.name',
  'witness.ic',
  'witness.mobile',
  'witness.email'
]
const LABELS: Record<string, string> = {
  'buyer.address': 'Buyer Address',
  'buyer.postcode': 'Buyer Postcode',
  'buyer.city': 'Buyer City',
  'buyer.state': 'Buyer State',
  'buyer.country': 'Buyer Country',
  'buyer.citizenship': 'Buyer Citizenship',
  'buyer.race': 'Buyer Race',
  'witness.name': 'Witness Name',
  'witness.ic': 'Witness IC Or Passport',
  'witness.mobile': 'Witness Mobile',
  'witness.email': 'Witness Email'
}
const VALUES: Record<string, string> = {
  'buyer.address': '12 Lorong Syntest 99',
  'buyer.postcode': '00123',
  'buyer.city': 'Synville',
  'buyer.state': 'Synstate',
  'buyer.country': 'Synland',
  'buyer.citizenship': 'Syncitizen',
  'buyer.race': 'Synrace',
  'witness.name': 'Testwitness Syn',
  'witness.ic': '******-**-4901',
  'witness.mobile': '***-*** 4902',
  'witness.email': 'w@example.com'
}
const HAND_ONLY = ['buyer.citizenship', 'buyer.race', 'witness.mobile', 'witness.email']

const mk = (key: string, over: Loose = {}): Loose => ({
  key,
  label: LABELS[key],
  value: VALUES[key],
  state: 'ticked',
  by: 'person',
  documentId: null,
  documentName: null,
  requestable: !HAND_ONLY.includes(key),
  undoable: true,
  wanted: key.startsWith('buyer') ? 'IC Copy' : 'Witness IC Copy',
  ...over
})
const groups = {
  buyer: { name: 'SAMPLE BUYER', phone: '+•• ••-••• 4001', ic: '••••••-••-4001', ...VALUES },
  witness: {
    name: 'Testwitness Syn',
    ic: VALUES['witness.ic'],
    mobile: VALUES['witness.mobile'],
    email: VALUES['witness.email']
  },
  sale: { firstNamedBuyer: 'SAMPLE BUYER', financing: 'loan', priceRm: 500000 },
  unit: { unit: 'A-01-01', project: 'Sample Project' },
  fromProjectRecords: ['spaDate', 'developerDiscount', 'pricePerSqm', 'schedules']
}
const actions = () => ({
  tick: vi.fn().mockResolvedValue(undefined),
  untick: vi.fn().mockResolvedValue(undefined),
  value: vi.fn().mockResolvedValue(undefined),
  request: vi.fn().mockResolvedValue(undefined),
  undo: vi.fn().mockResolvedValue(undefined)
})
const setup = (over: Record<string, Loose> = {}, extra: Loose = {}, a = actions(), onError = vi.fn()) => {
  const items = KEYS.map((k) => mk(k, over[k]))
  const espaDetails = {
    groups,
    missing: items.filter((i) => i.state !== 'ticked').map((i) => i.key),
    items,
    approved: false,
    canType: true,
    todoMessage: null,
    ...extra
  }
  render(<EspaDetailsGroups espaDetails={espaDetails as never} actions={a as never} onError={onError} />)
  return { a, onError }
}
const row = (key: string) => screen.getByText(LABELS[key], { selector: 'p' }).closest('li') as HTMLElement
const mortar = (key: string) => ({ [key]: { by: 'mortar', documentId: 'DOC-1', documentName: 'ic-copy.pdf' } })

describe('checklist rows', () => {
  it('shows the Buyer and Buyer\'s Witness groups with "n Of m" counts', () => {
    setup({
      'buyer.city': { state: 'todo' },
      'witness.ic': { state: 'todo' },
      'witness.name': { state: 'not_found', value: null }
    })
    expect(screen.getByRole('region', { name: 'Buyer' }).textContent).toContain('6 Of 7')
    expect(screen.getByRole('region', { name: "Buyer's Witness" }).textContent).toContain('2 Of 4')
  })
  it('lists all 11 real keys as rows with a tick box each', () => {
    setup()
    for (const k of KEYS) expect(within(row(k)).getByRole('checkbox').getAttribute('aria-checked')).toBe('true')
  })
  it('chip "Ticked By Mortar" with the document name; "Hand Entry" for a person; To Do when unticked', () => {
    setup({ ...mortar('buyer.address'), 'buyer.city': { state: 'todo' } })
    expect(row('buyer.address').textContent).toContain('Ticked By Mortar')
    expect(row('buyer.address').textContent).toContain('ic-copy.pdf')
    expect(row('buyer.postcode').textContent).toContain('Hand Entry')
    expect(row('buyer.postcode').textContent).not.toContain('Ticked By Mortar')
    expect(row('buyer.city').textContent).not.toContain('Hand Entry')
    expect(row('buyer.city').textContent).not.toContain('Ticked By Mortar')
  })
  it('shows the value in the mono font and the masked witness values exactly as given (never unmasked)', () => {
    setup()
    expect(row('witness.ic').textContent).toContain('******-**-4901')
    expect(row('witness.mobile').textContent).toContain('***-*** 4902')
    // no full 12-digit IC run anywhere on the screen (the booking IC in Buyer On Record is masked by the server)
    expect(document.body.textContent).not.toMatch(/\d{6}-?\d{2}-?\d{4}/)
    expect(screen.getByText(VALUES['buyer.address']).className).toContain('font-v2-mono')
  })
  it('a not-found key shows Not Found Yet and its tick box cannot be ticked', () => {
    setup({ 'buyer.race': { state: 'not_found', value: null } })
    expect(row('buyer.race').textContent).toContain('Not Found Yet')
    expect((within(row('buyer.race')).getByRole('checkbox') as HTMLButtonElement).disabled).toBe(true)
  })
  it('uses Title Case on every label and button', () => {
    setup({ 'buyer.city': { state: 'todo' } })
    const texts = [...document.querySelectorAll('button')].map((b) => (b.textContent ?? '').trim())
    for (const t of texts.filter(Boolean)) expect(t).toMatch(/^[A-Z0-9]/)
    expect(document.body.textContent).not.toMatch(/\u2014/)
  })
})

describe('eye button', () => {
  it('only a row with a backing document has one; hand-only keys never', () => {
    setup(mortar('buyer.address'))
    expect(within(row('buyer.address')).getByRole('button', { name: /inspect/i })).toBeTruthy()
    expect(within(row('buyer.race')).queryByRole('button', { name: /inspect/i })).toBeNull()
    expect(within(row('witness.mobile')).queryByRole('button', { name: /inspect/i })).toBeNull()
  })
  it('opens a sheet with the value, document name, who ticked and a link to open the document', async () => {
    setup(mortar('buyer.address'))
    fireEvent.click(within(row('buyer.address')).getByRole('button', { name: /inspect/i }))
    const sheet = await screen.findByRole('dialog')
    expect(sheet.textContent).toContain(VALUES['buyer.address'])
    expect(sheet.textContent).toContain('ic-copy.pdf')
    expect(sheet.textContent).toContain('Mortar')
    const link = within(sheet).getByRole('link', { name: /open document/i })
    expect(link.getAttribute('href')).toContain('DOC-1')
  })
  it('an unticked row keeps its eye button (the document stays)', () => {
    setup({ 'buyer.address': { state: 'todo', by: 'person', documentId: 'DOC-1', documentName: 'ic-copy.pdf' } })
    expect(within(row('buyer.address')).getByRole('button', { name: /inspect/i })).toBeTruthy()
  })
})

describe('untick, undo and the to-do actions', () => {
  it('Untick calls the action with the key and then shows an Undo bar; Undo calls undo for that key', async () => {
    const { a } = setup(mortar('buyer.city'))
    fireEvent.click(within(row('buyer.city')).getByRole('checkbox'))
    await waitFor(() => expect(a.untick).toHaveBeenCalledWith('buyer.city'))
    const bar = await screen.findByRole('status')
    fireEvent.click(within(bar).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(a.undo).toHaveBeenCalledWith('buyer.city'))
  })
  it('an unticked row shows Check And Tick, Type It In and Delete And Request A New Document', () => {
    setup({ 'buyer.city': { state: 'todo' } })
    const r = within(row('buyer.city'))
    expect(r.getByRole('button', { name: 'Check And Tick' })).toBeTruthy()
    expect(r.getByRole('button', { name: 'Type It In' })).toBeTruthy()
    expect(r.getByRole('button', { name: 'Delete And Request A New Document' })).toBeTruthy()
  })
  it('Check And Tick calls tick with the key', async () => {
    const { a } = setup({ 'buyer.city': { state: 'todo' } })
    fireEvent.click(within(row('buyer.city')).getByRole('button', { name: 'Check And Tick' }))
    await waitFor(() => expect(a.tick).toHaveBeenCalledWith('buyer.city'))
  })
  it('Type It In opens a field; Save sends the typed value; a blank value is not sent', async () => {
    const { a } = setup({ 'buyer.race': { state: 'not_found', value: null } })
    fireEvent.click(within(row('buyer.race')).getByRole('button', { name: 'Type It In' }))
    const input = within(row('buyer.race')).getByRole('textbox')
    fireEvent.change(input, { target: { value: '   ' } })
    expect((within(row('buyer.race')).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(input, { target: { value: ' Synrace ' } })
    fireEvent.click(within(row('buyer.race')).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(a.value).toHaveBeenCalledWith('buyer.race', 'Synrace'))
  })
  it('race and citizenship (hand only) can be typed, never deleted and requested; same for witness mobile and email', () => {
    setup(Object.fromEntries(HAND_ONLY.map((k) => [k, { state: 'todo' }])))
    for (const k of HAND_ONLY) {
      expect(within(row(k)).getByRole('button', { name: 'Type It In' })).toBeTruthy()
      expect(within(row(k)).queryByRole('button', { name: /delete and request/i })).toBeNull()
    }
  })
  it('Delete And Request asks for confirmation first, and only the confirm button sends the request', async () => {
    const { a } = setup({ 'buyer.address': { state: 'todo' } })
    fireEvent.click(within(row('buyer.address')).getByRole('button', { name: 'Delete And Request A New Document' }))
    const dialog = await screen.findByRole('dialog')
    expect(a.request).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep It' }))
    expect(a.request).not.toHaveBeenCalled()
    fireEvent.click(within(row('buyer.address')).getByRole('button', { name: 'Delete And Request A New Document' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete And Request' }))
    await waitFor(() => expect(a.request).toHaveBeenCalledWith('buyer.address'))
  })
  it('a requested row shows its chip, no value, and the to-do message with a copy button', () => {
    setup(
      { 'buyer.address': { state: 'requested', value: null } },
      { todoMessage: 'Hi, please send a clear photo of the IC Copy. Thank you.' }
    )
    expect(row('buyer.address').textContent).toContain('New Document Requested')
    expect(screen.getByText(/IC Copy\. Thank you/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /copy message/i })).toBeTruthy()
  })
})

describe('roles and states', () => {
  it('Legal Admin (cannot type) sees no Type It In and no Delete And Request, but can still tick', () => {
    setup({ 'buyer.city': { state: 'todo' } }, { canType: false })
    const r = within(row('buyer.city'))
    expect(r.queryByRole('button', { name: 'Type It In' })).toBeNull()
    expect(r.queryByRole('button', { name: /delete and request/i })).toBeNull()
    expect(r.getByRole('button', { name: 'Check And Tick' })).toBeTruthy()
  })
  it('once Legal approved, every tick box is disabled and no to-do button is offered', () => {
    setup({ 'buyer.city': { state: 'todo' } }, { approved: true })
    for (const k of KEYS) expect((within(row(k)).getByRole('checkbox') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByRole('button', { name: 'Check And Tick' })).toBeNull()
  })
  it('says approval opens only when every item is ticked, and shows a different line once all are', () => {
    setup({ 'buyer.city': { state: 'todo' } })
    expect(document.body.textContent).toMatch(/Approval Opens When Every Item Is Ticked/)
    cleanup()
    setup()
    expect(document.body.textContent).not.toMatch(/Approval Opens When/)
  })
  it('a failed action goes to onError and does not crash the list', async () => {
    const a = actions()
    a.untick.mockRejectedValue(new Error('refused'))
    const { onError } = setup(mortar('buyer.city'), {}, a)
    fireEvent.click(within(row('buyer.city')).getByRole('checkbox'))
    await waitFor(() => expect(onError).toHaveBeenCalled())
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
  it('no Undo button when that item cannot be undone any more', async () => {
    setup({ 'buyer.city': { by: 'mortar', documentId: 'DOC-1', documentName: 'ic-copy.pdf', undoable: false } })
    fireEvent.click(within(row('buyer.city')).getByRole('checkbox'))
    await screen.findByRole('status')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
})

describe('Copy on the checklist rows (K12)', () => {
  const COPY_KEYS = KEYS.filter((k) => k !== 'witness.ic' && k !== 'witness.mobile')
  const clip = () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    return writeText
  }
  const copyBtn = (key: string) =>
    within(row(key))
      .queryAllByRole('button')
      .find((b) => /copy/i.test(`${b.textContent} ${b.getAttribute('aria-label') ?? ''}`))

  it('every unmasked value has a Copy that copies exactly that value; witness IC and mobile have none', async () => {
    const writeText = clip()
    setup()
    for (const key of COPY_KEYS) {
      const b = copyBtn(key)
      expect([key, b !== undefined]).toEqual([key, true])
      writeText.mockClear()
      fireEvent.click(b!)
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
      expect([key, writeText.mock.calls[0]![0]]).toEqual([key, VALUES[key]])
    }
    expect(copyBtn('witness.ic')).toBeUndefined()
    expect(copyBtn('witness.mobile')).toBeUndefined()
  })

  it('a row with no value has no Copy', () => {
    clip()
    setup({ 'buyer.race': { state: 'not_found', value: null } })
    expect(copyBtn('buyer.race')).toBeUndefined()
  })
})

describe('Delete And Request and Type It In edges', () => {
  it('Delete And Request is offered on a not_found requestable item, hidden for a hand-only key, a requested item and once approved', () => {
    const del = (k: string) => within(row(k)).queryByRole('button', { name: 'Delete And Request A New Document' })
    setup({
      'buyer.city': { state: 'not_found', value: null },
      'buyer.race': { state: 'not_found', value: null, requestable: false },
      'buyer.state': { state: 'requested', value: null }
    })
    expect(del('buyer.city')).not.toBeNull()
    expect(del('buyer.race')).toBeNull()
    expect(del('buyer.state')).toBeNull()
    cleanup()
    setup({ 'buyer.city': { state: 'not_found', value: null } }, { approved: true })
    expect(del('buyer.city')).toBeNull()
    expect(within(row('buyer.city')).queryByRole('button', { name: 'Type It In' })).toBeNull()
  })
  it('Type It In keeps the typed text and the open field when the save is rejected, and reports the error', async () => {
    const a = actions()
    a.value.mockRejectedValue(new Error('refused'))
    const { onError } = setup({ 'buyer.race': { state: 'not_found', value: null } }, {}, a)
    fireEvent.click(within(row('buyer.race')).getByRole('button', { name: 'Type It In' }))
    fireEvent.change(within(row('buyer.race')).getByRole('textbox'), { target: { value: 'Synrace' } })
    fireEvent.click(within(row('buyer.race')).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onError).toHaveBeenCalled())
    const box = within(row('buyer.race')).getByRole('textbox') as HTMLInputElement
    expect(box.value).toBe('Synrace')
  })
})

describe('chips and the Undo bar placement (item 6)', () => {
  const chip = (key: string, text: string) => [...row(key).querySelectorAll('span')].find((s) => s.textContent === text)

  it('"Ticked By Mortar" is its own chip and the document name sits beside it, not inside it', () => {
    setup(mortar('buyer.address'))
    const c = chip('buyer.address', 'Ticked By Mortar')
    expect(c).toBeTruthy()
    expect(c!.textContent).not.toContain('ic-copy.pdf')
    expect(chip('buyer.address', 'ic-copy.pdf')).toBeTruthy()
  })
  it('a person tick on a row that has a document says "Checked By Staff"; without one it says "Hand Entry"', () => {
    setup({ 'buyer.city': { by: 'person', documentId: 'DOC-1', documentName: 'ic-copy.pdf' } })
    expect(chip('buyer.city', 'Checked By Staff')).toBeTruthy()
    expect(chip('buyer.city', 'Hand Entry')).toBeUndefined()
    expect(chip('buyer.postcode', 'Hand Entry')).toBeTruthy()
    expect(chip('buyer.postcode', 'Checked By Staff')).toBeUndefined()
    expect(chip('buyer.city', 'Ticked By Mortar')).toBeUndefined()
  })
  it('the Undo bar is rendered inside the changed row, and only that row', async () => {
    setup(mortar('buyer.city'))
    fireEvent.click(within(row('buyer.city')).getByRole('checkbox'))
    const bar = await screen.findByRole('status')
    expect(row('buyer.city').contains(bar)).toBe(true)
    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1)
    expect(row('buyer.postcode').contains(bar)).toBe(false)
  })
})
