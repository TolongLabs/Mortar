// Writes made-up booking documents for the upload tests (AC-B9).
// Usage: bun scripts/make-document-fixtures.mjs [outDir]
// Every name, IC number and amount is invented. Output is deterministic: the same
// script always writes the same bytes. Uses only Node built-ins, so no new dependency.
// The scanned pages draw glyph bitmaps from make-document-fixtures-font.mjs (Liberation Sans, OFL 1.1).
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'
import { GLYPHS } from './make-document-fixtures-font.mjs'

const DEFAULT_OUT = fileURLToPath(new URL('../server/src/documents/__tests__/fixtures', import.meta.url))

const TYPES = [
  'signed_spa',
  'letter_of_offer',
  'payslip',
  'epf_statement',
  'bank_statement',
  'ic_copy',
  'employment_letter',
  'tax_form',
  'loan_agreement_signed',
  'spa_appointment_letter'
]
const FORMATS = ['typed-pdf', 'scanned-pdf', 'jpg', 'png', 'docx']
const FILE_EXT = { 'typed-pdf': 'typed.pdf', 'scanned-pdf': 'scanned.pdf', jpg: 'jpg', png: 'png', docx: 'docx' }
const NUMBERS = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN']
const SAMPLE_NOTE = 'SAMPLE DOCUMENT - MADE-UP DATA ONLY'

// A4 at 300 dpi for the "scanned" and photo files. Glyph bitmaps come from make-document-fixtures-font.mjs.
const RASTER = { w: 2480, h: 3508, margin: 192, lineH: 100, baseline: 40 }

// BK-9009's papers in server/fixtures/whatsapp/: the four missing ones for the walk, and the two addDemoData seeds on file.
const WHATSAPP_OUT = fileURLToPath(new URL('../server/fixtures/whatsapp', import.meta.url))
const WHATSAPP_TYPES = ['payslip', 'epf_statement', 'employment_letter', 'tax_form', 'ic_copy', 'bank_statement']
const WHATSAPP_BUYER = { name: 'GIN TAN JIA YI', ic: '000000-00-9019', unit: 'A-09-06' }

const person = (i) => ({
  name: `DEMO BUYER ${NUMBERS[i]}`,
  ic: `000000-00-${9001 + i}`,
  unit: `A-${10 + i}-01`
})

// The offer letter is a demo prop: it belongs to story booking BK-9002, whose Crestline Bank
// application is still open (packages/core/src/fixtures/stories.ts), so an upload lands there.
const STORY_BUYER = { letter_of_offer: { name: 'MOHD HAFIZ BIN RAZAK', unit: 'B-08-05' } }

// The text of one document, line by line. Every line is at most 42 characters so the scanned
// pages never need to wrap, and the first lines carry the title that the reader looks for.
const docLines = (docType, { name, ic, unit }) => {
  switch (docType) {
    case 'signed_spa':
      return [
        'SALE AND PURCHASE AGREEMENT',
        `Buyer name: ${name}`,
        `IC No.: ${ic}`,
        `Unit No.: ${unit}`,
        'Purchase price: RM 450,000.00',
        'This agreement is duly signed by both',
        'parties on 3 March 2026.'
      ]
    case 'letter_of_offer':
      return [
        'LETTER OF OFFER',
        'This is an offer of financing.',
        'Bank: Crestline Bank',
        `Buyer name: ${name}`,
        `IC No.: ${ic}`,
        `Unit No.: ${unit}`,
        'Loan amount: RM 496,000.00',
        'Date: 17 September 2026'
      ]
    case 'payslip':
      return [
        'PAYSLIP',
        'Employer: Sample Employer Sdn Bhd',
        `Employee name: ${name}`,
        `IC No.: ${ic}`,
        'Month: March 2026',
        'Basic salary: RM 4,200.00',
        'Net pay: RM 3,900.00'
      ]
    case 'epf_statement':
      return [
        'EMPLOYEES PROVIDENT FUND STATEMENT',
        `Member name: ${name}`,
        `IC No.: ${ic}`,
        'Employer contribution: RM 504.00',
        'Employee contribution: RM 420.00',
        'Statement year: 2025'
      ]
    case 'bank_statement':
      return [
        'BANK STATEMENT',
        `Account holder: ${name}`,
        `IC No.: ${ic}`,
        'Account number: 5550 1234 90',
        'Period: 1 Feb 2026 to 28 Feb 2026',
        'Closing balance: RM 12,345.67'
      ]
    case 'ic_copy':
      return [
        'IDENTITY CARD COPY (MYKAD)',
        `Name: ${name}`,
        `IC No.: ${ic}`,
        'Address: 1 Sample Street, Demo Town',
        'Copy for made-up test use only.'
      ]
    case 'employment_letter':
      return [
        'EMPLOYMENT CONFIRMATION LETTER',
        'This letter confirms that the',
        'employee below works for Sample Employer',
        `Employee name: ${name}`,
        `IC No.: ${ic}`,
        'Position: Executive',
        'Date joined: 1 June 2019'
      ]
    case 'tax_form':
      return [
        'FORM BE - INCOME TAX RETURN',
        `Name: ${name}`,
        `IC No.: ${ic}`,
        'Total income: RM 54,000.00',
        'Tax reference: SG1234567890',
        'Year of assessment: 2025'
      ]
    case 'loan_agreement_signed':
      return [
        'LOAN AGREEMENT',
        'Loan agreement signed by the borrower',
        'and the bank on 15 April 2026.',
        'Bank: Sample Panel Bank Berhad',
        `Borrower: ${name}`,
        `IC No.: ${ic}`,
        `Unit No.: ${unit}`,
        'Loan amount: RM 360,000.00'
      ]
    case 'spa_appointment_letter':
      return [
        'APPOINTMENT LETTER',
        `Buyer name: ${name}`,
        `IC No.: ${ic}`,
        `Unit No.: ${unit}`,
        'Signing appointment: 20 March 2026',
        'Please come at 10.00 am.',
        'Please bring your original IC.'
      ]
    default:
      throw new Error(`unknown document type: ${docType}`)
  }
}

// ---- CRC-32, PNG, ZIP (for DOCX), PDF, baseline JPEG ----

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(buf) {
  let crc = 0xffffffff
  for (const b of buf) crc = CRC_TABLE[(crc ^ b) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

const latin1 = (s) => Buffer.from(s, 'latin1')

function encodePng(px, w, h) {
  const raw = Buffer.alloc((w + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = px[y * w + x]
  const chunk = (type, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([latin1(type), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(td))
    return Buffer.concat([len, td, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 0 // greyscale
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

// Stored (uncompressed) zip with a fixed timestamp, so the same files always give the same bytes.
function zip(files) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const f of files) {
    const name = latin1(f.name)
    const crc = crc32(f.data)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0)
    lh.writeUInt16LE(20, 4)
    lh.writeUInt16LE(0x21, 12) // 1980-01-01
    lh.writeUInt32LE(crc, 14)
    lh.writeUInt32LE(f.data.length, 18)
    lh.writeUInt32LE(f.data.length, 22)
    lh.writeUInt16LE(name.length, 26)
    locals.push(lh, name, f.data)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0)
    ch.writeUInt16LE(20, 4)
    ch.writeUInt16LE(20, 6)
    ch.writeUInt16LE(0x21, 14)
    ch.writeUInt32LE(crc, 16)
    ch.writeUInt32LE(f.data.length, 20)
    ch.writeUInt32LE(f.data.length, 24)
    ch.writeUInt16LE(name.length, 28)
    ch.writeUInt32LE(offset, 42)
    centrals.push(ch, name)
    offset += 30 + name.length + f.data.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, end])
}

function docxFile(lines) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  const paragraphs = lines.map((l) => `<w:p><w:r><w:t xml:space="preserve">${esc(l)}</w:t></w:r></w:p>`).join('')
  const xml = (body) => latin1(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`)
  return zip([
    {
      name: '[Content_Types].xml',
      data: xml(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '</Types>'
      )
    },
    {
      name: '_rels/.rels',
      data: xml(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
          '</Relationships>'
      )
    },
    {
      name: 'word/document.xml',
      data: xml(
        `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr/></w:body></w:document>`
      )
    }
  ])
}

// Objects are numbered from 1 in the order given. Each body is the text inside "N 0 obj ... endobj".
function assemblePdf(bodies) {
  const parts = [latin1('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')]
  let size = parts[0].length
  const offsets = []
  bodies.forEach((body, i) => {
    offsets.push(size)
    const part = Buffer.concat([latin1(`${i + 1} 0 obj\n`), body, latin1('\nendobj\n')])
    parts.push(part)
    size += part.length
  })
  const count = bodies.length + 1
  const table =
    `xref\n0 ${count}\n0000000000 65535 f \n` +
    offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${size}\n%%EOF\n`
  parts.push(latin1(table))
  return Buffer.concat(parts)
}

const pdfStream = (dict, data) =>
  Buffer.concat([latin1(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, latin1('\nendstream')])

const pdfEscape = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')

function typedPdf(lines) {
  const body = lines.map((l) => `(${pdfEscape(l)}) Tj`).join('\nT*\n')
  const content = latin1(`BT\n/F1 11 Tf\n14 TL\n60 740 Td\n${body}\nET`)
  return assemblePdf([
    latin1('<< /Type /Catalog /Pages 2 0 R >>'),
    latin1('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    latin1(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>'
    ),
    latin1('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'),
    pdfStream('', content)
  ])
}

function scannedPdf(lines) {
  const { w, h } = RASTER
  const image = deflateSync(Buffer.from(rasterize(lines)))
  return assemblePdf([
    latin1('<< /Type /Catalog /Pages 2 0 R >>'),
    latin1('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    latin1(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>'
    ),
    pdfStream(
      `/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`,
      image
    ),
    pdfStream('', latin1('q 595 0 0 842 0 0 cm /Im0 Do Q'))
  ])
}

// Draws the lines as black ink on white paper, one byte per pixel.
function rasterize(lines) {
  const { w, h, margin, lineH, baseline } = RASTER
  const px = new Uint8Array(w * h).fill(255)
  lines.forEach((line, row) => {
    const base = margin + row * lineH + baseline
    if (base + lineH > h - margin) throw new Error('too many lines for one page')
    let pen = margin
    for (const ch of line.toUpperCase()) {
      const glyph = GLYPHS[ch]
      if (!glyph) throw new Error(`no glyph for "${ch}"`)
      const bits = Buffer.from(glyph.px, 'base64')
      for (let gy = 0; gy < glyph.h; gy++)
        for (let gx = 0; gx < glyph.w; gx++) {
          const i = (base + glyph.top + gy) * w + pen + glyph.left + gx
          px[i] = Math.min(px[i], bits[gy * glyph.w + gx])
        }
      pen += glyph.adv
    }
    if (pen > w - margin) throw new Error(`line too long for one page: ${line}`)
  })
  return px
}

// ---- Baseline JPEG, greyscale, quality 85. Huffman tables are simple fixed-length codes ----

const ZIGZAG = []
for (let s = 0; s < 15; s++) {
  const cells = []
  for (let y = 0; y < 8; y++) {
    const x = s - y
    if (x >= 0 && x < 8) cells.push(y * 8 + x)
  }
  ZIGZAG.push(...(s % 2 === 0 ? cells.reverse() : cells))
}

const BASE_QUANT = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51,
  87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101,
  72, 92, 95, 98, 112, 100, 103, 99
]
const QUANT = BASE_QUANT.map((v) => Math.min(255, Math.max(1, Math.floor((v * 30 + 50) / 100))))

const COS = Array.from({ length: 8 }, (_, x) =>
  Array.from({ length: 8 }, (_, u) => Math.cos(((2 * x + 1) * u * Math.PI) / 16))
)
const scaleOf = (k) => (k === 0 ? Math.SQRT1_2 : 1)

function dct8x8(block) {
  const out = new Array(64)
  for (let v = 0; v < 8; v++)
    for (let u = 0; u < 8; u++) {
      let sum = 0
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) sum += block[y * 8 + x] * COS[x][u] * COS[y][v]
      out[v * 8 + u] = 0.25 * scaleOf(u) * scaleOf(v) * sum
    }
  return out
}

const bitSize = (v) => {
  let a = Math.abs(v)
  let n = 0
  while (a) {
    n++
    a >>= 1
  }
  return n
}

class BitWriter {
  bytes = []
  acc = 0
  n = 0
  put(code, len) {
    for (let i = len - 1; i >= 0; i--) {
      this.acc = (this.acc << 1) | ((code >> i) & 1)
      this.n++
      if (this.n === 8) {
        this.push(this.acc)
        this.acc = 0
        this.n = 0
      }
    }
  }
  push(b) {
    this.bytes.push(b)
    if (b === 0xff) this.bytes.push(0) // byte stuffing
  }
  putMagnitude(v, size) {
    if (size > 0) this.put(v < 0 ? (v - 1) & ((1 << size) - 1) : v, size)
  }
  finish() {
    while (this.n !== 0) this.put(1, 1)
    return this.bytes
  }
}

// Symbols 0-127 use 8-bit codes, 128-255 use 9-bit codes starting at 256 (see the DHT below).
const putAcSymbol = (bw, sym) => (sym < 128 ? bw.put(sym, 8) : bw.put(sym + 128, 9))

function jpegPhoto(lines) {
  const { w, h } = RASTER
  const px = rasterize(lines)
  const bw = new BitWriter()
  let prevDc = 0
  for (let by = 0; by < Math.ceil(h / 8); by++)
    for (let bx = 0; bx < Math.ceil(w / 8); bx++) {
      const block = new Array(64)
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++)
          block[y * 8 + x] = px[Math.min(h - 1, by * 8 + y) * w + Math.min(w - 1, bx * 8 + x)] - 128
      const coef = dct8x8(block).map((v, i) => Math.round(v / QUANT[i]))
      const zz = ZIGZAG.map((i) => coef[i])
      const diff = zz[0] - prevDc
      prevDc = zz[0]
      const size = bitSize(diff)
      bw.put(size, 4) // DC category, 4-bit code = category
      bw.putMagnitude(diff, size)
      let run = 0
      for (let k = 1; k < 64; k++) {
        const v = zz[k]
        if (v === 0) {
          run++
          continue
        }
        while (run >= 16) {
          putAcSymbol(bw, 0xf0)
          run -= 16
        }
        const s = bitSize(v)
        putAcSymbol(bw, (run << 4) | s)
        bw.putMagnitude(v, s)
        run = 0
      }
      if (run > 0) putAcSymbol(bw, 0x00) // end of block
    }
  const seg = (marker, payload) => [0xff, marker, (payload.length + 2) >> 8, (payload.length + 2) & 0xff, ...payload]
  const dcCounts = [0, 0, 0, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  const dcValues = Array.from({ length: 12 }, (_, i) => i)
  const acCounts = [0, 0, 0, 0, 0, 0, 0, 128, 128, 0, 0, 0, 0, 0, 0, 0]
  const acValues = Array.from({ length: 256 }, (_, i) => i)
  const quantZigzag = ZIGZAG.map((i) => QUANT[i])
  const bytes = [
    0xff,
    0xd8,
    ...seg(0xdb, [0, ...quantZigzag]),
    ...seg(0xc0, [8, h >> 8, h & 0xff, w >> 8, w & 0xff, 1, 1, 0x11, 0]),
    ...seg(0xc4, [0x00, ...dcCounts, ...dcValues]),
    ...seg(0xc4, [0x10, ...acCounts, ...acValues]),
    ...seg(0xda, [1, 1, 0x00, 0, 63, 0]),
    ...bw.finish(),
    0xff,
    0xd9
  ]
  return Buffer.from(bytes)
}

const MAKERS = {
  'typed-pdf': typedPdf,
  'scanned-pdf': scannedPdf,
  jpg: jpegPhoto,
  png: (lines) => encodePng(rasterize(lines), RASTER.w, RASTER.h),
  docx: docxFile
}

function main() {
  const outDir = path.resolve(process.argv[2] ?? DEFAULT_OUT)
  mkdirSync(outDir, { recursive: true })
  const manifest = []
  TYPES.forEach((docType, i) => {
    const who = { ...person(i), ...STORY_BUYER[docType] }
    const lines = [...docLines(docType, who), SAMPLE_NOTE]
    for (const format of FORMATS) {
      const file = `${docType}.${FILE_EXT[format]}`
      writeFileSync(path.join(outDir, file), MAKERS[format](lines))
      manifest.push({ file, docType, format, ic: who.ic, name: who.name })
    }
  })
  if (!process.argv[2]) {
    mkdirSync(WHATSAPP_OUT, { recursive: true })
    for (const docType of WHATSAPP_TYPES) {
      const lines = [...docLines(docType, WHATSAPP_BUYER), `Unit No.: ${WHATSAPP_BUYER.unit}`, SAMPLE_NOTE]
      writeFileSync(path.join(WHATSAPP_OUT, `${docType}.typed.pdf`), typedPdf(lines))
    }
  }
  writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`wrote ${manifest.length} made-up documents to ${outDir}`)
}

main()
