/** #663 review: a silent bank is a call to the banker, so the buyer's buttons and Record The Call stay away. */
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WhatToDo, type WhatToDoAction } from '../WhatToDo'

vi.mock('@/lib/api', () => ({ fetchSay: vi.fn(() => new Promise(() => {})) }))
afterEach(cleanup)

const action = (over: Partial<WhatToDoAction>): WhatToDoAction => ({
  kind: 'bank',
  channel: 'call',
  sentence: "Call Sample Banker at Apex Bank: no answer for 10 working days on Sample's loan. Ask for a decision date.",
  why: 'Bank is silent',
  whyKind: 'bank_silent',
  say: null,
  ...over
})
const show = (a: WhatToDoAction) =>
  render(
    <MemoryRouter>
      <WhatToDo
        bookingId="BK-0001"
        action={a}
        onRecordCall={() => {}}
        onRecordUpdate={() => {}}
        quiet={false}
        firstName="Sample"
      />
    </MemoryRouter>
  )
const isCoral = (el: HTMLElement) => /(^|\s)bg-v2-accent(\s|$)/.test(el.className)

describe('a silent bank step', () => {
  it('offers no Call or WhatsApp to the buyer and no Record The Call', () => {
    show(action({}))
    expect(screen.queryByRole('link', { name: 'Call Sample' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'WhatsApp Sample' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Record The Call' })).toBeNull()
  })

  it('makes Record An Update the one coral button', () => {
    show(action({}))
    expect(isCoral(screen.getByRole('button', { name: 'Record An Update' }))).toBe(true)
  })

  it('still offers the buyer buttons on a step that reaches the buyer', () => {
    show(action({ kind: 'call', whyKind: 'doubt', why: 'Buyer is doubting' }))
    expect(screen.getByRole('link', { name: 'Call Sample' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'WhatsApp Sample' })).toBeTruthy()
    expect(isCoral(screen.getByRole('button', { name: 'Record The Call' }))).toBe(true)
  })

  it("offers no WhatsApp on Mortar AI's call step, whose say line the server does not hold", () => {
    show(action({ kind: 'ai', whyKind: 'ai', why: 'Mortar AI is 80% sure of this' }))
    expect(screen.getByRole('link', { name: 'Call Sample' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'WhatsApp Sample' })).toBeNull()
  })
})
