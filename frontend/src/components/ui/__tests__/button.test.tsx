import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRef } from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Button, buttonVariants } from '../button'

const variants = [
  ['default', 'bg-v2-primary'],
  ['primary', 'bg-v2-primary'],
  ['accent', 'bg-v2-accent'],
  ['secondary', 'border-v2-strong'],
  ['outline', 'border-v2-strong'],
  ['ghost', 'text-v2-text'],
  ['destructive', 'text-v2-danger-fg'],
  ['bare', 'text-v2-text'],
  ['raised', 'shadow-v2-raised'],
  ['chip', 'border-v2-hairline'],
  ['segment', 'text-v2-text-secondary']
] as const

describe('Button', () => {
  it.each(variants)('renders the %s style with the shared focus outline', (variant, style) => {
    render(<Button variant={variant}>Action</Button>)

    const classes = [...screen.getByRole('button', { name: 'Action' }).classList]
    expect(classes).toContain(style)
    expect(classes).toContain('focus-visible:outline-2')
    // outline-none sets the outline style to none; without outline-solid the ring never draws.
    expect(classes).toContain('focus-visible:outline-solid')
    expect(classes).toContain('focus-visible:outline-offset-2')
    expect(classes).toContain('focus-visible:outline-v2-focus')

    if (variant === 'bare') {
      expect(classes.some((className) => className.startsWith('bg-'))).toBe(false)
    }
  })

  it('defaults chips to small and accepts an explicit size', () => {
    render(<Button variant="chip">Open</Button>)

    expect([...screen.getByRole('button', { name: 'Open' }).classList]).toContain('h-8')
    expect(buttonVariants({ variant: 'chip' }).split(' ')).toContain('px-3')
    expect(buttonVariants({ variant: 'chip', size: 'default' }).split(' ')).toContain('h-9')
  })

  it.each(['default', 'sm', 'lg', 'icon', 'icon-sm'] as const)(
    'fills a ghost button with words, and only then, for size %s',
    (size) => {
      const classes = buttonVariants({ variant: 'ghost', size }).split(' ')
      const words = !size.startsWith('icon')

      expect(classes.filter((className) => className.startsWith('bg-'))).toEqual(words ? ['bg-v2-text/6'] : [])
      expect(classes).toContain(words ? 'hover:bg-v2-text/10' : 'hover:bg-v2-hover')
    }
  )

  it('keeps the label accessible and disables the button while loading', () => {
    render(<Button loading>Save</Button>)

    const button = screen.getByRole('button', { name: 'Save' })
    const spinner = button.firstElementChild

    expect(button).toHaveProperty('disabled', true)
    expect(button.getAttribute('aria-busy')).toBe('true')
    expect(button.textContent).toBe('Save')
    expect(spinner?.tagName).toBe('svg')
    expect(spinner?.classList.contains('motion-safe:animate-spin')).toBe(true)
    expect(spinner?.getAttribute('aria-hidden')).toBe('true')
  })

  it('forwards the ref and leaves the slotted child unchanged when loading', () => {
    const ref = createRef<HTMLButtonElement>()
    render(
      <Button asChild loading ref={ref}>
        <button type="button">Continue</button>
      </Button>
    )

    const button = screen.getByRole('button', { name: 'Continue' })

    expect(ref.current).toBe(button)
    expect(button).toHaveProperty('disabled', false)
    expect(button.hasAttribute('aria-busy')).toBe(false)
    expect(button.firstElementChild).toBeNull()
  })

  it('uses v2 tokens in the source', () => {
    const source = readFileSync(resolve(__dirname, '..', 'button.tsx'), 'utf8')
    const legacyTokens =
      /(?<![\w-])(?:bg-primary|text-primary-foreground|bg-destructive|border-input|bg-card|bg-accent|text-foreground|disabled:bg-disabled|text-link|rounded-md)(?![\w-])/

    expect(source).not.toMatch(legacyTokens)
    expect(source).not.toMatch(/#[\da-f]{3,8}\b/i)
  })
})
