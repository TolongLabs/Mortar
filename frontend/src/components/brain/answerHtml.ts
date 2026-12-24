/**
 * An answer's blocks as HTML for the clipboard, so a table, a list or a heading survives a paste into Word, Outlook or
 * Excel. Every character of the text is escaped: the only markup is what is written here.
 */
import { boxWord, parseAnswer, runsOf, type List, type Span } from './parseAnswer'

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char]!)

/** A pasted table has no lines of its own. */
const CELL = 'style="border:1px solid;padding:4px 8px;text-align:left;vertical-align:top"'

export function answerHtml(source: string, partial = false): string {
  const inline = (span: Span) =>
    runsOf(span, source, partial)
      .map((run) => (run.bold ? `<strong>${escapeHtml(run.text)}</strong>` : escapeHtml(run.text)))
      .join('')
  const list = ({ kind, start, items }: List): string => {
    const open = kind === 'ol' && start !== 1 ? `<ol start="${start}">` : `<${kind}>`
    const rows = items.map((item) => {
      const box = item.done === null ? '' : `${boxWord(item.done)}: `
      return `<li>${box}${item.lines.map(inline).join(' ')}${item.sub.map(list).join('')}</li>`
    })
    return `${open}${rows.join('')}</${kind}>`
  }
  const row = (tag: 'th' | 'td', cells: Span[]) =>
    `<tr>${cells.map((cell) => `<${tag} ${CELL}>${inline(cell)}</${tag}>`).join('')}</tr>`

  return parseAnswer(source, partial)
    .map((block) => {
      if (block.kind === 'h') return `<h3>${inline(block.text)}</h3>`
      if (block.kind === 'p') return `<p>${block.lines.map(inline).join('<br>')}</p>`
      if (block.kind === 'quote') return `<blockquote>${block.lines.map(inline).join('<br>')}</blockquote>`
      if (block.kind === 'table')
        return (
          `<table style="border-collapse:collapse"><thead>${row('th', block.head)}</thead>` +
          `<tbody>${block.rows.map((r) => row('td', r.cells)).join('')}</tbody></table>`
        )
      return list(block)
    })
    .join('')
}

/** Both kinds at once, so a paste takes the richest one it can hold. A browser without `ClipboardItem` gets the text. */
export function copyRich(text: string, html: string): Promise<void> {
  if (typeof ClipboardItem === 'undefined') return navigator.clipboard.writeText(text)
  return navigator.clipboard.write([
    new ClipboardItem({
      'text/plain': new Blob([text], { type: 'text/plain' }),
      'text/html': new Blob([html], { type: 'text/html' })
    })
  ])
}
