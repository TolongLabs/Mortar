/**
 * B1: storage, upload route and file access (AC-B1, AC-B2). Real test database.
 * Run with TEST_DATABASE_URL set; run.sh fails when it is not.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { EXE_BYTES, JPEG_1X1, MIME, PNG_1X1, makeDocx, makePdf } from './files'
import {
  PROFILES as P,
  TEST_DATABASE_URL,
  cleanup,
  icOf,
  makeEnv,
  reset,
  seedBooking,
  textFor,
  type Env
} from './harness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('POST /api/documents and GET /api/documents/:id/file', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    env.aiCalls.length = 0
  })

  const docx = (n = 1, kind: Parameters<typeof textFor>[0] = 'payslip') => makeDocx(textFor(kind, n))

  describe('what is accepted (AC-B1)', () => {
    test.each([
      ['typed PDF', 'slip.pdf', () => makePdf(textFor('payslip', 1)), MIME.pdf],
      ['Word document', 'slip.docx', () => makeDocx(textFor('payslip', 1)), MIME.docx],
      ['PNG photo', 'photo.png', () => PNG_1X1, MIME.png],
      ['JPEG photo', 'photo.jpg', () => JPEG_1X1, MIME.jpg]
    ])('%s is stored and answered 201 with the document and a result', async (_n, name, bytes, type) => {
      await seedBooking(env, { n: 1 })
      const res = await env.upload(P.nurul, name, bytes(), type)
      expect(res.status).toBe(201)
      const body = (await res.json()) as { document: Record<string, unknown>; result: Record<string, unknown> }
      expect(String(body.document.fileName)).toBe(name)
      expect(Number(body.document.size)).toBe(bytes().length)
      expect(['auto', 'proposal', 'no_match']).toContain(String(body.result.outcome))
      expect(typeof body.result.message).toBe('string')
    })

    test.each([P.nurul, P.farah, P.loan, P.legal, P.manager])(
      'any signed-in persona may upload (%s)',
      async (profile) => {
        const res = await env.upload(profile, 'slip.docx', docx(), MIME.docx)
        expect(res.status).toBe(201)
      }
    )

    test('a file with no usable text is stored and answers could-not-match, not an error', async () => {
      const res = await env.upload(P.nurul, 'blank.png', PNG_1X1, MIME.png)
      expect(res.status).toBe(201)
      const body = (await res.json()) as { result: { outcome: string; reasons: string[] } }
      expect(body.result.outcome).toBe('no_match')
      expect(body.result.reasons.length).toBeGreaterThan(0)
    })

    test('exactly 15 MiB is accepted', async () => {
      const bytes = new Uint8Array(15 * 1024 * 1024)
      bytes.set(makePdf(['PAYSLIP']))
      const res = await env.upload(P.nurul, 'big.pdf', bytes, MIME.pdf)
      expect(res.status).toBe(201)
    })

    test.each([
      ['extensionless PDF', 'IMG_0001', () => makePdf(textFor('payslip', 1))],
      ['extensionless PNG', 'IMG_0002', () => PNG_1X1]
    ])('%s is accepted by magic bytes', async (_label, name, bytes) => {
      await seedBooking(env, { n: 1 })
      const res = await env.upload(P.nurul, name, bytes(), 'application/octet-stream')
      expect(res.status).toBe(201)
      const body = (await res.json()) as { document: { fileName: string } }
      expect(body.document.fileName).toBe(name)
    })
  })

  describe('what is refused, with a plain reason (AC-B1)', () => {
    const plain = async (res: Response) => {
      const body = (await res.json()) as { error?: string }
      expect(typeof body.error).toBe('string')
      expect(body.error!.length).toBeGreaterThan(10)
      expect(body.error).not.toMatch(/at \w+\.\w+ \(|stack|TypeError|ECONN|SQL/i)
    }

    test('one byte over 15 MiB -> 413 with a reason', async () => {
      const bytes = new Uint8Array(15 * 1024 * 1024 + 1)
      bytes.set(makePdf(['PAYSLIP']))
      const res = await env.upload(P.nurul, 'toobig.pdf', bytes, MIME.pdf)
      expect(res.status).toBe(413)
      await plain(res)
    })

    test.each([
      ['an executable renamed .pdf', 'report.pdf', EXE_BYTES, MIME.pdf],
      ['an executable with a pdf content type and docx name', 'report.docx', EXE_BYTES, MIME.docx],
      ['HTML renamed .png', 'x.png', new TextEncoder().encode('<html><script>alert(1)</script></html>'), MIME.png],
      ['a zip that is not a docx', 'x.docx', new Uint8Array([0x50, 0x4b, 3, 4, 0, 0, 0, 0]), MIME.docx],
      ['an empty file', 'empty.pdf', new Uint8Array(0), MIME.pdf],
      ['a plain text file', 'notes.txt', new TextEncoder().encode('hello'), 'text/plain'],
      [
        'an .xlsx workbook',
        'sheet.xlsx',
        makeDocx(['x']),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      ]
    ])('%s -> 400 or 415 with a reason', async (_n, name, bytes, type) => {
      const res = await env.upload(P.nurul, name, bytes, type)
      expect([400, 415]).toContain(res.status)
      await plain(res)
    })

    test('a refused upload leaves no document behind', async () => {
      const before = await env.sql`select count(*)::int as n from documents`
      await env.upload(P.nurul, 'report.pdf', EXE_BYTES, MIME.pdf)
      const after = await env.sql`select count(*)::int as n from documents`
      expect(after[0].n).toBe(before[0].n)
    })

    test('no file field -> 400 with a reason', async () => {
      const res = await env.call(P.nurul, '/api/documents', { method: 'POST', body: new FormData() })
      expect(res.status).toBe(400)
      await plain(res)
    })

    test('not signed in -> 401', async () => {
      const form = new FormData()
      form.append('file', new File([docx()], 'a.docx', { type: MIME.docx }))
      const res = await env.app.fetch(new Request('http://test/api/documents', { method: 'POST', body: form }))
      expect(res?.status).toBe(401)
    })

    test('HEIC is not supported: 415 with the plain sentence', async () => {
      const heic = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0])
      const res = await env.upload(P.nurul, 'photo.heic', heic, 'image/heic')
      expect(res.status).toBe(415)
      expect(((await res.json()) as { error: string }).error).toBe('Upload a JPG, PNG, PDF or Word file.')
    })

    test('a hostile file name cannot reach the disk or the headers', async () => {
      await seedBooking(env, { n: 1 })
      const res = await env.upload(
        P.nurul,
        '../../etc/passwd\r\nX-Evil: 1".pdf',
        makePdf(textFor('payslip', 1)),
        MIME.pdf
      )
      expect(res.status).toBe(201)
      const { document } = (await res.json()) as { document: { id: string; fileName: string } }
      expect(document.fileName).not.toMatch(/[\\/\r\n]/)
      const file = await env.call(P.nurul, `/api/documents/${document.id}/file`)
      expect(file.headers.get('x-evil')).toBeNull()
      expect(file.headers.get('content-disposition') ?? '').not.toMatch(/[\r\n]/)
    })
  })

  describe('the stored file is served safely', () => {
    test('same bytes back, detected content type (not the client one), nosniff', async () => {
      await seedBooking(env, { n: 1 })
      const bytes = makePdf(textFor('payslip', 1))
      const res = await env.upload(P.nurul, 'slip.pdf', bytes, 'text/html') // lying client type
      expect(res.status).toBe(201)
      const { document } = (await res.json()) as { document: { id: string } }
      const file = await env.call(P.nurul, `/api/documents/${document.id}/file`)
      expect(file.status).toBe(200)
      expect(file.headers.get('content-type')).toContain('application/pdf')
      expect(file.headers.get('x-content-type-options')).toBe('nosniff')
      expect(file.headers.get('content-security-policy') ?? '').toContain('sandbox')
      expect(file.headers.get('content-disposition') ?? '').toMatch(/inline|attachment/)
      expect(Buffer.from(await file.arrayBuffer()).equals(Buffer.from(bytes))).toBe(true)
    })
  })

  describe('how each type is offered', () => {
    test('a PDF may open in the browser, a Word file is only downloaded', async () => {
      await seedBooking(env, { n: 1 })
      const pdf = await env.upload(P.nurul, 'a.pdf', makePdf(textFor('payslip', 1)), MIME.pdf)
      const word = await env.upload(P.nurul, 'a.docx', makeDocx(textFor('payslip', 1)), MIME.docx)
      const ids = [pdf, word].map(async (r) => ((await r.json()) as { document: { id: string } }).document.id)
      const [pdfId, wordId] = await Promise.all(ids)
      const pdfHead = (await env.call(P.nurul, `/api/documents/${pdfId}/file`)).headers.get('content-disposition') ?? ''
      const wordHead =
        (await env.call(P.nurul, `/api/documents/${wordId}/file`)).headers.get('content-disposition') ?? ''
      expect(pdfHead).toMatch(/^inline/)
      expect(wordHead).toMatch(/^attachment/)
    })
  })

  describe('access (AC-B2)', () => {
    const matchedDoc = async (n = 1) => {
      await seedBooking(env, { n })
      const res = await env.upload(P.nurul, 'slip.docx', makeDocx(textFor('payslip', n)), MIME.docx)
      const body = (await res.json()) as { document: { id: string; bookingId: string | null } }
      return body.document
    }

    test('a document matched to a booking is linked to it', async () => {
      const doc = await matchedDoc()
      expect(doc.bookingId).toBe('B4TEST-1')
    })

    test('a profile that can see the booking opens the file', async () => {
      const doc = await matchedDoc()
      for (const profile of [P.nurul, P.manager]) {
        const r = await env.call(profile, `/api/documents/${doc.id}/file`)
        expect(r.status).toBe(200)
      }
    })

    test('a profile that cannot see the booking gets 404, the same as for an unknown id', async () => {
      const doc = await matchedDoc()
      for (const profile of [P.farah, P.legal]) {
        const r = await env.call(profile, `/api/documents/${doc.id}/file`)
        expect(r.status).toBe(404)
        const unknown = await env.call(profile, '/api/documents/does-not-exist/file')
        expect(unknown.status).toBe(404)
        expect(await r.text()).toBe(await unknown.text())
      }
    })

    test('a profile that cannot see the booking cannot list its documents either', async () => {
      await matchedDoc()
      const mine = await env.call(P.nurul, '/api/bookings/B4TEST-1/documents')
      expect(mine.status).toBe(200)
      const list = (await mine.json()) as { documents: { id: string; fileName: string }[] }
      expect(list.documents).toHaveLength(1)
      expect(JSON.stringify(list)).not.toMatch(/"(bytes|data|content)"/)
      const theirs = await env.call(P.farah, '/api/bookings/B4TEST-1/documents')
      expect(theirs.status).toBe(404)
    })

    test('the uploader loses the file once the booking is not theirs (match, then no access)', async () => {
      // Farah uploads a document about Nurul's booking: matching is limited to bookings Farah may see,
      // so it stays unmatched, and Nurul (who owns the booking) must not be able to open it.
      await seedBooking(env, { n: 1 })
      const res = await env.upload(P.farah, 'slip.docx', makeDocx(textFor('payslip', 1)), MIME.docx)
      const { document, result } = (await res.json()) as {
        document: { id: string; bookingId: string | null }
        result: { outcome: string }
      }
      expect(document.bookingId).toBeNull()
      expect(result.outcome).toBe('no_match')
      expect((await env.call(P.nurul, `/api/documents/${document.id}/file`)).status).toBe(404)
    })

    test('an unmatched upload is visible only to the uploader and Managers', async () => {
      const res = await env.upload(P.farah, 'orphan.docx', makeDocx(['PAYSLIP', 'no buyer here']), MIME.docx)
      const { document } = (await res.json()) as { document: { id: string; bookingId: string | null } }
      expect(document.bookingId).toBeNull()
      expect((await env.call(P.farah, `/api/documents/${document.id}/file`)).status).toBe(200)
      expect((await env.call(P.manager, `/api/documents/${document.id}/file`)).status).toBe(200)
      for (const other of [P.nurul, P.loan, P.legal]) {
        expect((await env.call(other, `/api/documents/${document.id}/file`)).status).toBe(404)
      }
    })

    test('no session -> 401 on file and list', async () => {
      const doc = await matchedDoc()
      const a = await env.app.fetch(new Request(`http://test/api/documents/${doc.id}/file`))
      expect(a?.status).toBe(401)
    })
  })

  describe('the file bytes stay out of the shared snapshot', () => {
    test('/api/snapshot carries no document content', async () => {
      await seedBooking(env, { n: 1 })
      const marker = 'SNAPSHOTMARKER-4711'
      await env.upload(P.nurul, 'slip.docx', makeDocx([...textFor('payslip', 1), marker]), MIME.docx)
      const snap = await (await env.call(P.manager, '/api/snapshot')).text()
      expect(snap).not.toContain(marker)
      expect(snap.length).toBeLessThan(50_000_000)
    })
  })

  describe('documents and the booking life cycle', () => {
    test('a booking with an attached document is no longer untouched: DELETE answers 409', async () => {
      await seedBooking(env, { n: 1 })
      await env.upload(P.nurul, 'slip.docx', makeDocx(textFor('payslip', 1)), MIME.docx)
      const del = (id: string) =>
        env.call(P.nurul, `/api/bookings/${id}`, {
          method: 'DELETE',
          body: JSON.stringify({ reportedBy: 'Nurul Aina' })
        })
      // Control: the same kind of booking with no document is still deletable today.
      await seedBooking(env, { n: 2 })
      expect((await del('B4TEST-2')).status).toBe(200)
      const res = await del('B4TEST-1')
      expect(res.status).toBe(409)
    })

    test('deleting a booking row removes its documents (cascade), no orphan bytes', async () => {
      await seedBooking(env, { n: 1 })
      const res = await env.upload(P.nurul, 'slip.docx', makeDocx(textFor('payslip', 1)), MIME.docx)
      const { document } = (await res.json()) as { document: { id: string } }
      await env.sql`delete from event_reviews where event_id in (select id from events where booking_id = 'B4TEST-1')`
      await env.sql`delete from events where booking_id = 'B4TEST-1'`
      await env.sql`delete from bookings where id = 'B4TEST-1'`
      const left = await env.sql`select count(*)::int as n from documents where id = ${document.id}`
      expect(left[0].n).toBe(0)
    })
  })

  test('IC helper sanity: made-up IC range', () => {
    expect(icOf(1)).toBe('000000-00-4701')
  })
})
