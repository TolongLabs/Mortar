import { DOCUMENT_LABELS, SPA_APPOINTMENT_MISSED } from './sim/cases'
import type { Booking, CaseSummary, LoanApplication } from './types'

export type FollowUpLanguage = 'en' | 'ms'

export type FollowUpInput = {
  booking: Booking
  summary: CaseSummary
  applications: readonly LoanApplication[]
}

type Recipient = { to: 'buyer' | 'banker' | 'solicitor'; name: string }
type Draft = Pick<Recipient, 'to'> & { text: string }
type Requests = Record<FollowUpLanguage, string>
type FollowUp = Recipient & { requests: Requests }

const GENERIC_STALL = /^No Update For \d+ Days?$/

const MALAY_DOCUMENTS = new Map([
  [DOCUMENT_LABELS.payslip, 'slip gaji'],
  [DOCUMENT_LABELS.epf_statement, 'penyata KWSP'],
  [DOCUMENT_LABELS.bank_statement, 'penyata bank'],
  [DOCUMENT_LABELS.ic_copy, 'salinan kad pengenalan'],
  [DOCUMENT_LABELS.employment_letter, 'surat pengesahan pekerjaan'],
  [DOCUMENT_LABELS.tax_form, 'borang cukai']
])

const firstName = (name: string) => name.trim().split(/\s+/)[0]

function followUpFor({ booking, summary, applications }: FollowUpInput): FollowUp | null {
  const reasons = summary.stallReasons
  const reason = reasons.find((text) => !GENERIC_STALL.test(text)) || reasons[0]
  if (!reason) return null

  const buyer = { to: 'buyer', name: firstName(booking.buyer.name) } as const
  const solicitor = { to: 'solicitor', name: booking.legalFirm.trim() } as const

  switch (reason) {
    case 'Disputed Evidence Awaits Review':
      return null
    case 'Buyer Raised A Concern':
      return {
        ...buyer,
        requests: {
          en: 'Could you let me know a good time to talk through your concern?',
          ms: 'Bilakah masa yang sesuai untuk kita bincangkan perkara yang merisaukan anda?'
        }
      }
    case 'Loan Rejected, No Bank Still Deciding':
      return {
        ...buyer,
        requests: {
          en: 'The banks did not approve the loan. Could we talk about the reason and your options?',
          ms: 'Pihak bank tidak meluluskan pinjaman ini. Bolehkah kita bincangkan sebabnya dan pilihan anda?'
        }
      }
    case 'Valuation Shortfall Confirmed':
      return {
        ...buyer,
        requests: {
          en: 'The bank valuation came in lower than expected. Could we talk about your options?',
          ms: 'Penilaian bank lebih rendah daripada yang dijangka. Bolehkah kita bincangkan pilihan anda?'
        }
      }
  }

  if (GENERIC_STALL.test(reason)) {
    return {
      ...buyer,
      requests: {
        en: 'Could you share an update and let me know if you need any help?',
        ms: 'Bolehkah anda kongsi perkembangan terkini dan beritahu saya jika anda perlukan bantuan?'
      }
    }
  }

  const document = /^(.+) Still Outstanding After \d+ Days?$/.exec(reason)?.[1]
  const malayDocument = document && MALAY_DOCUMENTS.get(document)
  if (document && malayDocument) {
    return {
      ...buyer,
      requests: {
        en: `Could you send us the requested ${document} so we can move ahead?`,
        ms: `Bolehkah anda hantar ${malayDocument} supaya kami boleh teruskan urusan ini?`
      }
    }
  }

  const bankWait = /^(.+) Has Not Decided After (\d+) Working Days?$/.exec(reason)
  if (bankWait) {
    const [, bank, days] = bankWait
    const waiting = summary.applications.find((app) => app.bank === bank && app.pendingWorkDays === Number(days))
    const atBank = applications.filter((app) => app.bank === bank && app.bookingId === booking.id)
    const application = waiting ? atBank.find((app) => app.id === waiting.id) : atBank.length === 1 ? atBank[0] : null
    if (!application) return null
    return {
      to: 'banker',
      name: firstName(application.banker),
      requests: {
        en: `Could you let me know when ${application.bank} expects to decide on the loan application?`,
        ms: `Bilakah ${application.bank} dijangka membuat keputusan tentang permohonan pinjaman ini?`
      }
    }
  }

  if (reason.startsWith(`${SPA_APPOINTMENT_MISSED} `)) {
    return {
      ...solicitor,
      requests: {
        en: 'Could you offer a new date for the missed SPA signing?',
        ms: 'Bolehkah pihak tuan cadangkan tarikh baharu untuk tandatangan SPA yang terlepas?'
      }
    }
  }

  if (/^SPA Set \d+ Days? Ago, Still Unsigned$/.test(reason)) {
    return {
      ...solicitor,
      requests: {
        en: 'Could you confirm when the SPA will be signed?',
        ms: 'Bolehkah pihak tuan sahkan bila SPA akan ditandatangani?'
      }
    }
  }

  if (/^SPA Not Scheduled \d+ Days? After LO$/.test(reason)) {
    return {
      ...solicitor,
      requests: {
        en: 'The loan offer is ready. Could you arrange a date for the SPA signing?',
        ms: 'Surat tawaran pinjaman sudah tersedia. Bolehkah pihak tuan aturkan tarikh untuk tandatangan SPA?'
      }
    }
  }

  return null
}

export function followUpRecipient(input: FollowUpInput): Recipient | null {
  const followUp = followUpFor(input)
  return followUp ? { to: followUp.to, name: followUp.name } : null
}

export function followUpDraft(input: FollowUpInput, language: FollowUpLanguage): Draft | null {
  const followUp = followUpFor(input)
  if (!followUp) return null

  const { unit, project } = input.booking
  const { to, name, requests } = followUp
  const text =
    language === 'en'
      ? `Hi ${name}, I'm following up on unit ${unit} at ${project}. ${requests.en} Thanks.`
      : `Hai ${name}, saya ingin membuat susulan tentang unit ${unit} di ${project}. ${requests.ms} Terima kasih.`
  return { to, text }
}
