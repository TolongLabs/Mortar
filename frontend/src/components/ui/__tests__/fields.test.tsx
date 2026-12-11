import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Input } from '../input'
import { Select, SelectTrigger } from '../select'

const fieldClasses = [
  'h-10',
  'rounded-v2-sm',
  'border-v2-strong',
  'outline-none',
  'focus-visible:border-v2-focus',
  'focus-visible:shadow-[inset_0_0_0_1px_var(--v2-focus)]'
]

const fields = [
  { name: 'input', role: 'textbox', renderField: (invalid: boolean) => <Input aria-invalid={invalid} /> },
  {
    name: 'select trigger',
    role: 'combobox',
    renderField: (invalid: boolean) => (
      <Select>
        <SelectTrigger aria-invalid={invalid} />
      </Select>
    )
  }
]

const legacyTokens =
  /(?<![\w-])(?:border-input|border-border|bg-card|bg-popover|text-popover-foreground|text-muted-foreground|text-foreground|border-ring|ring-ring|bg-accent|bg-primary|text-primary-foreground|border-status-danger|bg-disabled|text-disabled-foreground|text-link|rounded(?:-[trblse]{1,2})?-(?:md|sm))(?![\w-])/

describe.each(fields)('$name', ({ role, renderField }) => {
  it('uses the v2 field dimensions and focus treatment', () => {
    render(renderField(false))

    expect([...screen.getByRole(role).classList]).toEqual(expect.arrayContaining(fieldClasses))
  })

  it('uses the v2 danger border when invalid', () => {
    render(renderField(true))

    const field = screen.getByRole(role)
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(field.classList.contains('aria-invalid:border-v2-danger-fg')).toBe(true)
  })
})

it.each(['input.tsx', 'select.tsx', 'label.tsx', 'calendar.tsx'])('%s uses no legacy tokens or hex colours', (file) => {
  const source = readFileSync(resolve(__dirname, '..', file), 'utf8')

  expect(source).not.toMatch(legacyTokens)
  expect(source).not.toMatch(/#[\da-f]{3,8}\b/i)
})
