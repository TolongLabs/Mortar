/**
 * #210: a phone camera can name a file with no extension (IMG_0001). The server decides the type from
 * the file's first bytes, so a name with no extension is accepted, and a non-document still gets the
 * refusal. Real test database, same harness as upload.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { MIME, PNG_1X1, makePdf } from './files'
import { PROFILES as P, TEST_DATABASE_URL, cleanup, makeEnv, reset, type Env } from './harness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('POST /api/documents with a file name that has no extension (#210)', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
  })

  test.each([
    ['PDF', 'IMG_0001', () => makePdf(['PAYSLIP']), MIME.pdf],
    ['PNG', 'IMG_0002', () => PNG_1X1, MIME.png]
  ])('an extensionless %s is accepted and answered 201 with its name kept', async (_kind, name, bytes, type) => {
    const res = await env.upload(P.nurul, name, bytes(), type)
    expect(res.status).toBe(201)
    const body = (await res.json()) as { document: { fileName: string }; result: { outcome: string } }
    expect(body.document.fileName).toBe(name)
    expect(['auto', 'proposal', 'no_match', 'linked']).toContain(body.result.outcome)
  })

  test('an extensionless non-document is still refused with the plain 415 message', async () => {
    const res = await env.upload(
      P.nurul,
      'IMG_0003',
      new TextEncoder().encode('not a document at all'),
      'application/octet-stream'
    )
    expect(res.status).toBe(415)
    const body = (await res.json()) as { error: string }
    expect(body.error.length).toBeGreaterThan(10)
  })
})
