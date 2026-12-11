import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Checkbox } from '../checkbox'
import checkboxSource from '../checkbox.tsx?raw'
import radioGroupSource from '../radio-group.tsx?raw'

it('uses the v2 primary background for a checked checkbox', () => {
  render(<Checkbox checked aria-label="Select booking" />)

  const checkbox = screen.getByRole('checkbox', { name: 'Select booking', checked: true })
  expect(checkbox.classList.contains('data-[state=checked]:bg-v2-primary')).toBe(true)
})

const v1Tokens =
  /(?<![\w-])(?:bg-muted|text-muted-foreground|text-foreground|bg-background|border-input|bg-card|bg-primary|text-primary-foreground|ring-ring|ring-offset-background|rounded-md|rounded-sm|shadow-sm)(?![\w-])/

it.each([
  ['checkbox.tsx', checkboxSource],
  ['radio-group.tsx', radioGroupSource]
])('%s uses no v1 tokens', (_, source) => {
  expect(source).not.toMatch(v1Tokens)
})
