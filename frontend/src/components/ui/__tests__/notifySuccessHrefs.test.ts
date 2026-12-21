import { describe, expect, it } from 'vitest'

// The sources as text, so a new success notification cannot slip in without saying where it opens (#678).
const sources = import.meta.glob<string>(
  ['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**', '!/src/**/*.test.*', '!/src/components/ui/toastConfig.tsx'],
  {
    query: '?raw',
    import: 'default',
    eager: true
  }
)

/** The text between the parentheses of every `notify.success(` call in a file. */
function successCalls(source: string): string[] {
  const calls: string[] = []
  for (let at = source.indexOf('notify.success('); at !== -1; at = source.indexOf('notify.success(', at + 1)) {
    const start = at + 'notify.success('.length
    let depth = 1
    let quote = ''
    let i = start
    for (; i < source.length && depth > 0; i++) {
      const c = source[i]
      if (quote) {
        if (c === '\\') i++
        else if (c === quote) quote = ''
      } else if (c === "'" || c === '"' || c === '`') quote = c
      else if (c === '(') depth++
      else if (c === ')') depth--
    }
    calls.push(source.slice(start, i - 1))
  }
  return calls
}

describe('every success notification says where it opens (#678)', () => {
  const calls = Object.entries(sources).flatMap(([file, text]) => successCalls(text).map((call) => ({ file, call })))

  it('finds the callers', () => {
    expect(calls.length).toBeGreaterThan(30)
  })

  it('gives every caller an href, never a bare null', () => {
    const missing = calls.filter(({ call }) => !/\bhref:/.test(call) || /\bhref:\s*null\b/.test(call))
    expect(missing.map(({ file, call }) => `${file}: ${call.slice(0, 60)}`)).toEqual([])
  })
})
