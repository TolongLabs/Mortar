import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SEED,
  REFERENCE_DATE,
  STORIES,
  followUpDraft,
  followUpRecipient,
  generate,
  summarizeCases,
  type FollowUpLanguage
} from './index'

const { booking, applications, events } = STORIES[0]
const [summary] = summarizeCases({ bookings: [booking], applications, events, tasks: [] }, REFERENCE_DATE)
const languages = ['en', 'ms'] as const

describe('followUpDraft', () => {
  it.each([
    ['No Update For 1 Day', 'buyer', 'Raymond', 'share an update', 'perkembangan terkini'],
    ['Buyer Raised A Concern', 'buyer', 'Raymond', 'your concern', 'perkara yang merisaukan anda'],
    [
      'Loan Rejected, No Bank Still Deciding',
      'buyer',
      'Raymond',
      'the reason and your options',
      'sebabnya dan pilihan anda'
    ],
    ['Valuation Shortfall Confirmed', 'buyer', 'Raymond', 'bank valuation', 'Penilaian bank'],
    ['Payslip Still Outstanding After 5 Days', 'buyer', 'Raymond', 'Payslip', 'slip gaji'],
    ['IC Copy Still Outstanding After 5 Days', 'buyer', 'Raymond', 'IC Copy', 'salinan kad pengenalan'],
    ['Apex Bank Has Not Decided After 10 Working Days', 'banker', 'Kelvin', 'Apex Bank', 'Apex Bank'],
    ['SPA Appointment Missed 1 Day Ago', 'solicitor', booking.legalFirm, 'a new date', 'tarikh baharu'],
    ['SPA Set 6 Days Ago, Still Unsigned', 'solicitor', booking.legalFirm, 'will be signed', 'akan ditandatangani'],
    ['SPA Not Scheduled 7 Days After LO', 'solicitor', booking.legalFirm, 'loan offer', 'Surat tawaran pinjaman']
  ] as const)('drafts %s in both languages', (reason, to, name, english, malay) => {
    const input = { booking, applications, summary: { ...summary, stallReasons: [reason] } }
    expect(followUpRecipient(input)).toEqual({ to, name })

    const expected: Record<FollowUpLanguage, [string, string, string]> = {
      en: ['Hi', english, 'Thanks.'],
      ms: ['Hai', malay, 'Terima kasih.']
    }
    for (const language of languages) {
      const [greeting, request, thanks] = expected[language]
      const draft = followUpDraft(input, language)
      expect(draft).toEqual({ to, text: expect.stringContaining(request) })
      expect(draft?.text).toContain(`${greeting} ${name},`)
      expect(draft?.text).toContain(booking.unit)
      expect(draft?.text).toContain(booking.project)
      expect(draft?.text.endsWith(thanks)).toBe(true)
    }
  })

  it.each(languages)('uses the first specific reason in %s', (language) => {
    const reasons = ['No Update For 8 Days', 'SPA Appointment Missed 3 Days Ago', 'Buyer Raised A Concern']
    const input = { booking, applications, summary: { ...summary, stallReasons: reasons } }

    expect(followUpDraft(input, language)?.to).toBe('solicitor')
    input.summary.stallReasons = ['No Update For 8 Days', 'No Update For 9 Days']
    expect(followUpDraft(input, language)?.to).toBe('buyer')
  })

  it.each(languages)('has no draft for an unstalled case or an internal review in %s', (language) => {
    for (const stallReasons of [
      [],
      ['No Update For 8 Days', 'Disputed Evidence Awaits Review', 'Buyer Raised A Concern']
    ]) {
      const input = { booking, applications, summary: { ...summary, stallReasons } }
      expect(followUpDraft(input, language)).toBeNull()
    }
  })

  it('addresses the banker on the overdue application when the bank has multiple applications', () => {
    const rejected = { ...applications[0], id: 'APP-9001-2', banker: 'Mira Lee' }
    const input = {
      booking,
      applications: [rejected, ...applications],
      summary: {
        ...summary,
        applications: [{ id: rejected.id, bank: rejected.bank, status: 'rejected' as const }, ...summary.applications]
      }
    }

    expect(followUpDraft(input, 'en')?.text).toContain('Hi Kelvin,')
  })

  it('keeps identity numbers, phone numbers and financial figures out of story and generated drafts', () => {
    const generated = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 140 })
    const bookings = [...STORIES.map((story) => story.booking), ...generated.bookings]
    const allApplications = [...STORIES.flatMap((story) => story.applications), ...generated.applications]
    const allEvents = [...STORIES.flatMap((story) => story.events), ...generated.events]
    const summaries = new Map(
      summarizeCases({ bookings, applications: allApplications, events: allEvents, tasks: [] }, REFERENCE_DATE).map(
        (entry) => [entry.bookingId, entry]
      )
    )

    let drafts = 0
    for (const booking of bookings) {
      const input = {
        booking,
        applications: allApplications.filter((app) => app.bookingId === booking.id),
        summary: summaries.get(booking.id)!
      }
      for (const language of languages) {
        const draft = followUpDraft(input, language)
        if (!draft) continue
        drafts++
        expect(draft.text).not.toMatch(/\d{6}-\d{2}-\d{4}|000000-00-/)
        expect(draft.text).not.toMatch(/\+60/)
        // No amount in any form: a raw figure, a grouped one, or one after RM.
        expect(draft.text).not.toMatch(/RM\s*\d|\d{1,3}(?:,\d{3})+|\d{4,}/)
        expect(draft.text).not.toContain(String(booking.buyer.grossMonthlyIncomeRm))
        expect(draft.text).toContain(booking.unit)
        const names = {
          buyer: [booking.buyer.name.split(/\s+/)[0]],
          banker: input.applications.map((app) => app.banker.split(/\s+/)[0]),
          solicitor: [booking.legalFirm]
        }
        expect(names[draft.to]).toContain(draft.text.match(/^(?:Hi|Hai) (.+?),/)?.[1])
      }
    }
    expect(drafts).toBeGreaterThan(0)
  })
})
