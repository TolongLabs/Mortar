/**
 * Database tests for the `suggestions` column and `about` blocks (`reading`,
 * `bank_email`, `next_step`) in `assistant_turns`. Skipped without `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { SQL } from 'bun'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createChatStore } from '../chats'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const NOW = new Date('2026-09-18T10:00:00+08:00')
const BOOKING_ID = 'BK-8370'

describe.skipIf(!TEST_DATABASE_URL)('suggestions column and about blocks in Postgres', () => {
  let sql: SQL
  let chats: ReturnType<typeof createChatStore>

  beforeAll(async () => {
    sql = new SQL(TEST_DATABASE_URL!)
    await sql.unsafe(readFileSync(join(import.meta.dir, '../schema.sql'), 'utf8'))
    await sql`delete from bookings where id = ${BOOKING_ID}`
    await sql`insert into bookings (id, project, unit, price_rm, financing, booking_date, sales_owner, loan_owner, legal_firm, bumiputera, created_at, buyer, demo_seed)
      values (${BOOKING_ID}, 'Aster Heights', 'A-12-01', 620000, 'loan', '2026-09-01', 'Nurul Aina', 'Tan Mei Ling', 'Messrs Tan & Co', false, ${NOW},
        ${JSON.stringify({
          name: 'Lim Wei Keat',
          ic: '000000-00-0001',
          phone: '+60 00-000 0001',
          age: 34,
          grossMonthlyIncomeRm: 9500,
          monthlyCommitmentsRm: 1500,
          propertiesOwned: 0
        })}::text::jsonb, false)`
    chats = createChatStore(sql)
  })

  afterAll(async () => {
    if (!sql) return
    await sql`delete from assistant_chats where profile_id = 'test-837c'`
    await sql`delete from bookings where id = ${BOOKING_ID}`
    await sql.close()
  })

  test('stores scrubbed suggestions and scrubbed next_step block, and defaults older rows to []', async () => {
    const chatId = (await chats.ensure('test-837c', { kind: 'day', day: '2026-09-18' }, NOW))!
    const ok = await chats.saveTurn(
      'test-837c',
      chatId,
      {
        question: 'What is next?',
        answer: 'Call Lim Wei Keat.',
        status: 'complete',
        citations: [BOOKING_ID],
        bookingIds: [BOOKING_ID],
        actions: [],
        blocks: [
          {
            kind: 'next_step',
            bookingId: BOOKING_ID,
            why: 'High-value unit, RM 620,000',
            whyKind: 'value',
            channel: 'call',
            sentence: 'Call Lim Wei Keat at +60 12-345 6789 about 900101-14-1234.',
            say: 'Hi Lim Wei Keat, call us at 012-3456789.',
            waited: { days: 6, limit: 7 },
            steps: [{ label: 'Booked', state: 'done' }],
            closed: null,
            drawnAt: NOW.toISOString()
          }
        ],
        suggestions: ['Call Lim Wei Keat at 900101-14-1234?', 'Email test@example.com or +60 12-345 6789?']
      },
      NOW
    )
    expect(ok).toBe(true)

    // Older row with omitted suggestions gets default []
    await sql`insert into assistant_turns (chat_id, question, answer, status, citations, booking_ids, actions, blocks, created_at)
      values (${chatId}, 'Old?', 'Old.', 'complete', '[]'::jsonb, '{}', '[]'::jsonb, '[]'::jsonb, ${NOW})`

    const loaded = await chats.get('test-837c', chatId, NOW)
    expect(loaded?.turns).toHaveLength(2)
    const first = loaded!.turns[0]!
    expect(first.suggestions[0]).toContain('Lim Wei Keat')
    expect(first.suggestions[0]).not.toContain('900101-14-1234')
    expect(first.suggestions[1]).not.toContain('test@example.com')
    expect(first.suggestions[1]).not.toContain('345 6789')
    const block = first.blocks[0] as { sentence: string; say: string; why: string }
    expect(block.why).toBe('High-value unit, RM 620,000')
    expect(block.sentence).toContain('Lim Wei Keat')
    expect(block.sentence).not.toContain('900101-14-1234')
    expect(block.sentence).not.toContain('6789')
    expect(block.say).not.toContain('012-3456789')
    expect(loaded!.turns[1]!.suggestions).toEqual([])
  })

  test('withholds suggestions and blocks when booking access is lost, and includes suggestions in JSONL when open', async () => {
    const { chatRoutes } = await import('../../src/assistant/chats')
    const chatId = (await chats.ensure('test-837c', { kind: 'day', day: '2026-09-19' }, NOW))!
    await chats.saveTurn(
      'test-837c',
      chatId,
      {
        question: 'Check reading?',
        answer: 'Here is the reading.',
        status: 'complete',
        citations: [BOOKING_ID],
        bookingIds: [BOOKING_ID],
        actions: [],
        blocks: [
          {
            kind: 'reading',
            bookingId: BOOKING_ID,
            messageId: 'MSG-1',
            eventId: 'EV-1',
            drawnAt: NOW.toISOString()
          }
        ],
        suggestions: ['Who Holds BK-8370 Now?']
      },
      NOW
    )
    const booking = {
      id: BOOKING_ID,
      project: 'Aster Heights',
      unit: 'A-12-01',
      priceRm: 620000,
      financing: 'loan' as const,
      bookingDate: '2026-09-01',
      salesOwner: 'Nurul Aina',
      loanOwner: 'Tan Mei Ling',
      legalFirm: 'Messrs Tan & Co',
      bumiputera: false,
      createdAt: NOW.toISOString(),
      buyer: {
        name: 'Lim Wei Keat',
        ic: '000000-00-0001',
        phone: '+60 00-000 0001',
        age: 34,
        grossMonthlyIncomeRm: 9500,
        monthlyCommitmentsRm: 1500,
        propertiesOwned: 0
      }
    }
    const routes = chatRoutes(
      {
        chats,
        caseData: async () => ({ bookings: [booking], applications: [], events: [], tasks: [] })
      } as unknown as Parameters<typeof chatRoutes>[0],
      () => NOW,
      () => '2026-09-19'
    )
    const jsonlHandler = routes.find(([m, p]) => m === 'GET' && p === '/api/assistant/chats/:id/jsonl')![2]
    const ownerRes = await jsonlHandler({
      req: new Request('http://test'),
      params: { id: chatId },
      profile: { id: 'test-837c', name: 'Nurul Aina', persona: 'sales-admin' }
    })
    expect(ownerRes.status).toBe(200)
    const ownerTurn = JSON.parse(await ownerRes.text()) as { suggestions: string[]; withheld?: boolean }
    expect(ownerTurn.suggestions).toEqual(['Who Holds BK-8370 Now?'])

    // Same profile id, different sales owner name -> loses access to BK-8370 -> turn and suggestions withheld!
    const lostRes = await jsonlHandler({
      req: new Request('http://test'),
      params: { id: chatId },
      profile: { id: 'test-837c', name: 'Zaki Rahman', persona: 'sales-admin' }
    })
    expect(lostRes.status).toBe(200)
    const lostTurn = JSON.parse(await lostRes.text()) as { withheld: boolean; suggestions?: string[]; blocks?: unknown }
    expect(lostTurn.withheld).toBe(true)
    expect(lostTurn.suggestions).toBeUndefined()
    expect(lostTurn.blocks).toBeUndefined()
  })
})
