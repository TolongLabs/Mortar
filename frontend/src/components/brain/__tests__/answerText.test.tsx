import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { AnswerText } from '../AnswerText'
import { readableAnswer } from '../parseAnswer'

const LINKABLE = ['BK-9001', 'BK-9009']

const view = (text: string, partial = false, fresh = 0) => (
  <MemoryRouter>
    <AnswerText text={text} partial={partial} fresh={fresh} linkable={LINKABLE} />
  </MemoryRouter>
)

/** The drawn answer without the fade's spans, which differ with where a piece was cut. */
function drawn(root: HTMLElement) {
  const copy = root.firstElementChild!.cloneNode(true) as HTMLElement
  for (const span of copy.querySelectorAll('[data-fresh]')) span.replaceWith(...span.childNodes)
  for (const row of copy.querySelectorAll('tr'))
    row.classList.remove('motion-safe:animate-[ask-words-in_200ms_ease-out]')
  copy.normalize()
  return copy.innerHTML
}

const SHAPES = {
  paragraphs: 'Gin still needs **four** papers.\n\nBK-9009 waits on the bank.',
  bullets: 'Still missing:\n\n- Payslip\n- **EPF statement** for BK-9009\n- Tax form\n\nThat is all.',
  numbers: 'Do this:\n1. Call Gin\n2. File BK-9001\n\n3. Tell Farah',
  table: 'Two bookings:\n\n| Booking | Bank |\n|---|---|\n| BK-9001 | Apex Bank |\n| BK-9009 | **Crestline** |\n\nDone.'
}

describe.each(Object.entries(SHAPES))('%s split at every character', (_name, whole) => {
  const final = () => drawn(render(view(whole)).container)

  it('ends the same as the whole text', () => {
    const expected = final()
    for (let cut = 1; cut < whole.length; cut += 1) {
      const split = render(view(whole.slice(0, cut), true, cut))
      split.rerender(view(whole, false, whole.length - cut))
      expect(drawn(split.container), `cut at ${cut}`).toBe(expected)
      split.unmount()
    }
  })

  it('shows no half marker, and keeps every finished block', () => {
    const live = render(view('', true))
    const blocks = () => [...live.container.firstElementChild!.children]
    let before: Element[] = []
    for (let cut = 1; cut <= whole.length; cut += 1) {
      live.rerender(view(whole.slice(0, cut), true, 1))
      const shown = live.container.textContent!
      expect(shown, `at ${cut}`).not.toMatch(/[|*]|---/)
      for (const p of live.container.querySelectorAll('p'))
        expect(p.textContent, `at ${cut}`).not.toMatch(/^([-*]|\d{1,3}[.)]?)\s*$/)
      // All but the last block are finished: the same nodes, in the same places.
      before.slice(0, -1).forEach((block, i) => expect(blocks()[i], `block ${i} at ${cut}`).toBe(block))
      before = blocks()
    }
    live.rerender(view(whole))
    expect(drawn(live.container)).toBe(final())
  })
})

describe('the three shapes', () => {
  it('draws paragraphs, both lists, a table and bold as elements', () => {
    const { container } = render(view(Object.values(SHAPES).join('\n\n')))
    expect(container.querySelectorAll('ul > li')).toHaveLength(3)
    expect(container.querySelectorAll('ol > li')).toHaveLength(3)
    expect([...container.querySelectorAll('th')].map((c) => c.textContent)).toEqual(['Booking', 'Bank'])
    expect(container.querySelectorAll('tbody tr')).toHaveLength(2)
    expect(container.querySelector('li strong')!.textContent).toBe('EPF statement')
    expect(container.querySelector('table')!.parentElement!.className).toContain('overflow-x-auto')
  })

  it('shows a table row only once its line is complete', () => {
    const head = '| Booking | Bank |\n|---|---|\n'
    const live = render(view(head + '| BK-9001 | Apex', true))
    expect(live.container.querySelectorAll('th')).toHaveLength(2)
    expect(live.container.querySelectorAll('tbody tr')).toHaveLength(0)
    live.rerender(view(head + '| BK-9001 | Apex Bank |\n', true))
    expect(live.container.querySelectorAll('tbody tr')).toHaveLength(1)
  })

  it('keeps words that follow the last pipe of a row, as a cut-short answer ends', () => {
    const { container } = render(view('| A | B |\n|---|---|\n| 1 | 2 | This answer was cut short.'))
    expect(container.querySelectorAll('td')).toHaveLength(2)
    expect(container.textContent).toContain('This answer was cut short.')
  })

  it.each([
    '<img src=x onerror="alert(1)">',
    '<script>alert(1)</script>',
    '<a href="javascript:alert(1)">open</a>',
    '[open](javascript:alert(1))',
    '![x](https://example.com/x.png)',
    '##### Too Deep',
    '`code`'
  ])('shows %s as text, in a sentence, a list and a table', (markup) => {
    const { container } = render(view(`${markup}\n\n- ${markup}\n\n| ${markup} |\n|---|\n| ${markup} |`))
    expect(container.querySelectorAll('img, script, a, h1, code')).toHaveLength(0)
    for (const selector of ['p', 'li', 'th', 'td']) expect(container.querySelector(selector)!.textContent).toBe(markup)
  })

  it('links a named booking in a sentence, a list and a table, and no other id', () => {
    const text = 'BK-9001 and BK-7777\n\n- bk-9009, BK-7777\n\n| BK-9001 | BK-7777 |\n|---|---|\n| **BK-9009** | x |'
    const { container } = render(view(text))
    const links = [...container.querySelectorAll('a')]
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['BK-9001', '/bookings/BK-9001'],
      ['bk-9009', '/bookings/BK-9009'],
      ['BK-9001', '/bookings/BK-9001'],
      ['BK-9009', '/bookings/BK-9009']
    ])
    expect(container.textContent!.match(/BK-7777/g)).toHaveLength(3)
  })

  it.each([
    'See BK-**0999**.',
    'See BK-0**999**.',
    'See **BK-**0999.',
    'See **BK**-0999.',
    'See B**K-0999**.',
    'See BK\u2011**0999**.',
    'See **BK**\u20110999.'
  ])('never joins a booking id that the server saw broken: %s', (text) => {
    const { container } = render(view(text))
    const joined = /BK[-\u2011]0999/
    expect(container.textContent).not.toMatch(joined)
    expect(readableAnswer(text)).not.toMatch(joined)
    for (let end = 1; end < text.length; end += 1) expect(readableAnswer(text.slice(0, end), true)).not.toMatch(joined)
  })

  it('keeps a table too wide to be one as text', () => {
    const row = (n: number) => '|' + ' a |'.repeat(n)
    const table = (n: number) => render(view(`${row(n)}\n|${'-|'.repeat(n)}\n${row(n)}`)).container
    expect(table(12).querySelectorAll('td')).toHaveLength(12)
    expect(table(13).querySelectorAll('table')).toHaveLength(0)
    expect(table(13).textContent).toContain(row(13))
  })

  it('fades the newest words wherever they land, and a new row whole', () => {
    const text = '- One\n- Two more'
    const list = render(view(text, true, 4))
    expect(list.container.querySelector('[data-fresh]')!.textContent).toBe('more')
    const table = render(view('| A |\n|---|\n| 1 |\n| 2 |\n', true, 2))
    const rows = [...table.container.querySelectorAll('tbody tr')]
    expect(rows.map((row) => row.className.includes('ask-words-in'))).toEqual([false, true])
  })
})

describe('the readable text', () => {
  it('drops the markers and reads a table row by row', () => {
    expect(readableAnswer('**Two** left:\n- Payslip\n\n| A | B |\n|---|---|\n| 1 | 2 |')).toBe(
      'Two left:\n\n- Payslip\n\nA, B\n1, 2'
    )
  })
})

const MIXED = [
  '## What Is Left',
  'Gin still needs **four** papers for BK-9009.',
  '---',
  '- [x] Payslip\n- [ ] **EPF statement**\n  1. Ask Gin\n  2. File BK-9001\n    - Keep a copy\n- Tax form',
  '### Next',
  '> The bank replies in a week.\n> Then **call** them.',
  '1. Call Gin\n   - [ ] Morning\n2. Tell Farah',
  '| Booking | Bank |\n|---|---|\n| BK-9001 | Apex Bank |',
  '#### Done\n\nThat is all.'
].join('\n\n')

describe('a long mixed answer, split at every character', () => {
  it('shows no marker, ends the same, and keeps every finished block', () => {
    const final = drawn(render(view(MIXED)).container)
    const live = render(view('', true))
    const blocks = () => [...live.container.firstElementChild!.children]
    let before: Element[] = []
    for (let cut = 1; cut <= MIXED.length; cut += 1) {
      live.rerender(view(MIXED.slice(0, cut), true, 1))
      const shown = live.container.textContent!
      expect(shown, `at ${cut}`).not.toMatch(/[|*#>[\]]|---/)
      for (const line of live.container.querySelectorAll('p, li, h3, blockquote'))
        expect(line.textContent, `at ${cut}`).not.toMatch(/^\s*(-|\d{1,3}[.)]?)\s*$/)
      before.slice(0, -1).forEach((block, i) => expect(blocks()[i], `block ${i} at ${cut}`).toBe(block))
      before = blocks()
    }
    live.rerender(view(MIXED))
    expect(drawn(live.container)).toBe(final)
    for (let cut = 1; cut < MIXED.length; cut += 7) {
      const split = render(view(MIXED.slice(0, cut), true, cut))
      split.rerender(view(MIXED, false, MIXED.length - cut))
      expect(drawn(split.container), `cut at ${cut}`).toBe(final)
      split.unmount()
    }
  })

  it('draws headings, one level of nesting, boxes and quotes, and drops the rule', () => {
    const { container } = render(view(MIXED))
    expect([...container.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['What Is Left', 'Next', 'Done'])
    const [checks, numbers] = [...container.firstElementChild!.children].filter((el) => /^[UO]L$/.test(el.tagName))
    expect(checks!.querySelectorAll(':scope > li')).toHaveLength(3)
    expect(checks!.querySelectorAll(':scope > li > ol > li')).toHaveLength(2)
    // A deeper indent joins the second level, in a list of its own kind.
    expect(checks!.querySelectorAll(':scope > li > ul > li')).toHaveLength(1)
    expect(checks!.querySelectorAll('ul ul ul, ol ul, ul ol ul')).toHaveLength(0)
    expect(numbers!.querySelectorAll(':scope > li > ul > li')).toHaveLength(1)
    expect([...container.querySelectorAll('[data-box]')].map((b) => b.getAttribute('data-box'))).toEqual([
      'done',
      'todo',
      'todo'
    ])
    expect([...container.querySelectorAll('li .sr-only')].map((s) => s.textContent)).toEqual([
      'Done: ',
      'To do: ',
      'To do: '
    ])
    expect(container.querySelectorAll('input, button')).toHaveLength(0)
    expect(container.querySelector('blockquote')!.textContent).toBe('The bank replies in a week.\nThen call them.')
    expect(container.textContent).not.toContain('---')
  })

  it('reads the new shapes without their markers', () => {
    expect(readableAnswer('## Plan\n- [x] One\n  - [ ] Two\n> Note\n---\n3. Three')).toBe(
      'Plan\n\n- Done: One\n  - To do: Two\n\nNote\n\n3. Three'
    )
  })
})
