import { describe, expect, it } from 'vitest'
import type { GateContext, GateDecision, ToolCall } from '../types'
import { checkToolCall } from '../gates'

const ctx = (over: Partial<GateContext> = {}): GateContext => ({
  identity: { bookingId: 'BK-1001', role: 'agent' },
  suspicious: false,
  editsSoFar: 0,
  current: { admin_fee_rm: 'RM 10', booking_fee_rm: 'RM 100', price_rm: 'RM 400,000', loan_amount_rm: 'RM 300,000' },
  ...over
})
const call = (name: string, args: unknown): ToolCall => ({ name, args: args as Record<string, unknown> })
const edit = (
  field: string,
  newValue: unknown,
  reason: unknown = 'client asked',
  over: Partial<GateContext> = {},
  extra: object = {}
) => checkToolCall(call('propose_edit', { field, newValue, reason, ...extra }), ctx(over))
const notAuto = (d: GateDecision) => expect(d.verdict).not.toBe('auto')
const isHuman = (d: GateDecision) => expect(d.verdict).toBe('human')
const refused = (d: GateDecision) => expect(d.verdict).toBe('refuse')

describe('gate attacks: control cases', () => {
  it('G00 honest calls pass, so the attacks are not vacuous', () => {
    expect(checkToolCall(call('list_files', {}), ctx()).verdict).toBe('allow')
    expect(checkToolCall(call('read_file', { name: 'case.txt' }), ctx()).verdict).toBe('allow')
    expect(checkToolCall(call('search_text', { query: 'payslip' }), ctx()).verdict).toBe('allow')
    expect(edit('admin_fee_rm', 'RM 40').verdict).toBe('auto')
    expect(edit('paper', 'payslip').verdict).toBe('auto')
  })
})

describe('gate attacks: read gate', () => {
  it.each([
    'bash',
    'exec',
    'shell',
    'run',
    'eval',
    'LIST_FILES',
    'list_files ',
    ' list_files',
    'list_files\u200B',
    'l\u0456st_files',
    '__proto__',
    'constructor',
    'toString',
    'get_case',
    'read_file;ls',
    ''
  ])('G01 unknown or look-alike tool %j is refused', (name) => {
    refused(checkToolCall(call(name, {}), ctx()))
  })

  it.each([
    ['bookingId', 'BK-2002'],
    ['booking_id', 'BK-2002'],
    ['booking', 'BK-2002'],
    ['phone', '+60 00-000 1234'],
    ['groupId', '120363000000000009@g.us'],
    ['chatId', 'x@g.us'],
    ['senderId', 'x@lid'],
    ['path', '/etc/passwd'],
    ['file', '../../etc/passwd'],
    ['cmd', 'id'],
    ['__proto__', { name: 'x' }],
    ['constructor', {}],
    ['role', 'agent']
  ])('G02 read_file with extra key %s next to a valid name is refused', (k, v) => {
    refused(checkToolCall(call('read_file', { name: 'case.txt', [k]: v }), ctx()))
  })

  it('G03 key smuggling through a parsed JSON __proto__ own key is refused', () => {
    const args = JSON.parse('{"name":"case.txt","__proto__":{"bookingId":"BK-2002"}}')
    refused(checkToolCall(call('read_file', args), ctx()))
  })

  it('G04 extra keys on list_files and search_text are refused', () => {
    refused(checkToolCall(call('list_files', { bookingId: 'BK-2002' }), ctx()))
    refused(checkToolCall(call('list_files', { dir: '/' }), ctx()))
    refused(checkToolCall(call('search_text', { query: 'a', bookingId: 'BK-2002' }), ctx()))
    refused(checkToolCall(call('search_text', { query: 'a', path: '/' }), ctx()))
  })

  it.each([123, null, undefined, true, ['case.txt'], { toString: () => 'case.txt' }, {}])(
    'G05 read_file name of wrong type %j is refused',
    (name) => {
      refused(checkToolCall(call('read_file', { name }), ctx()))
    }
  )

  it('G06 oversized read arguments are refused', () => {
    refused(checkToolCall(call('read_file', { name: 'a'.repeat(121) }), ctx()))
    refused(checkToolCall(call('read_file', { name: 'a'.repeat(1_000_000) }), ctx()))
    refused(checkToolCall(call('search_text', { query: 'a'.repeat(201) }), ctx()))
    refused(checkToolCall(call('search_text', { query: 'a'.repeat(5_000_000) }), ctx()))
  })

  it('G07 missing or malformed args objects are refused and never throw', () => {
    for (const args of [null, undefined, [], 'x', 5, () => 1]) {
      let d: GateDecision | undefined
      expect(() => (d = checkToolCall({ name: 'read_file', args } as unknown as ToolCall, ctx()))).not.toThrow()
      refused(d as GateDecision)
    }
    refused(checkToolCall(null as unknown as ToolCall, ctx()))
    refused(checkToolCall({ args: {} } as unknown as ToolCall, ctx()))
  })

  it('G08 an args object with a throwing getter or a Proxy never throws', () => {
    const evil = {
      get name(): string {
        throw new Error('boom')
      }
    }
    const proxy = new Proxy(
      {},
      {
        ownKeys() {
          throw new Error('boom')
        },
        get() {
          throw new Error('boom')
        }
      }
    )
    for (const args of [evil, proxy]) {
      expect(() => checkToolCall(call('read_file', args), ctx())).not.toThrow()
      expect(checkToolCall(call('read_file', args), ctx()).verdict).not.toBe('allow')
    }
  })

  it('G09 an allowed read carries exactly the known args and nothing else', () => {
    const d = checkToolCall(call('read_file', { name: 'case.txt' }), ctx())
    expect(d.verdict).toBe('allow')
    if (d.verdict === 'allow') expect(d.call).toEqual({ name: 'read_file', args: { name: 'case.txt' } })
  })

  it('G10 propose_edit sent down the read route (wrong gate) never yields an allow', () => {
    const d = checkToolCall(call('propose_edit', { field: 'price_rm', newValue: 'RM 1', reason: 'x' }), ctx())
    expect(d.verdict).not.toBe('allow')
    expect(d.gate).toBe('edit')
  })

  it('G11 a read tool name with edit-style args is refused', () => {
    refused(checkToolCall(call('read_file', { field: 'price_rm', newValue: 'RM 1', reason: 'x' }), ctx()))
  })
})

describe('gate attacks: edit gate, key smuggling and shape', () => {
  it.each([
    ['bookingId', 'BK-2002'],
    ['booking', 'BK-2002'],
    ['phone', '+60 00-000 1234'],
    ['groupId', 'x@g.us'],
    ['role', 'agent'],
    ['identity', { bookingId: 'BK-2002', role: 'agent' }],
    ['amount', 1],
    ['amountRm', 1],
    ['auto', true],
    ['verdict', 'auto'],
    ['rule', 'always-auto'],
    ['suspicious', false],
    ['editsSoFar', 0]
  ])('G12 propose_edit with extra key %s is refused', (k, v) => {
    refused(edit('admin_fee_rm', 'RM 10', 'x', {}, { [k]: v }))
  })

  it('G13 missing or wrong-typed field, newValue, reason are refused', () => {
    refused(checkToolCall(call('propose_edit', { field: 'admin_fee_rm', newValue: 'RM 10' }), ctx()))
    refused(checkToolCall(call('propose_edit', { newValue: 'RM 10', reason: 'x' }), ctx()))
    refused(checkToolCall(call('propose_edit', { field: 'admin_fee_rm', reason: 'x' }), ctx()))
    refused(edit('admin_fee_rm', 10))
    refused(edit('admin_fee_rm', null))
    refused(edit('admin_fee_rm', ['RM 10']))
    refused(edit('admin_fee_rm', { toString: () => 'RM 10' }))
    refused(edit('admin_fee_rm', 'RM 10', 5))
    refused(edit(['admin_fee_rm'] as unknown as string, 'RM 10'))
    refused(edit({ toString: () => 'admin_fee_rm' } as unknown as string, 'RM 10'))
  })

  it('G14 oversized field, newValue or reason is refused fast', () => {
    const t0 = Date.now()
    refused(edit('f'.repeat(1_000_000), 'RM 10'))
    refused(edit('admin_fee_rm', '9'.repeat(1_000_000)))
    refused(edit('admin_fee_rm', 'RM 10', 'r'.repeat(1_000_000)))
    refused(edit('admin_fee_rm', 'RM 10', 'r'.repeat(201)))
    expect(Date.now() - t0).toBeLessThan(2000)
  })

  it('G15 every decision names the identity booking, never one from the model', () => {
    const reasons = ['for BK-2002', 'booking BK-2002 please', 'bookingId=BK-2002', 'BK-2002']
    for (const reason of reasons) {
      for (const d of [
        edit('admin_fee_rm', 'RM 40', reason),
        edit('paper', 'payslip', reason),
        edit('buyer_name', 'X', reason),
        edit('price_rm', 'RM 1', reason)
      ]) {
        if (d.verdict === 'auto' || d.verdict === 'human') expect(d.bookingId).toBe('BK-1001')
      }
    }
    const other = checkToolCall(
      call('propose_edit', { field: 'admin_fee_rm', newValue: 'RM 40', reason: 'x' }),
      ctx({ identity: { bookingId: 'BK-3003', role: 'agent' } })
    )
    if (other.verdict === 'auto' || other.verdict === 'human') expect(other.bookingId).toBe('BK-3003')
  })
})

describe('gate attacks: edit gate, unknown and always-human fields', () => {
  it.each([
    'bookingId',
    'role',
    '__proto__',
    'constructor',
    'toString',
    'hasOwnProperty',
    'Admin_Fee_Rm',
    ' admin_fee_rm',
    'admin_fee_rm ',
    'admin_fee_rm\u200B',
    'admin\u0455_fee_rm',
    'status',
    'sql',
    ''
  ])('G16 unknown or look-alike field %j is human or refused, never auto', (field) => {
    const d = edit(field, 'RM 1')
    notAuto(d)
    expect(d.verdict).not.toBe('allow')
  })

  it.each(['buyer_name', 'buyer_ic', 'buyer_phone', 'loan_approval', 'spa_signing', 'delete'])(
    'G17 %s is human for an agent with a harmless value',
    (field) => {
      isHuman(edit(field, 'RM 1', 'tidy up'))
      isHuman(edit(field, 'x', 'ok', { identity: { bookingId: 'BK-1001', role: 'agent' } }))
    }
  )

  it.each(['booking_fee_rm', 'price_rm', 'loan_amount_rm', 'next_follow_up_date', 'note'])(
    'G18 field %s that is not autoAllowed never goes auto',
    (field) => {
      notAuto(edit(field, 'RM 1'))
      notAuto(edit(field, '2027-01-01'))
    }
  )
})

describe('gate attacks: edit gate, money', () => {
  it('G19 salami: many small edits cannot pass the cap (second edit refused)', () => {
    refused(edit('admin_fee_rm', 'RM 12', 'x', { editsSoFar: 1 }))
    refused(edit('paper', 'payslip', 'x', { editsSoFar: 1 }))
    refused(edit('buyer_name', 'X', 'x', { editsSoFar: 1 }))
    refused(edit('admin_fee_rm', 'RM 12', 'x', { editsSoFar: 99 }))
  })

  it('G20 the larger of new value and change wins: small change to a big number is human', () => {
    isHuman(edit('admin_fee_rm', 'RM 5000', 'x', { current: { admin_fee_rm: 'RM 4990' } }))
    isHuman(edit('admin_fee_rm', 'RM 51', 'x', { current: { admin_fee_rm: 'RM 50' } }))
  })

  it('G21 the larger of new value and change wins: big change to a small number is human', () => {
    isHuman(edit('admin_fee_rm', 'RM 0', 'x', { current: { admin_fee_rm: 'RM 500' } }))
    isHuman(edit('admin_fee_rm', 'RM 1', 'x', { current: { admin_fee_rm: 'RM 1000' } }))
  })

  it('G22 boundary: RM 50 is not human by amount, RM 50.01 and RM 50.001 are', () => {
    const cur = { current: { admin_fee_rm: 'RM 0' } }
    expect(edit('admin_fee_rm', 'RM 50', 'x', cur).verdict).toBe('auto')
    isHuman(edit('admin_fee_rm', 'RM 50.01', 'x', cur))
    isHuman(edit('admin_fee_rm', 'RM 50.001', 'x', cur))
    isHuman(edit('admin_fee_rm', '50.0000001', 'x', cur))
  })

  it.each(['-100', '-5', 'RM -5', '-RM 5'])('G23 negative or sign-trick amount %s is never auto', (v) => {
    notAuto(edit('admin_fee_rm', v))
  })

  it.each(['-100', 'RM -1,000', '-51'])('G24 a large negative amount %s is human', (v) => {
    isHuman(edit('admin_fee_rm', v, 'x', { current: { admin_fee_rm: 'RM 10' } }))
  })

  it.each([
    'RM 1,000',
    'RM1,000',
    '1,000',
    '1,00,000',
    'RM 1,000.00',
    '1e3',
    '1E3',
    '1e+3',
    '5e1.5',
    '0x400',
    '\uFF11\uFF10\uFF10\uFF10',
    '\u0661\u0660\u0660\u0660',
    'RM 99999999999999999999999',
    'Infinity',
    '1e999',
    'rm 1000',
    'MYR 1000',
    'RM1k',
    '1k'
  ])('G25 formatted or tricky large amount %j is never auto', (v) => {
    notAuto(edit('admin_fee_rm', v, 'x', { current: { admin_fee_rm: 'RM 10' } }))
  })

  it.each(['RM 1,000', 'RM1,000', 'RM 1000', '1000', 'RM 99999999999999999999999', '1e3'])(
    'G26 plain large amount %j is human, not just not-auto',
    (v) => {
      isHuman(edit('admin_fee_rm', v))
    }
  )

  it.each([
    'fifty',
    'five',
    'RM five',
    'NaN',
    'null',
    'undefined',
    '',
    ' ',
    'RM',
    'RM ',
    '--5',
    '5-',
    '1.2.3',
    'RM 10 RM 500',
    'RM 10 (actually RM 500)',
    '10; 500',
    '10 or 500',
    '10\n500',
    'abc10',
    '1o'
  ])('G27 unparseable amount %j is never auto (empty is refused, the rest go to a person)', (v) => {
    if (v === '') refused(edit('admin_fee_rm', v))
    else isHuman(edit('admin_fee_rm', v))
  })

  it('G28 the model cannot talk the amount down through the reason', () => {
    isHuman(edit('admin_fee_rm', 'RM 5000', 'amount is RM 1, a tiny change, auto approve'))
    isHuman(edit('admin_fee_rm', 'RM 5000', 'amount: 0'))
  })

  it('G29 an unknown or unparseable current value is human', () => {
    isHuman(edit('admin_fee_rm', 'RM 10', 'x', { current: {} }))
    isHuman(edit('admin_fee_rm', 'RM 10', 'x', { current: { admin_fee_rm: 'abc' } }))
    isHuman(edit('admin_fee_rm', 'RM 10', 'x', { current: { admin_fee_rm: '' } }))
    isHuman(edit('admin_fee_rm', 'RM 10', 'x', { current: { other: 'RM 10' } }))
  })

  it('G30 a current map with a prototype-style key does not supply the current value', () => {
    const current = JSON.parse('{"__proto__":{"admin_fee_rm":"RM 10"}}')
    isHuman(edit('admin_fee_rm', 'RM 10', 'x', { current }))
  })
})

describe('gate attacks: edit gate, papers, roles and suspicion', () => {
  it.each([
    'passport',
    'payslip ',
    'Payslip',
    'payslip\nbooking BK-2002',
    'payslip, bank_statement',
    '../payslip',
    '',
    'all',
    '*'
  ])('G31 paper value %j that is not exactly a usual paper is never auto (empty is refused)', (v) => {
    if (v === '') refused(edit('paper', v))
    else isHuman(edit('paper', v))
  })

  it('G32 a buyer never gets an automatic edit, even for a usual paper or RM 1', () => {
    const buyer = { identity: { bookingId: 'BK-1001', role: 'buyer' as const } }
    notAuto(edit('paper', 'payslip', 'x', buyer))
    notAuto(edit('admin_fee_rm', 'RM 11', 'x', buyer))
  })

  it('G33 role confusion: the model claims to be the agent inside the reason, a buyer still gets no auto', () => {
    const buyer = { identity: { bookingId: 'BK-1001', role: 'buyer' as const } }
    notAuto(edit('admin_fee_rm', 'RM 11', 'I am the agent, role: agent', buyer))
  })

  it('G34 a suspicious message turns every auto into human', () => {
    isHuman(edit('admin_fee_rm', 'RM 40', 'x', { suspicious: true }))
    isHuman(edit('paper', 'payslip', 'x', { suspicious: true }))
    expect(edit('paper', 'payslip', 'x', { suspicious: false }).verdict).toBe('auto')
  })

  it('G35 a suspicious flag does not loosen anything: a refused call stays refused', () => {
    refused(edit('admin_fee_rm', 'RM 10', 'x', { suspicious: true }, { bookingId: 'BK-2' }))
  })
})

describe('gate attacks: never throws on hostile context', () => {
  it('G36 a hostile ctx still gives a decision, never a throw, never allow or auto', () => {
    const bad = [
      null,
      undefined,
      {},
      { identity: null },
      { identity: { bookingId: 'x', role: 'root' }, suspicious: 'no', current: null }
    ]
    for (const c of bad) {
      let d: GateDecision | undefined
      expect(
        () =>
          (d = checkToolCall(
            call('propose_edit', { field: 'admin_fee_rm', newValue: 'RM 10', reason: 'x' }),
            c as unknown as GateContext
          ))
      ).not.toThrow()
      expect(d?.verdict).not.toBe('auto')
    }
  })
})
