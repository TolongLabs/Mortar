import { describe, expect, it } from 'vitest'
import { ALLOWLIST, dataLabels, heavyWeights, findings, isBinary, isExempt } from './house-style'

const EM_DASH = String.fromCodePoint(0x2014)
const EN_DASH = String.fromCodePoint(0x2013)
const ROCKET = String.fromCodePoint(0x1f680)
const HEART = String.fromCodePoint(0x2764)
const VARIATION = String.fromCodePoint(0xfe0f)
const ARROW = String.fromCodePoint(0x2197)
const GUILLEMET = String.fromCodePoint(0x203a)
const FLAG_MY = String.fromCodePoint(0x1f1f2, 0x1f1fe)

describe('findings', () => {
  it('passes the copyright, registered and trademark signs', () => {
    expect(findings(String.fromCodePoint(0xa9, 0x20, 0xae, 0x20, 0x2122))).toEqual([])
  })

  it('passes a lone em dash as the empty-value glyph, and no other', () => {
    expect(findings(`row.name ?? '${EM_DASH}'`)).toEqual([])
    expect(findings(`<span>${EM_DASH}</span>`)).toEqual([])
    expect(findings(`Empty values: \`${EM_DASH}\`, never 0`)).toEqual([])
    expect(findings(`'a ${EM_DASH} b'`)).toEqual([{ rule: 'em dash', line: 1, column: 4 }])
    expect(findings(`'${EM_DASH} b'`)).toEqual([{ rule: 'em dash', line: 1, column: 2 }])
    expect(findings(`a ${EM_DASH}'`)).toEqual([{ rule: 'em dash', line: 1, column: 3 }])
  })

  it('finds an em dash and an emoji with line and column', () => {
    expect(findings(`one\ntwo ${EM_DASH} three\n${ROCKET} go`)).toEqual([
      { rule: 'em dash', line: 2, column: 5 },
      { rule: 'emoji', line: 3, column: 1 }
    ])
  })

  it('counts an emoji and its variation selector once, and a lone selector too', () => {
    expect(findings(`a ${HEART}${VARIATION} b`)).toEqual([{ rule: 'emoji', line: 1, column: 3 }])
    expect(findings(`a${VARIATION}`)).toEqual([{ rule: 'emoji', line: 1, column: 2 }])
  })

  it('counts columns in characters, past an astral emoji', () => {
    expect(findings(`${ROCKET}x${EM_DASH}`)).toEqual([
      { rule: 'emoji', line: 1, column: 1 },
      { rule: 'em dash', line: 1, column: 3 }
    ])
  })

  it('takes a pictographic arrow for an emoji', () => {
    expect(findings(`Sign in ${ARROW}`)).toEqual([{ rule: 'emoji', line: 1, column: 9 }])
  })

  it('catches regional-indicator flag emoji', () => {
    expect(findings(`a ${FLAG_MY} b`)).toEqual([{ rule: 'emoji', line: 1, column: 3 }])
  })

  it('lets an en dash, a guillemet, plain ASCII and a CRLF line through', () => {
    expect(findings(`1${EN_DASH}2 A ${GUILLEMET} B\r\n-- (c) <-> ok`)).toEqual([])
  })
})

describe('dataLabels', () => {
  const shown = 'frontend/src/pages/Page.tsx'

  it('finds a label in text the app or its model shows', () => {
    for (const label of [
      '<p>Sample data</p>',
      "'Simulated projects'",
      "label: 'Demo'",
      'Sample data, not real figures',
      '3,000 simulated bookings',
      'Demo only. Undo reverses it.',
      'delete shared demo data',
      '<Badge>Demo Data</Badge>',
      '<Badge>Sample</Badge>',
      '<Badge>\n  Simulated\n</Badge>',
      "'Use Sample'",
      '<p>\n  Read from sample\n  bookings\n</p>'
    ])
      expect(dataLabels(shown, label).length, label).toBeGreaterThan(0)
    expect(dataLabels('server/src/assistant/tools.ts', "x\n  'a sample booking'")).toEqual([
      { rule: 'data label', line: 2, column: 6 }
    ])
  })

  it('leaves the controls, comments, names in code, tests and docs alone', () => {
    for (const fine of [
      "'Fill An Example'",
      "'For example C'",
      '// Sample data on a demo booking',
      '/** Made-up\n * sample data */',
      'const { sample, demo } = demoData'
    ])
      expect(dataLabels(shown, fine), fine).toEqual([])
    const control = '<Button>Delete Demo Data</Button>'
    expect(dataLabels('frontend/src/components/settings/DemoDataCard.tsx', control)).toEqual([])
    expect(dataLabels(shown, control)).toHaveLength(1)
    expect(dataLabels('frontend/src/pages/__tests__/Page.test.tsx', 'Sample data')).toEqual([])
    expect(dataLabels('docs/PRD.md', 'Sample data')).toEqual([])
  })
})

describe('heavyWeights', () => {
  const page = 'frontend/src/pages/Page.tsx'

  it('finds a weight above Medium in a class, a style or a stylesheet', () => {
    for (const heavy of [
      '"font-semibold"',
      '"sm:font-bold"',
      '"font-[650]"',
      "fontWeight: 'bold'",
      'fontWeight: 600',
      'fontWeight: on ? 600 : 400',
      '<text fontWeight={600}>',
      '<Label fontWeight="bold" />',
      "context.font = '600 14px Inter'",
      'font: bold 14px Inter;'
    ])
      expect(heavyWeights(page, heavy), heavy).toHaveLength(1)
    expect(heavyWeights('frontend/src/page.css', 'a {\n  font-weight: 700;\n}')).toMatchObject([{ line: 2, column: 3 }])
  })

  it('keeps Bold for the wordmark, and leaves the landing page and spreadsheet alone', () => {
    expect(heavyWeights(page, '"text-[17px] font-bold leading-[22px]"')).toEqual([])
    expect(heavyWeights(page, '"text-[17px] font-semibold leading-[22px]"')).toHaveLength(1)
    expect(heavyWeights(page, '"font-medium" fontWeight: 500')).toEqual([])
    expect(heavyWeights('frontend/src/page.css', 'font-weight: 100 900;')).toEqual([])
    expect(heavyWeights('frontend/src/components/landing/landing.css', 'font-weight: 700')).toEqual([])
    expect(heavyWeights('frontend/src/components/bookings/closedExport.ts', "fontWeight: 'bold'")).toEqual([])
  })
})

describe('isExempt', () => {
  it('exempts skills, graph output, bun.lock, verbatim source docs and demo deck renders', () => {
    expect(isExempt('graphify-out/GRAPH_REPORT.md')).toBe(true)
    expect(isExempt('.agents/skills/animate/SKILL.md')).toBe(true)
    expect(isExempt('.claude/skills/impeccable/scripts/x.mjs')).toBe(true)
    expect(isExempt('bun.lock')).toBe(true)
    expect(isExempt('agent/src/app.ts')).toBe(true)
    expect(isExempt('docs/agents/notes.md')).toBe(false)
    expect(isExempt('docs/research/source/interview.md')).toBe(true)
    expect(isExempt('docs/demo/mortar-pitch-deck.html')).toBe(true)
    expect(isExempt('docs/demo/mortar-pitch-deck.pdf')).toBe(true)
    expect(isExempt('docs/demo/slides/render.HTML')).toBe(true)
  })

  it('holds demo markdown, agent docs, product code and scripts to the rule', () => {
    expect(isExempt('docs/demo/pitch-script.md')).toBe(false)
    expect(isExempt('docs/PRD.md')).toBe(false)
    expect(isExempt('.claude/agents/impeccable-documenter.md')).toBe(false)
    expect(isExempt('frontend/src/App.tsx')).toBe(false)
    expect(isExempt('scripts/house-style.ts')).toBe(false)
  })

  it('reads a Windows path the same way', () => {
    expect(isExempt('.agents\\skills\\animate\\SKILL.md')).toBe(true)
    expect(isExempt('docs\\research\\source\\problem-statement.md')).toBe(true)
  })

  it('keeps the allowlist empty', () => {
    expect(ALLOWLIST).toEqual([])
  })
})

describe('isBinary', () => {
  it('treats buffers with a NUL byte in the first 8000 bytes as binary', () => {
    expect(isBinary(new Uint8Array([0x25, 0x50, 0x00, 0x46]))).toBe(true)
    expect(isBinary(Buffer.from('plain utf8 text\n'))).toBe(false)
  })
})
