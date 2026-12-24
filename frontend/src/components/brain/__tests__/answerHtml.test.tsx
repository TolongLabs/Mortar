import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AnswerActions } from '../AnswerActions'
import { answerHtml } from '../answerHtml'

const SOURCE = [
  '## Plan',
  '- [ ] **One**\n  1. Two',
  '> Said',
  '3. Three',
  '| A | B |\n|---|---|\n| 1 | 2 |',
  'First\nSecond'
].join('\n\n')

const parsed = (html: string) => new DOMParser().parseFromString(html, 'text/html').body

describe('answerHtml', () => {
  it('writes each shape as its own element', () => {
    const body = parsed(answerHtml(SOURCE))
    expect([...body.children].map((el) => el.tagName)).toEqual(['H3', 'UL', 'BLOCKQUOTE', 'OL', 'TABLE', 'P'])
    expect(body.querySelector('ul > li > strong')!.textContent).toBe('One')
    expect(body.querySelector('ul > li > ol > li')!.textContent).toBe('Two')
    expect(body.querySelector('ol[start="3"]')).not.toBeNull()
    expect(body.querySelectorAll('thead th')).toHaveLength(2)
    expect(body.querySelectorAll('tbody td')).toHaveLength(2)
    expect(body.querySelector('td')!.getAttribute('style')).toContain('border')
    expect(body.querySelector('p br')).not.toBeNull()
  })

  it.each(['<img src=x onerror="alert(1)">', '<script>alert(1)</script>', `a & "b" 'c' &amp;`])(
    'escapes %s wherever it stands',
    (markup) => {
      const source = `# ${markup}\n\n${markup}\n\n> ${markup}\n\n- **${markup}**\n\n| ${markup} |\n|---|\n| ${markup} |`
      const body = parsed(answerHtml(source))
      expect(body.querySelectorAll('img, script')).toHaveLength(0)
      for (const tag of ['h3', 'p', 'blockquote', 'li', 'th', 'td'])
        expect(body.querySelector(tag)!.textContent).toBe(markup)
    }
  )

  it('holds back half a marker of an answer that stopped', () => {
    expect(answerHtml('Still **four', true)).toBe('<p>Still <strong>four</strong></p>')
  })
})

/** jsdom's Blob has no `text()`. */
const read = (blob: Blob) =>
  new Promise((done) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result)
    reader.readAsText(blob)
  })

describe('copy under an answer', () => {
  afterEach(() => vi.unstubAllGlobals())

  const copy = async () => {
    const write = vi.fn((items: Record<string, Blob>[]) => Promise.resolve(void items))
    const writeText = vi.fn(() => Promise.resolve())
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write, writeText } })
    render(<AnswerActions text="Plan" source="## Plan" onCopied={() => {}} notes={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    await screen.findByRole('button', { name: 'Copied' })
    return { write, writeText }
  }

  it('writes rich text and plain text together', async () => {
    vi.stubGlobal(
      'ClipboardItem',
      class {
        constructor(types: Record<string, Blob>) {
          return types
        }
      }
    )
    const { write } = await copy()
    const item = write.mock.calls[0]![0][0]!
    expect(await read(item['text/html']!)).toBe('<h3>Plan</h3>')
    expect(await read(item['text/plain']!)).toBe('Plan')
  })

  it('writes the plain text where there is no ClipboardItem', async () => {
    vi.stubGlobal('ClipboardItem', undefined)
    const { writeText } = await copy()
    expect(writeText).toHaveBeenCalledWith('Plan')
  })
})
