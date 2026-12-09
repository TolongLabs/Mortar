import { describe, expect, test } from 'bun:test'
import { dropEmptyBlocks } from '../dwg'

const sec = (name: string, body: string[]) => ['0', 'SECTION', '2', name, ...body, '0', 'ENDSEC']
const dxf = (...parts: string[][]) => [...parts.flat(), '0', 'EOF', ''].join('\n')
const entities = sec('ENTITIES', ['0', 'LINE', '8', 'M-WALL'])
const header = sec('HEADER', ['9', '$INSUNITS', '70', '4'])
const emptyBlocks = sec('BLOCKS', ['0', 'BLOCK', '8', '0', '2', '*Model_Space', '0', 'ENDBLK'])

describe('dropEmptyBlocks', () => {
  test('a BLOCKS section with no real block is removed and the rest is kept', () => {
    const out = dropEmptyBlocks(dxf(header, sec('BLOCKS', ['0', 'ENDBLK']), entities))
    expect(out).toBe(dxf(header, entities))
  })

  test('a BLOCKS section with a real 0/BLOCK entry is kept', () => {
    const text = dxf(header, emptyBlocks, entities)
    expect(dropEmptyBlocks(text)).toBe(text)
  })

  test('BLOCKS as the first section: nothing before it is duplicated or lost', () => {
    const out = dropEmptyBlocks(dxf(sec('BLOCKS', ['0', 'ENDBLK']), entities))
    expect(out).toBe(dxf(entities))
  })

  test('a BLOCKS section with nothing in it is removed and the next section is kept', () => {
    const out = dropEmptyBlocks(dxf(header, sec('BLOCKS', []), entities))
    expect(out).toBe(dxf(header, entities))
  })

  test('a file with no BLOCKS section is returned unchanged', () => {
    const text = dxf(header, entities)
    expect(dropEmptyBlocks(text)).toBe(text)
  })
})
