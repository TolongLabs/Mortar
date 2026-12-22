/**
 * The app sets every line in Inter, with Geist Mono for codes, and the landing
 * alone uses Manrope. Newsreader and
 * any serif were removed in #396; this fails if one comes back in the page
 * shell, the stylesheet, a component or a public asset.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const FRONTEND = join(__dirname, '..', '..')

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' || name === 'node_modules' ? [] : files(path)
    return /\.(tsx?|css|html|svg|json)$/.test(name) ? [path] : []
  })
}

/** The family by name, the old token, a Tailwind serif class, or a bare `serif` (not `sans-serif`). */
const SERIF = /Newsreader|v2-serif|font-serif|(?<![-\w])serif\b|Georgia/

describe('typefaces', () => {
  it('loads Inter and Geist Mono and no Geist sans', () => {
    const html = readFileSync(join(FRONTEND, 'index.html'), 'utf8')
    const fontUrl = html.match(/https:\/\/fonts\.googleapis\.com\/css2\?[^"]+/)?.[0]
    expect(fontUrl).toContain('Inter')
    expect(fontUrl).toContain('Geist+Mono')
    expect(fontUrl).not.toMatch(/family=Geist(?!\+Mono)/)
  })

  it('loads and uses no serif anywhere in the frontend', () => {
    const sources = [join(FRONTEND, 'index.html'), ...files(join(FRONTEND, 'src')), ...files(join(FRONTEND, 'public'))]
    const offenders = sources.flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, index) => (SERIF.test(line) ? [`${relative(FRONTEND, file)}:${index + 1}`] : []))
    )
    expect(offenders).toEqual([])
  })
})
