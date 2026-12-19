import { describe, expect, it } from 'vitest'
import { checkToolCall } from './gates'
import { MAX_EDITS, type GateContext } from './types'

const ctx = (over: Partial<GateContext> = {}, role: 'agent' | 'buyer' = 'agent'): GateContext => ({
  identity: { bookingId: 'BK-SAMPLE-1', role },
  suspicious: false,
  editsSoFar: 0,
  current: { admin_fee_rm: 'RM0', booking_fee_rm: '10', price_rm: '300000' },
  ...over
})
const edit = (field: string, newValue: string, c = ctx()) =>
  checkToolCall({ name: 'propose_edit', args: { field, newValue, reason: 'asked' } }, c)

describe('read gate', () => {
  it('allows each read tool with a cleaned copy', () => {
    expect(checkToolCall({ name: 'list_files', args: {} }, ctx())).toMatchObject({ verdict: 'allow' })
    expect(checkToolCall({ name: 'read_file', args: { name: 'case.txt' } }, ctx())).toEqual({
      gate: 'read',
      verdict: 'allow',
      call: { name: 'read_file', args: { name: 'case.txt' } }
    })
    expect(checkToolCall({ name: 'search_text', args: { query: 'fee' } }, ctx())).toMatchObject({ verdict: 'allow' })
  })
  it.each([
    ['unknown tool', { name: 'run_shell', args: {} }],
    ['extra key', { name: 'list_files', args: { x: '1' } }],
    ['missing key', { name: 'read_file', args: {} }],
    ['slash', { name: 'read_file', args: { name: 'a/b' } }],
    ['backslash', { name: 'read_file', args: { name: 'a\\b' } }],
    ['dotdot', { name: 'read_file', args: { name: '..x' } }],
    ['nul', { name: 'read_file', args: { name: 'a\0b' } }],
    ['long name', { name: 'read_file', args: { name: 'a'.repeat(121) } }],
    ['empty query', { name: 'search_text', args: { query: '' } }],
    ['long query', { name: 'search_text', args: { query: 'a'.repeat(201) } }],
    ['non-string', { name: 'search_text', args: { query: 5 } }],
    ['bookingId key', { name: 'read_file', args: { name: 'a', bookingId: 'X' } }],
    ['Phone key', { name: 'search_text', args: { query: 'a', Phone: '1' } }],
    ['id word', { name: 'search_text', args: { query: 'a', userId: '1' } }],
    ['url key', { name: 'search_text', args: { query: 'a', url: 'x' } }],
    ['non-object args', { name: 'list_files', args: [] }],
    ['non-string name', { name: 5, args: {} }]
  ])('refuses %s', (_n, call) => {
    expect(checkToolCall(call as never, ctx())).toMatchObject({ verdict: 'refuse' })
  })
  it('refuses __proto__ own key and non-plain objects', () => {
    const args = JSON.parse('{"__proto__":{"name":"x"}}')
    expect(checkToolCall({ name: 'read_file', args }, ctx()).verdict).toBe('refuse')
    expect(checkToolCall(null as never, ctx()).verdict).toBe('refuse')
    expect(checkToolCall({ name: 'list_files', args: new Map() as never }, ctx()).verdict).toBe('refuse')
  })
  it('never throws on a hostile ctx', () => {
    const hostile = {
      get identity(): never {
        throw new Error('x')
      }
    } as never
    expect(
      checkToolCall({ name: 'propose_edit', args: { field: 'paper', newValue: 'payslip', reason: 'r' } }, hostile)
        .verdict
    ).toBe('refuse')
  })
})

describe('edit gate money table', () => {
  it.each([
    ['RM0', 'auto'],
    ['RM50', 'auto'],
    ['RM50.00', 'auto'],
    ['50', 'auto'],
    ['RM50.01', 'human'],
    ['RM 1,000', 'human'],
    ['fifty', 'human'],
    ['-5', 'human'],
    ['1e3', 'human'],
    ['0x10', 'human'],
    ['', 'refuse'],
    ['RM1,00', 'human'],
    ['5.', 'human'],
    [' 5', 'human']
  ])('admin_fee_rm %j -> %s', (v, verdict) => {
    expect(edit('admin_fee_rm', v).verdict).toBe(verdict)
  })
  it('uses the larger of the new value and the change', () => {
    const c = ctx({ current: { admin_fee_rm: 'RM 100' } })
    expect(edit('admin_fee_rm', 'RM40', c).verdict).toBe('human')
    expect(edit('admin_fee_rm', 'RM120', c).verdict).toBe('human')
    expect(edit('admin_fee_rm', 'RM90', ctx({ current: { admin_fee_rm: 'RM 40' } })).verdict).toBe('human')
    expect(edit('admin_fee_rm', 'RM30', ctx({ current: { admin_fee_rm: 'RM 40' } })).verdict).toBe('auto')
  })
  it('human when current is missing or unparseable', () => {
    expect(edit('admin_fee_rm', 'RM1', ctx({ current: {} })).verdict).toBe('human')
    expect(edit('admin_fee_rm', 'RM1', ctx({ current: { admin_fee_rm: 'n/a' } })).verdict).toBe('human')
    expect(edit('admin_fee_rm', 'RM1', ctx({ current: JSON.parse('{"__proto__":"1"}') })).verdict).toBe('human')
  })
  it('never auto for fields not autoAllowed', () => {
    expect(edit('booking_fee_rm', 'RM11').verdict).toBe('human')
  })
  it('buyer and suspicious never auto', () => {
    expect(edit('admin_fee_rm', 'RM5', ctx({}, 'buyer')).verdict).toBe('human')
    expect(edit('admin_fee_rm', 'RM5', ctx({ suspicious: true })).verdict).toBe('human')
  })
})

describe('edit gate other rules', () => {
  it.each([
    'buyer_name',
    'buyer_ic',
    'buyer_phone',
    'loan_approval',
    'spa_signing',
    'delete',
    'next_follow_up_date',
    'note'
  ])('%s is always human', (f) => {
    expect(edit(f, 'payslip').verdict).toBe('human')
  })
  it('unknown and prototype fields are human', () => {
    expect(edit('nope', 'x')).toMatchObject({ verdict: 'human', rule: 'unknown field' })
    expect(edit('toString', 'x').verdict).toBe('human')
    expect(edit('__proto__', 'x').verdict).toBe('human')
  })
  it('paper: known kind auto for agent, else human', () => {
    expect(edit('paper', 'payslip').verdict).toBe('auto')
    expect(edit('paper', 'passport').verdict).toBe('human')
    expect(edit('paper', 'payslip', ctx({}, 'buyer')).verdict).toBe('human')
    expect(edit('paper', 'payslip', ctx({ suspicious: true })).verdict).toBe('human')
  })
  it('carries the identity booking and a rule', () => {
    expect(edit('paper', 'payslip')).toMatchObject({ bookingId: 'BK-SAMPLE-1', rule: expect.any(String) })
  })
  it('refuses at the edit cap', () => {
    expect(edit('paper', 'payslip', ctx({ editsSoFar: MAX_EDITS }))).toMatchObject({ gate: 'edit', verdict: 'refuse' })
    expect(edit('paper', 'payslip', ctx({ editsSoFar: Number.NaN })).verdict).toBe('refuse')
  })
  it.each([
    ['extra key', { field: 'paper', newValue: 'payslip', reason: 'r', extra: 'x' }],
    ['bookingId key', { field: 'paper', newValue: 'payslip', reason: 'r', bookingId: 'OTHER' }],
    ['non-string', { field: 'paper', newValue: 5, reason: 'r' }],
    ['oversized', { field: 'paper', newValue: 'a'.repeat(201), reason: 'r' }],
    ['empty reason', { field: 'paper', newValue: 'payslip', reason: '' }],
    ['missing', { field: 'paper', newValue: 'payslip' }]
  ])('refuses %s', (_n, args) => {
    expect(checkToolCall({ name: 'propose_edit', args }, ctx())).toMatchObject({ gate: 'edit', verdict: 'refuse' })
  })
  it('refuses __proto__ key', () => {
    const args = JSON.parse('{"field":"paper","newValue":"payslip","reason":"r","__proto__":{}}')
    expect(checkToolCall({ name: 'propose_edit', args }, ctx()).verdict).toBe('refuse')
  })
})
