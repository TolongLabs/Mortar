/**
 * Mortar sets every line in Inter, with Geist Mono for codes and Geist on the
 * public pages (docs/decisions/0035-body-text-in-inter.md). Newsreader and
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
