import { readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const SRC = join(__dirname, '..')
const SIGN_IN = 'components/sign-in'
const SCENE = `${SIGN_IN}/tower3d/TowerScene`
const PANE = `${SIGN_IN}/tower3d/TowerPane.tsx`

function sourceFiles(dir: string): string[] {
  return readdirSync(join(SRC, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.[cm]?[jt]sx?$/.test(path) ? [path] : []
  })
}

function references(file: string) {
  const source = ts.createSourceFile(file, readFileSync(join(SRC, file), 'utf8'), ts.ScriptTarget.Latest, true)
  const refs: { file: string; path: string; dynamic: boolean }[] = []
  function visit(node: ts.Node) {
    if (ts.isStringLiteralLike(node)) {
      const path = node.text.startsWith('.')
        ? posix.join(posix.dirname(file), node.text)
        : node.text.replace(/^@\//, '')
      const dynamic = ts.isCallExpression(node.parent) && node.parent.expression.kind === ts.SyntaxKind.ImportKeyword
      refs.push({ file, path, dynamic })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return refs
}

describe('Sign-in Three.js scope', () => {
  const refs = [...sourceFiles(SIGN_IN), 'pages/SignInPage.tsx'].flatMap(references)

  it('keeps Three.js, Fiber and Drei out of the page and all components except the scene', () => {
    const imports = refs.filter(({ path }) => /^(three|@react-three\/(fiber|drei))(\/|$)/.test(path))
    expect([...new Set(imports.map(({ file }) => file))]).toEqual([`${SCENE}.tsx`])
  })

  it('loads the scene only by dynamic import from TowerPane', () => {
    const imports = refs.filter(
      ({ file, path }) => !file.includes('/__tests__/') && path.replace(/\.[cm]?[jt]sx?$/, '') === SCENE
    )
    expect(imports.map(({ file, dynamic }) => ({ file, dynamic }))).toEqual([{ file: PANE, dynamic: true }])
  })
})
