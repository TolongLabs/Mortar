/** The follow-up rules that stand in when the AI is off, fails or sends an answer that does not fit the schema. */
import { callName, isWorkingDay } from '@mortar/core'
import type { Booking, IsoDate, NextAction } from '@mortar/core'

/** `n` working days after `date`, skipping Saturdays, Sundays and the fixed public holidays core knows. */
export function addWorkingDays(date: IsoDate, n: number): IsoDate {
  const at = new Date(`${date}T00:00:00Z`)
  for (let left = n; left > 0;) {
    at.setUTCDate(at.getUTCDate() + 1)
    if (isWorkingDay(at.toISOString().slice(0, 10))) left -= 1
  }
  return at.toISOString().slice(0, 10)
}

export type FollowUpKind = Extract<NextAction, 'call_buyer' | 'chase_banker' | 'request_document' | 'wait'>

export const FOLLOW_UP_KINDS: readonly FollowUpKind[] = ['call_buyer', 'chase_banker', 'request_document', 'wait']

export interface FollowUp {
  title: string
  action: NextAction
  dueOn: IsoDate
  reason: string
}

// A short list on purpose: English, Malay, Manglish and Chinese ways to say what happened. The rules read only what the
// note says; a note they cannot read gets no follow-up, never a guess from the case stage.
const NO_ANSWER =
  /\b(no answer|not answer(?:ed|ing)?|no pick ?up|didn'?t pick up|did not pick up|not pick(?:ed)? up|unanswered|voicemail|tak angkat|x angkat|tidak angkat|tak jawab|tidak dijawab|not reachable|cannot reach|can'?t reach)\b|没人接|没有人接|没接|不接电话|无人接听|没人听/i
const PAPERS =
  /\b(will (?:send|provide|submit|bring|give)|promised to (?:send|give|provide)|to send|nak hantar|akan hantar)\b.*\b(papers?|documents?|payslips?|slip gaji|statements?|forms?|dokumen|ic)\b|\b(papers?|documents?|payslips?|slip gaji|dokumen)\b.*\b(will (?:send|follow|come)|coming|later|nanti|akan)\b|(文件|资料|工资单|薪资单|证件).*(会|要|将).{0,2}(交|发|送|提供)|(会|要|将).{0,2}(交|发|送|提供).*(文件|资料|工资单|薪资单|证件)/i
const BANK = /\b(bank|banker|loan officer|lo)\b|银行/i
const PROCESSING = /\b(processing|in process|masih proses|sedang proses|proses)\b|处理|审核/i
const WAIT_CUE =
  /\b(waiting|awaiting|pending|menunggu|tunggu|tengah tunggu|belum reply|no reply yet|will revert|will get back|to revert)\b|等待|在等/i
const THINKING =
  /\b(revert|get back|think first|think about|need(?:s)? time|want(?:s)? time|want(?:s)? to think|wants? think|consider|decide|fikir|nak fikir|fikir dulu|tengah fikir)\b|回复|回覆|答复|考虑|想想|再想/i
// "did not say he will revert", "tak revert", "won't revert": the note says the opposite, so it is not read as that cue.
const NEGATED =
  /\b(?:did not|didn'?t|do not|don'?t|does not|doesn'?t|never|won'?t|will not|not|tak|tidak|x)\b[^.,;]{0,25}\b(?:revert|get back|think|consider|decide|fikir)\b/gi

const DAY_WORDS: string[][] = [
  ['sunday', 'sun', 'ahad', '星期日', '星期天', '周日', '周天', '礼拜日', '礼拜天'],
  ['monday', 'mon', 'isnin', '星期一', '周一', '礼拜一'],
  ['tuesday', 'tue', 'selasa', '星期二', '周二', '礼拜二'],
  ['wednesday', 'wed', 'rabu', '星期三', '周三', '礼拜三'],
  ['thursday', 'thu', 'khamis', '星期四', '周四', '礼拜四'],
  ['friday', 'fri', 'jumaat', '星期五', '周五', '礼拜五'],
  ['saturday', 'sat', 'sabtu', '星期六', '周六', '礼拜六']
]
const mentions = (text: string, word: string) =>
  /^[a-z]+$/.test(word) ? new RegExp(`(?<![a-z])${word}(?![a-z])`).test(text) : text.includes(word)

/** The working day a note names ("on Monday", "hari Isnin", "星期五", "tomorrow"), after `today`, or null. A weekend or holiday moves on to the next working day. */
export function dayNamed(note: string, today: IsoDate): IsoDate | null {
  const text = note.toLowerCase()
  const at = new Date(`${today}T00:00:00Z`)
  const find = (offset: number) => {
    const d = new Date(at)
    d.setUTCDate(d.getUTCDate() + offset)
    return d.toISOString().slice(0, 10)
  }
  const onward = (offset: number) => {
    let o = offset
    while (!isWorkingDay(find(o))) o += 1
    return find(o)
  }
  if (/\b(tomorrow|esok)\b/.test(text) || text.includes('明天')) return onward(1)
  const today0 = at.getUTCDay()
  for (let i = 0; i < 7; i++) {
    if (!DAY_WORDS[i]!.some((w) => mentions(text, w))) continue
    return onward(((i - today0 + 6) % 7) + 1) // the next such day, never today
  }
  return null
}

export interface RuleAnswer {
  kind: FollowUpKind
  /** Working days from today, unless `on` names the day. */
  days: number
  on?: IsoDate
  reason: string
}

/** What the rules make of a note, or null when they see nothing in it to follow up. */
export function ruleKind(raw: string, today: IsoDate): RuleAnswer | null {
  const note = raw.replace(NEGATED, ' ')
  if (NO_ANSWER.test(note)) return { kind: 'call_buyer', days: 3, reason: 'The call was not answered, so try again.' }
  if (PAPERS.test(note)) return { kind: 'request_document', days: 3, reason: REASON.request_document }
  if (BANK.test(note) && (WAIT_CUE.test(note) || THINKING.test(note) || PROCESSING.test(note)))
    return { kind: 'chase_banker', days: 5, reason: REASON.chase_banker }
  if (THINKING.test(note)) {
    const on = dayNamed(note, today)
    return {
      kind: 'call_buyer',
      days: 5,
      ...(on ? { on } : {}),
      reason: 'The buyer is thinking it over and will come back, so call to ask.'
    }
  }
  if (WAIT_CUE.test(note)) return { kind: 'wait', days: 5, reason: REASON.wait }
  return null
}

const REASON: Record<FollowUpKind, string> = {
  call_buyer: 'Follow up with the buyer.',
  chase_banker: 'Still waiting on the bank, so chase it.',
  request_document: 'A paper is still needed, so ask for it again.',
  wait: 'Waiting on someone, so look again then.'
}

const first = (booking: Booking) => callName(booking.buyer.name) || 'the buyer'

/** The proposal for `kind`, built here from the case so no model wording or personal value goes into it. */
export function followUpFor(
  kind: FollowUpKind,
  days: number,
  booking: Booking,
  today: IsoDate,
  more: { on?: IsoDate; reason?: string } = {}
): FollowUp {
  const who = first(booking)
  const title = {
    call_buyer: `Call ${who} again`,
    chase_banker: 'Chase the bank again',
    request_document: `Ask ${who} for the missing papers again`,
    wait: 'Check again'
  }[kind]
  return { title, action: kind, dueOn: more.on ?? addWorkingDays(today, days), reason: more.reason ?? REASON[kind] }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const niceDate = (d: IsoDate) => {
  const at = new Date(`${d}T00:00:00Z`)
  return `${DAYS[at.getUTCDay()]} ${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}`
}

/** The one line that shows how the case reads once the follow-up is kept. */
export function nextSentence(f: FollowUp): string {
  // The page puts its own "Next:" in front.
  return `${f.title} on ${niceDate(f.dueOn)}.`
}
