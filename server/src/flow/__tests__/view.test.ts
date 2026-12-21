/** GET /flow: the one card, only the actions this person may take, the last three real things, and no personal data anywhere. */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import {
  P,
  TEST_DATABASE_URL,
  base,
  bookingWithOffers,
  cleanup,
  filePapers,
  giveAccess,
  icOf,
  makeEnv,
  nameOf,
  reset,
  sayYes,
  seedBooking,
  send,
  saveDetails,
  approveSpa,
  keyIt,
  readyIt,
  tick,
  DETAILS,
  view,
  wipeFlow,
  json,
  makeDocx,
  MIME,
  unitOf,
  type Env
} from './flowHarness'

setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('flow view', () => {
  let env: Env
  beforeAll(async () => {
    env = await makeEnv()
  })
  afterAll(async () => {
    await wipeFlow(env)
    await cleanup(env)
  })
  beforeEach(async () => {
    await reset(env)
    await wipeFlow(env)
  })

  test('a new booking shows the papers card with all six papers and one main button at most', async () => {
    await seedBooking(env, { n: 1 })
    const { status, body } = await view(env, P.nurul, 1)
    expect(status).toBe(200)
    expect(body.card.id).toBe('papers_missing')
    expect(body.progressStep).toBe('papers')
    expect(body.papers).toHaveLength(6)
    expect(body.papers.every((p: { onFile: boolean }) => p.onFile === false)).toBe(true)
    expect(body.actions.filter((a: { main: boolean }) => a.main).length).toBeLessThanOrEqual(1)
    expect(body.didThis.length).toBeLessThanOrEqual(3)
    expect(body.spaDraft).toBeUndefined()
  })

  test('a filed paper ticks off and the card names the rest', async () => {
    await seedBooking(env, { n: 2, banks: ['Apex Bank'] })
    expect((await filePapers(env, 2, ['payslip'])).length).toBe(1)
    const { body } = await view(env, P.nurul, 2)
    expect(body.papers.find((p: { document: string }) => p.document === 'payslip').onFile).toBe(true)
  })

  test('hasFile is true only for a paper with a stored document behind a confirmed receipt', async () => {
    await seedBooking(env, { n: 10, banks: ['Apex Bank'] })
    expect((await filePapers(env, 10, ['payslip'])).length).toBe(1)
    const lines = [
      'BANK STATEMENT',
      'Name: Somebody Else Entirely',
      `NRIC No.: ${icOf(10)}`,
      `Unit: ${unitOf(10)}, B4TEST Project`,
      'Reference bank_statement 10'
    ]
    const up = await env.upload(P.nurul, 'statement.docx', makeDocx(lines), MIME.docx)
    expect((await json(up)).result.outcome).toBe('proposal')
    const { body } = await view(env, P.nurul, 10)
    const paper = (kind: string) => body.papers.find((p: { document: string }) => p.document === kind)
    expect(paper('payslip')).toMatchObject({ onFile: true, hasFile: true })
    // A file still waiting for a person is not on file yet, as the case page's usual papers say.
    expect(paper('bank_statement')).toMatchObject({ onFile: false, hasFile: false })
    expect(paper('tax_form')).toMatchObject({ onFile: false, hasFile: false })
  })

  test('the actions list holds only what this person may do', async () => {
    const o = await bookingWithOffers(env, 3, ['Apex Bank'])
    await giveAccess(env, 3, 'legal')
    const work = [
      'mark_sent',
      'decide_offer',
      'edit_offer',
      'better_rate',
      'says_no',
      'wait',
      'resend_to_legal',
      'save_espa_details',
      'key_into_hims',
      'buyer_ready',
      'tick_signer',
      'untick_signer'
    ]
    const sales = (await view(env, P.nurul, 3)).body.actions.map((a: { id: string }) => a.id)
    const legal = (await view(env, P.legal, 3)).body.actions.map((a: { id: string }) => a.id)
    expect(sales).toContain('edit_offer')
    for (const id of work) expect(legal).not.toContain(id)
    await sayYes(env, 3, o['Apex Bank'].id)
    await saveDetails(env, 3)
    expect((await view(env, P.legal, 3)).body.actions.map((a: { id: string }) => a.id)).toContain('review_spa')
    expect((await view(env, P.nurul, 3)).body.actions.map((a: { id: string }) => a.id)).not.toContain('review_spa')
  })

  test('the offers list holds the latest offer per bank with its terms', async () => {
    await bookingWithOffers(env, 4, ['Apex Bank', 'Nusantara Bank'])
    const { body } = await view(env, P.nurul, 4)
    expect(body.offers.map((x: { bank: string }) => x.bank).sort()).toEqual(['Apex Bank', 'Nusantara Bank'])
    expect(body.banks.map((x: { bank: string }) => x.bank).sort()).toEqual(['Apex Bank', 'Nusantara Bank'])
    expect(body.card.offerIds).toHaveLength(2)
  })

  test('Mortar Did This lists real events only, newest first, at most three', async () => {
    await bookingWithOffers(env, 5, ['Apex Bank', 'Nusantara Bank'])
    const { body } = await view(env, P.nurul, 5)
    expect(body.didThis.length).toBeGreaterThan(0)
    expect(body.didThis.length).toBeLessThanOrEqual(3)
    const times = body.didThis.map((d: { at: string }) => Date.parse(d.at))
    expect(times).toEqual([...times].sort((a, b) => b - a))
    for (const d of body.didThis) expect(d.text.length).toBeGreaterThan(3)
  })

  test('Mortar Did This names the paper it filed', async () => {
    await seedBooking(env, { n: 6 })
    expect(await filePapers(env, 6, ['payslip'])).toHaveLength(1)
    const { body } = await view(env, P.nurul, 6)
    expect(body.didThis.map((d: { text: string }) => d.text)).toContain('Filed the Payslip')
  })

  test('no response holds the IC or phone, and the buyer name only where the booking shows it', async () => {
    const o = await bookingWithOffers(env, 6, ['Apex Bank'])
    await sayYes(env, 6, o['Apex Bank'].id)
    await giveAccess(env, 6, 'legal')
    for (const profile of [P.nurul, P.legal, P.manager]) {
      // Including the eSPA details groups: the IC and phone go out masked, as everywhere else.
      const text = JSON.stringify((await view(env, profile, 6)).body)
      expect(text).not.toContain(icOf(6))
      expect(text).not.toContain('+60 00-000')
    }
    const draft = await send(env, P.legal, 'GET', `${base(6)}/spa-draft`)
    expect(JSON.stringify(await json(draft))).not.toContain(icOf(6))
  })

  test('no flow response holds the witness IC or mobile, or the buyer IC or phone, once every detail is saved (GET and each write)', async () => {
    const o = await bookingWithOffers(env, 8, ['Apex Bank'])
    await sayYes(env, 8, o['Apex Bank'].id)
    await giveAccess(env, 8, 'legal')
    const digits = (v: string) => v.replace(/\D/g, '')
    const secrets = [DETAILS.witness.ic, DETAILS.witness.mobile, icOf(8), '+60 00-000']
    const seen: string[] = []
    const keep = async (res: Response) => {
      expect(res.status).toBeLessThan(300)
      seen.push(JSON.stringify(await res.clone().json()))
    }
    await keep(await saveDetails(env, 8))
    for (const profile of [P.nurul, P.legal, P.manager]) seen.push(JSON.stringify((await view(env, profile, 8)).body))
    await keep(await approveSpa(env, 8))
    await keep(await keyIt(env, 8))
    await keep(await readyIt(env, 8))
    await keep(await tick(env, 8, 'buyer'))
    for (const profile of [P.nurul, P.legal, P.manager]) seen.push(JSON.stringify((await view(env, profile, 8)).body))
    const all = seen.join('\n')
    for (const secret of secrets) expect({ secret, leaked: all.includes(secret) }).toEqual({ secret, leaked: false })
    expect(all.replace(/\D/g, '')).not.toContain(digits(DETAILS.witness.mobile))
  })

  test('nothing about a buyer is written to the console during a whole walk', async () => {
    const seen: string[] = []
    const spies = (['log', 'info', 'warn', 'error'] as const).map((k) =>
      spyOn(console, k).mockImplementation((...a: unknown[]) => void seen.push(a.map(String).join(' ')))
    )
    try {
      const o = await bookingWithOffers(env, 7, ['Apex Bank'])
      await send(env, P.nurul, 'PUT', `${base(7)}/offers/${o['Apex Bank'].id}`, { amountRm: -1 })
      await send(env, P.farah, 'GET', base(7))
      await sayYes(env, 7, o['Apex Bank'].id)
      await sayYes(env, 7, o['Apex Bank'].id)
      await send(env, P.nurul, 'GET', `${base(7)}/papers.zip`)
    } finally {
      for (const s of spies) s.mockRestore()
    }
    const all = seen.join('\n')
    expect(all).not.toContain(icOf(7))
    expect(all).not.toContain(nameOf(7))
    expect(all).not.toContain('Facility amount')
  })
})
