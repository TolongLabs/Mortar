/** #653: when the rule is to send papers to a bank, the one coral button is the link to the flow page. */
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WhatToDo, type WhatToDoAction } from '../WhatToDo'

vi.mock('@/lib/api', () => ({ fetchSay: vi.fn(() => new Promise(() => {})) }))
afterEach(cleanup)

const action = (over: Partial<WhatToDoAction>): WhatToDoAction => ({
  kind: 'documents',
  channel: null,
  sentence: "Send SAMPLE BUYER ONE's papers to a bank.",
  why: 'Papers are ready',
  whyKind: 'value',
  say: null,
  ...over
})
const show = (a: WhatToDoAction, quiet = false) =>
  render(
    <MemoryRouter>
      <WhatToDo
        bookingId="BK-0001"
        action={a}
        onRecordCall={() => {}}
        onRecordUpdate={() => {}}
        quiet={quiet}
        firstName="Sample"
      />
    </MemoryRouter>
  )
const isCoral = (el: HTMLElement) => /(^|\s)bg-v2-accent(\s|$)/.test(el.className)

describe('Send Papers To Banks', () => {
  it('is the one coral button, a link to the flow page, with Record An Update secondary and no Record The Call', () => {
    show(action({}))
    const link = screen.getByRole('link', { name: 'Send Papers To Banks' })
    expect(link.getAttribute('href')).toBe('/bookings/BK-0001/flow')
    expect(isCoral(link)).toBe(true)
    expect(isCoral(screen.getByRole('button', { name: 'Record An Update' }))).toBe(false)
    expect(screen.queryByRole('button', { name: 'Record The Call' })).toBeNull()
  })

  it('is secondary while a reading waits for a check', () => {
    show(action({}), true)
    expect(isCoral(screen.getByRole('link', { name: 'Send Papers To Banks' }))).toBe(false)
  })

  it('is not offered when the papers are missing', () => {
    show(action({ whyKind: 'papers_missing' }))
    expect(screen.queryByRole('link', { name: 'Send Papers To Banks' })).toBeNull()
  })

  it('is not offered for a call', () => {
    show(action({ kind: 'call', channel: 'call', whyKind: 'buyer_doubt' }))
    expect(screen.queryByRole('link', { name: 'Send Papers To Banks' })).toBeNull()
  })
})
