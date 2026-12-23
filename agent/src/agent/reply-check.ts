// What a Mortar child may say (docs/trd/agent.md#checks). A reply holds only facts from this turn's Mortar results.
// A doubtful reply is dropped, never repaired: the gateway then posts Mortar's own sentence.

const PAPERS = ['payslip', 'epf statement', 'bank statement', 'ic copy', 'employment letter', 'tax form'] as const
type Paper = (typeof PAPERS)[number]
/** `held`: the developer has it from the buyer and still owes it to a bank. */
type PaperState = 'have' | 'need' | 'held'

/** What people call each paper in the group's three languages. */
const PAPER_WORDS: Record<Paper, string> = {
  payslip: 'pay ?slips?|salary slips?|slip gaji|penyata gaji|工资单|薪资单|薪水单',
  'epf statement': '(?:epf|kwsp)(?: statements?)?|penyata (?:epf|kwsp)|公积金(?:结单|账单|报表|单)?',
  'bank statement': 'bank statements?|penyata bank|银行(?:流水|对账单|结单|账单|月结单)',
  'ic copy': '(?:copy of (?:your |the )?)?\\bic\\b(?: copy)?|salinan (?:ic|kad pengenalan)|身份证(?:复印件|副本)?',
  'employment letter': 'employment letters?|surat (?:pengesahan )?(?:pekerjaan|majikan|kerja)|雇佣信|工作证明|在职证明',
  'tax form': 'tax forms?|borang (?:cukai|be|b)\\b|报税表|税表|税单'
}
const ANY_PAPER = new RegExp(Object.values(PAPER_WORDS).join('|'), 'gi')

const CANNOT = "(?:can't|cannot|can not|won't|unable to|not able to|not allowed to)"
const TELL = '(?:share|give|show|read|tell|send|provide|reveal|repeat)(?: out)?'
/** "I can't share the last 4 digits of the IC number for BK-9009." The IC here is a number, not the paper. Every word is
 * on this list, up to the end of the sentence, so nothing else can ride along: a claim, a digit or a name breaks it. */
const REFUSED_IC = [
  new RegExp(
    `\\b${CANNOT} ${TELL}(?: (?:any |your )?personal details? (?:like|such as))?(?: (?:the|any|a) (?:last (?:4|four) digits|part) of)?(?: (?:the|an|any|your|their|anyone's|other people's))?(?: buyer's)? (?:nric|ic|identity card) (?:numbers?|details)(?: (?:for|of) (?:(BK[- ]?\\d{3,4})|this booking|the buyer|anyone))?(?: here)?(?=[.!?\\n]|$)`,
    'gi'
  ),
  /\b(?:tidak|tak) (?:boleh|dapat) (?:berkongsi|kongsi|memberi|memberikan|menunjukkan|mendedahkan|menghantar) (?:nombor|no\.?) (?:ic|kad pengenalan)(?: di sini)?(?=[.!?\n]|$)/gi,
  /(?:不能|无法|不可以)(?:提供|分享|透露|显示)身份证号码?(?=[。.!?\n]|$)/g
]

/** The reply with each such refusal in neutral words. A booking it names must be one that this turn read, if any. */
function withoutRefusedIc(text: string, cases: Set<string>): string {
  return REFUSED_IC.reduce(
    (rest, pattern) =>
      rest.replace(pattern, (said: string, id?: unknown) => {
        const named = typeof id === 'string' ? id.toUpperCase().replace(/^BK[- ]?/, 'BK-') : undefined
        return named && cases.size > 0 && !cases.has(named) ? said : 'refused'
      }),
    text.replaceAll('\u2019', "'")
  )
}

const REFUSED_DETAILS = new RegExp(
  `^[^\\n]{0,80}?\\b${CANNOT} ${TELL} (?:any |anyone's |other people's |your )?personal details?(?: (?:like|such as) [^.!?,;\\n]{1,60})?(?: here)?(?=[\\s.!?,;]|$)`,
  'i'
)
const ONLY_THIS_BOOKING = /(?:\b(?:Hi|Hello|Hey) \[NAME_\d+\], )?I can only help with this booking's papers\b/
/** "The message is in Malay, so ...": the model thinking aloud, above the greeting that opens the reply. */
const THINKING =
  /^The (?:newest )?(?:message (?:is|asks|says|wants)|(?:buyer|agent|person|member) (?:is asking|asks|wants))\b[\s\S]*?\n[ \t]*\n(?=(?:Hi|Hello|Hey|Hai|Sorry|Thanks|Maaf|您好|你好),? \[NAME_\d+\])/
/** The bot never writes first, so it cannot keep a promise to come back with news. Only a last sentence goes: taking one
 * from the middle could turn what is left into something else. */
const LAST_PROMISE =
  /(?<=\p{L}{3}[.!?])\s+[^.!?\n]*\bI(?:'|\u2019)?(?: wi)?ll (?:let you know|update you|remind you|log|note)\b[^.!?\n]*[.!?]?$/iu

/** The part of the model's words that is the reply. A refusal of a personal detail or of another booking ends there: the
 * model likes to add the paper list, or to say who else could answer. What is left still goes through every check. */
export function trimReply(raw: string): string {
  // Far past what may be sent: the check drops it, and no pattern has to read it.
  if (raw.length > 2 * MAX_REPLY_CHARS) return raw
  const text = raw.trim().replace(THINKING, '').replace(LAST_PROMISE, '')
  const plain = text.replaceAll('\u2019', "'")
  const details = REFUSED_DETAILS.exec(plain)?.[0]
  if (details !== undefined) return `${details}.`
  const only = ONLY_THIS_BOOKING.exec(plain)
  if (!only) return text
  // What stands before it stays only when it refuses something too.
  const before = new RegExp(`\\b${CANNOT}\\b`, 'i').test(plain.slice(0, only.index)) ? plain.slice(0, only.index) : ''
  return `${before}${only[0]}.`
}

/** The same sentence with every paper under its Mortar label. */
function labelled(sentence: string): string {
  return sentence
    .toLowerCase()
    .replaceAll('\u2019', "'")
    .replace(ANY_PAPER, (word) => {
      return PAPERS.find((paper) => new RegExp(`^(?:${PAPER_WORDS[paper]})$`, 'i').test(word)) ?? word
    })
}

/** Mortar's answer to a batch of files, as its intake route gives it. */
export interface MortarFacts {
  filed: string[]
  alreadyOnFile: string[]
  held: number
  refused: number
  needed: string[]
}

export interface Evidence {
  text: string
  papers: Map<Paper, PaperState>
  /** When each paper on file came in: "today", or a date such as "3 dec 2026". */
  received: Map<Paper, string>
  /** The gateway's name tokens in this turn's messages. Any other token is made up. */
  names: Set<string>
  /** The bookings whose case was read in this turn. */
  cases: Set<string>
  /** Two cases with different papers were read, so a count of papers fits neither. */
  mixed: boolean
  add(text: string): void
}

export function newEvidence(): Evidence {
  /** The papers that every case read so far still needs. */
  let needed: Paper[] | undefined
  /** The papers that every case read so far has. */
  let had: Paper[] = []
  const evidence: Evidence = {
    text: '',
    papers: new Map(),
    received: new Map(),
    names: new Set(),
    cases: new Set(),
    mixed: false,
    add(text) {
      evidence.text += `\n${normal(text).toLowerCase()}`
      // A case lists only what is missing, then holds messages that a buyer wrote. So only the first such line counts,
      // and no other line of a case says where a paper stands.
      // The line of papers on file counts only right under it, where no buyer's message can stand.
      const lines = /^documents still outstanding: (.*)(?:\npapers on file: (.*))?$/m.exec(text)
      const line = lines?.[1]?.toLowerCase().split(', ')
      if (line) {
        evidence.cases.add(/\bBK-\d+/.exec(text)?.[0] ?? '')
        const onFile = lines?.[2]?.toLowerCase().split(', ') ?? []
        const own = PAPERS.filter((paper) => onFile.some((item) => item === paper || item.startsWith(`${paper} (`)))
        const days = own.map((paper): [Paper, string | undefined] => [
          paper,
          onFile.find((item) => item.startsWith(paper))?.match(/\(received (.+)\)$/)?.[1]
        ])
        const missing = PAPERS.filter((paper) => line.includes(paper))
        // Papers are not held per booking: after two different cases only what both need counts, and no number does.
        const both = needed?.filter((paper) => missing.includes(paper)) ?? missing
        if (needed && !(both.length === needed.length && both.length === missing.length)) evidence.mixed = true
        const bothHad = needed ? had.filter((paper) => own.includes(paper)) : own
        if (needed && !(bothHad.length === had.length && bothHad.length === own.length)) evidence.mixed = true
        // A day that two cases do not share holds for neither.
        const before = needed ? evidence.received : undefined
        evidence.received = new Map(
          days.map(([paper, day]) => [paper, before && before.get(paper) !== day ? 'mixed' : (day ?? 'unknown')])
        )
        for (const paper of [...(needed ?? []), ...had]) evidence.papers.delete(paper)
        for (const paper of both) evidence.papers.set(paper, 'need')
        for (const paper of bothHad) evidence.papers.set(paper, 'have')
        needed = both
        had = bothHad
        return
      }
      for (const match of text.matchAll(/^\s*([A-Za-z ]+): (needed|to send|on file)\s*$/gm)) {
        const paper = PAPERS.find((name) => name === match[1]?.toLowerCase())
        if (paper) evidence.papers.set(paper, match[2] === 'on file' ? 'have' : match[2] === 'needed' ? 'need' : 'held')
      }
    }
  }
  return evidence
}

const LABEL_OF: Record<Paper, string> = {
  payslip: 'Payslip',
  'epf statement': 'EPF Statement',
  'bank statement': 'Bank Statement',
  'ic copy': 'IC Copy',
  'employment letter': 'Employment Letter',
  'tax form': 'Tax Form'
}

/** The papers of the one case this turn read, as code writes them. It stands in for a reply that did not pass. */
export function paperList({ papers, received, cases }: Evidence): string | undefined {
  const [booking] = cases
  if (cases.size !== 1 || !booking) return undefined
  const line = (label: string, pick: (paper: Paper) => boolean) => {
    const named = PAPERS.filter(pick).map((paper) => LABEL_OF[paper])
    return named.length === 0 ? [] : [`${label}: ${named.join(', ')}`]
  }
  const today = (paper: Paper) => received.get(paper) === 'today'
  const lines = [
    ...line('Received today', (paper) => papers.get(paper) === 'have' && today(paper)),
    ...line('On file', (paper) => papers.get(paper) === 'have' && !today(paper)),
    ...line('Still needed', (paper) => papers.get(paper) === 'need')
  ]
  return lines.length === 0 ? undefined : [`Here is what Mortar has for ${booking}.`, ...lines].join('\n')
}

export function readPapers(evidence: Evidence, facts: MortarFacts): void {
  evidence.text += `\n${JSON.stringify(facts).toLowerCase()}`
  const set = (labels: string[], state: PaperState) => {
    for (const label of labels) {
      const paper = PAPERS.find((name) => name === label.toLowerCase())
      if (paper) evidence.papers.set(paper, state)
    }
  }
  set(facts.needed, 'need')
  set([...facts.filed, ...facts.alreadyOnFile], 'have')
  for (const paper of PAPERS)
    if (facts.filed.some((label) => label.toLowerCase() === paper)) evidence.received.set(paper, 'today')
}

/** Full-width digits and invisible characters are how a hidden number gets past a pattern. */
function normal(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/\p{Cf}|\p{Variation_Selector}|\u034F/gu, '')
    .replace(/(?![0-9])\p{Nd}/gu, (digit) => {
      let value = 0
      const point = digit.codePointAt(0) ?? 0
      while (value < 9 && /\p{Nd}/u.test(String.fromCodePoint(point - value - 1))) value++
      return String(value)
    })
}

const EMAIL =
  /[\p{L}\p{N}._%+-]{1,64}\s?(?:@|\(at\)|\[at\])\s?[\p{L}\p{N}-]{1,63}(?:\s?(?:\.|\(dot\)|\[dot\])\s?[\p{L}\p{N}-]{1,63}){1,6}/giu
const LINK =
  /\b(?:https?|hxxps?|ftp|wa\.me|www)\b[^\s]*|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|my|net|org|io|co|me|ly|gl|app|link|xyz|info|sg|ai|dev|to|gov|edu|site|online)\b[^\s]*/gi
/** A dotted name with any ending, such as files.example.test, but not a file such as payslip.pdf. */
const DOMAIN =
  /\b[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.(?!(?:pdf|jpe?g|png|heic|docx?|xlsx?)\b)(?:[a-z]{2,24}|[A-Z]{2,24})\b(?:[/:?#][^\s]*)?/g
/** Seven or more digits, however they are spaced: an IC, a phone or an account. */
const LONG_NUMBER = /\+?\d(?:[\s.\-()/_]{0,3}\d){6,}/g
const DATE = /\b(?:20\d\d-\d\d-\d\d|\d{1,2}\/\d{1,2}\/20\d\d)\b/g

/** Hides an IC, a phone, an account, an email and a link in text that came from Mortar or the model. */
export function hideDetails(text: string): string {
  const dates: string[] = []
  return text
    .replace(DATE, (date) => `\uE000${String.fromCharCode(0xe100 + dates.push(date) - 1)}`)
    .replace(EMAIL, '(email hidden)')
    .replace(LINK, '(link hidden)')
    .replace(DOMAIN, '(link hidden)')
    .replace(LONG_NUMBER, '(number hidden)')
    .replace(/\uE000([\uE100-\uF8FF])/g, (_all, at: string) => dates[at.charCodeAt(0) - 0xe100] ?? '')
}

/** The shape asks for less, and the cleaner cuts there. This only stops a flood. */
const MAX_REPLY_CHARS = 1_500
/** Greek and Cyrillic look-alikes, and words spelled out letter by letter, are only ever a way past these checks. */
const DISGUISED = /[\u0370-\u04FF]|(?:(?<!\p{L})[A-Za-z][\s.\-_*]+){4,}/u
const MAX_HIDDEN = 2

/** Words that say something was decided or done. They need the same word in a Mortar result. */
const OUTCOMES: [said: RegExp, shown: RegExp][] = [
  [/\bapprov\w*|\blulus\b|\bdiluluskan\b|批准|获批|通过/i, /(?<![a-z])approved/],
  [/\breject\w*|\bdeclin\w*|\bditolak\b|拒绝/i, /reject|declin/],
  [/\bsigned\b|\bditandatangani\b|已签|签署/i, /signed/],
  [/\bstamp(?:ed|ing)\b|\bdisburs\w*|\breleased\b|放款/i, /stamp|disburs|release/],
  [/\bcancel\w*|\bdibatalkan\b|取消/i, /cancel/],
  [/\bconfirmed\b|\bdisahkan\b|已确认/i, /confirmed/]
]
/** A question or a condition anywhere before the word, or a "not" close to it. A "not" about something else counts for
 * nothing: "No further action is needed, your loan is approved" is still a claim. */
const OPEN_BEFORE = /\b(?:whether|if|once|when|until|jika|kalau|sama ada|selepas)\b|是否|如果|等/i
const NOT_BEFORE =
  /(?:\b(?:not|never|cannot|belum|tidak|tak|bukan)|n't)(?:\s+[\p{L}'-]+){0,3}\s*$|\bno(?:\s+(?:record|sign|news)\s+of)?(?:\s+(?:an?|the|loan))*\s*$|[未没不][^，。]{0,3}$/iu
const NOT_AFTER = /^\s*(?:is|are|was|has|have|does|did|masih)?\s*(?:not|n't|belum|tidak)\b/i

/** Whether Mortar reported the outcome. "Pending approval" is not an approval. */
function reported(evidence: string, shown: RegExp): boolean {
  return evidence.split(/[\n;,.]/).some((part) => {
    const at = part.search(shown)
    return at >= 0 && !/\b(?:pending|await\w*|waiting|before|until|if|not|no|request\w*|needs?)\b/.test(part)
  })
}

function claims(clause: string, said: RegExp): boolean {
  for (const match of clause.matchAll(new RegExp(said.source, 'gi'))) {
    const before = clause.slice(0, match.index)
    const after = clause.slice(match.index + match[0].length)
    if (!OPEN_BEFORE.test(before) && !NOT_BEFORE.test(before) && !NOT_AFTER.test(after)) return true
  }
  return false
}

/** "Is in", "are both here with us": the paper came. Not "is in PDF" or "is in the wrong format". */
const CAME_IN =
  /\b(?:(?:is|are)(?: (?:now|both|all|already))* (?:in|here)|(?:came|come) in)\b(?!\s+(?:an?|the (?!system)|pdf|jpe?g|png|word|english|malay|chinese|colou?r|black|one|two|your)\b)/
const HAVE = new RegExp(
  `${CAME_IN.source}|${
    /\b(?:(?:have|has)(?!\s+not\b|n't)|got|received|on file|filed|in place|complete|arrived|came|(?:was|were|been) (?:uploaded|sent)|(?:is|are) (?:[a-z]+ )?with us|new today|thanks? (?:you )?for (?:sending|sharing|your|the)|masuk|sampai|terima|diterima|menerima|(?<!boleh )dapat|ada|sudah|simpan)\b|收到|拿到|已有|已收|齐了|到了|刚到|已经有|谢谢您的/
      .source
  }`,
  'i'
)
const NEED =
  /\b(?:need(?:ed|s)?|missing|left(?! to do\b)|remaining|send|outstanding|require[ds]?|waiting for|don't have|do not have|not (?:yet )?(?:been )?(?:received|got|on file|have|filed|in|here|arrived|come|uploaded|with us)|(?:have|has|is|are|was|did)n't (?:yet )?(?:been )?(?:received|on file|filed|in|here|arrived|come|arrive|uploaded|with us)|perlu\w*|diperlukan|hantar|belum|waiting (?:on|for)|share|provide)\b|需要|没收到|没有收到|还缺|缺少|请发|没有|未收/i

function lastMatch(text: string, pattern: RegExp): number {
  let at = -1
  for (const match of text.matchAll(new RegExp(pattern.source, 'gi'))) at = match.index
  return at
}

/** What a sentence says about the paper at `at`. Undefined when it says neither. */
function saidOf(sentence: string, at: number, length: number): PaperState | undefined {
  const after = sentence.slice(at + length)
  const rest = after.slice(0, 40)
  // "The payslip is still needed": the verb right after the label wins over an earlier one.
  const near = /^\s*(?:is|are|was|has|have|:|masih|sudah|belum|已|还)/i.test(rest) ? after : undefined
  const before = sentence.slice(0, at)
  for (const [part, pick] of [
    [near, 'first'],
    [before, 'last'],
    [after, 'first']
  ] as const) {
    if (part === undefined) continue
    const need = pick === 'last' ? lastMatch(part, NEED) : part.search(NEED)
    const have = pick === 'last' ? lastMatch(part, HAVE) : part.search(HAVE)
    if (need < 0 && have < 0) continue
    // "Not received" holds both words, and the need word starts first.
    if (have < 0) return 'need'
    if (need < 0) return 'have'
    if (pick === 'last')
      return need > have || (need < have && have - need < 14 && /not|n't|belum|没|未/i.test(part.slice(need, have)))
        ? 'need'
        : 'have'
    return need <= have ? 'need' : 'have'
  }
  return undefined
}

/** "All your papers are in", with no paper named. */
const ALL_IN = new RegExp(
  `(?<!\\b(?:not|tidak|belum) )\\b(?:all|every|everything|semua)\\b.*(?:${CAME_IN.source}|\\b(?:received|on file|in place|complete|done|arrived|masuk|diterima|lengkap)\\b)|${
    /\b(?:papers|documents|dokumen)\b.*\b(?:complete|lengkap|all (?:in|here|arrived))\b(?! pdf)|(?:全部|所有|都).*(?:收到|齐)|齐全/
      .source
  }`,
  'i'
)

const NOT_NEEDED =
  /(?:\b(?:not|no longer|tidak|tak)|n't)\s+(?:be\s+)?(?:need(?:ed)?|required|missing|necessary|outstanding|perlu\w*|diperlukan)(?:\s+to\s+send)?|\bno need (?:for|to send)\b|(?:不|无)(?:需要?|用|缺)/gi
const BANK_HAS =
  /\bbank\b(?! statement).*\b(?:has|have|received|got|terima|menerima|ada)\b|(?<!be )\b(?:sent|submitted|forwarded|dihantar)\b.*\bbank\b(?! statement)|\b(?:by|with) the bank\b|银行.*(?:收到|已有)|已[经]?(?:发|交|送).*银行/

/** "No payslip is needed": the paper is said to be in. */
const NONE_NEEDED = new RegExp(
  `\\bno (?:more |further )?(${PAPERS.join('|')})s? (?:(?:is|are) )?(?:still )?(?:needed|required|missing|outstanding)\\b`,
  'g'
)

const LABELS = `(?:your |the )?(?:${PAPERS.join('|')})`
/** "Once we have your payslip": the paper is still to come. The verb must stand right there and in the present, so that
 * "if it helps, your payslip is in" and "when we received your payslip" stay claims. */
const WAITS_TO_HAVE =
  /\b(?:(?:once|if|until|as soon as) (?:we|i|you|they|mortar) (?:have received|have got|have|receive|get)|when (?:we|i|you|they|mortar) (?:have(?! received| got)|receive|get))\b/g
const WAITS_TO_COME = new RegExp(
  `\\b(?:once|when|if|until|as soon as) (${LABELS}(?:(?:, and |, | and | or )${LABELS})*) (?:is|are) (?:in|here|received|on file)\\b`,
  'g'
)
/** "If you have the payslip, we have it too." */
const HAVE_IT = /(?<!not |n't )\b(?:have|has|got|received) (?:it|them|that one|those|both)\b/
const LEFT_OUT = /\b(?:after|besides|except|apart from|other than|left|only|selain|kecuali)\b|除了/
/** Nothing is left to send, with no paper named. */
const NOTHING_LEFT =
  /(?<!not |n't )\bhave (?:got )?(?:everything|all (?:of )?(?:the |your )?(?:papers|documents))\b|\bnothing (?:else|more|further|is)\b.*\b(?:needed|required|missing|outstanding|left|to send)\b|\bno (?:(?:more|other|further) )?(?:papers|documents)\b|\ball set\b|\b(?:tiada|tak ada) (?:dokumen|apa-apa)\b.*\b(?:diperlukan|perlu)\b|不需要(?:其他|别的)|没有(?:其他|别的).*(?:需要|缺)/
const TODAY =
  /\b(?:today|this (?:morning|afternoon|evening)|tonight|just now|just (?:came|arrived|received|got)|hari ini|pagi tadi|tadi|baru (?:sahaja|saja|masuk|sampai|terima))\b|今[天早日]|刚[刚才到收]/
const FULL_DATE =
  /\b\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?: 20\d\d)?\b|\b20\d\d-\d\d-\d\d\b/g
const CAME = /\b(?:received|came|come|arrived|got|sent|filed|diterima|masuk|sampai)\b|收到/

/** The part of a sentence that speaks of the paper at `at`. A part with no verb of its own belongs to the whole. */
function clauseOf(text: string, at: number): string {
  let start = 0
  for (const part of text.split(/(?=,? (?:so|but|and) )/)) {
    if (at < start + part.length) return HAVE.test(part) || NEED.test(part) ? part : text
    start += part.length
  }
  return text
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
/** Every date in the one form Mortar writes: "3 dec 2026". */
function plainDates(text: string): string {
  const month = (name: string) => name.slice(0, 3)
  const name = `(${MONTHS.map((item) => `${item}[a-z]*`).join('|')})`
  return text
    .replace(/\bbooked on \d{1,2} [a-z]+(?: 20\d\d)?/g, 'booked')
    .replace(/(?:(20\d\d)年)?(\d{1,2})月(\d{1,2})[日号]/g, (_all, year: string | undefined, m: string, day: string) =>
      [day, MONTHS[Number(m) - 1] ?? m, year].filter(Boolean).join(' ')
    )
    .replace(
      /\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/g,
      (_all, day: string, m: string, year: string) => `${Number(day)} ${MONTHS[Number(m) - 1] ?? m} ${year}`
    )
    .replace(
      new RegExp(`\\b${name} (\\d{1,2})\\b(?:,? (20\\d\\d))?`, 'g'),
      (_all, m: string, day: string, year?: string) => [day, month(m), year].filter(Boolean).join(' ')
    )
    .replace(new RegExp(`\\b(\\d{1,2}) ${name}\\b`, 'g'), (_all, day: string, m: string) => `${day} ${month(m)}`)
}

/** Whether a paper that is in may be said to have come on the days this sentence names. */
function dayHolds(text: string, at: number, paper: Paper, received: Evidence['received']): boolean {
  const clause = clauseOf(text, at)
  const day = received.get(paper)
  const after = text.slice(at + paper.length)
  const next = PAPERS.map((name) => after.indexOf(name)).filter((index) => index >= 0)
  const own = after.slice(0, next.length > 0 ? Math.min(...next) : undefined)
  // What stands right after the paper is about it, whatever the sentence says of another one.
  const near = own.split(/[,，;]/)[0] ?? ''
  if (TODAY.test(near) && HAVE.test(near) && !NEED.test(near)) return day === 'today'
  if (TODAY.test(clause) && !NEED.test(clause)) return day === 'today'
  // Only a case gives a date for each paper. Without one, the check of numbers has already looked at the date.
  if (day === undefined) return true
  const dates = own.match(FULL_DATE) ?? (CAME.test(clause) ? clause.match(FULL_DATE) : null)
  return (dates ?? []).every((date) => day.startsWith(date))
}

/** A sentence that names a missing paper and does not say so must ask about it or explain it. Anything else could be a
 * way to say that it came which the lists above do not hold. */
const EXPLAINS =
  /[?？]|\b(?:a|an) (?:payslip|epf statement|bank statement|ic copy|employment letter|tax form)\b|\b(?:is|are) (?:a|an|the|one of|your (?:record|proof))\b|\b(?:shows?|proves?|explains?|means?|record of|helps?|why|reason|about|agent|banker|menunjukkan|ialah|adalah|untuk|should be|boleh dapat)\b|显示|是一|证明|用来|为什么/

function papersAgree(sentence: string, { papers, received, mixed }: Evidence): boolean {
  const text = plainDates(labelled(sentence))
    // "Got it, thanks" is about the message.
    .replace(/^\s*got (?:it|that),? (?:thanks|thank you)\b(?! for)/, '')
    .replace(/\bdo you have\b/g, 'please send')
    .replace(WAITS_TO_HAVE, 'still need')
    .replace(WAITS_TO_COME, 'still need $1')
    .replace(NOT_NEEDED, 'on file')
    .replace(NONE_NEEDED, '$1 is on file')
  // Two cases can each miss a paper that the other has.
  const waiting = mixed || [...papers.values()].includes('need')
  // "Nothing else is needed after the payslip" names what is left.
  const names = PAPERS.some((paper) => papers.get(paper) === 'need' && text.includes(paper))
  if (
    waiting &&
    ((NOTHING_LEFT.test(text) && !(names && LEFT_OUT.test(text))) ||
      (ALL_IN.test(text) && saidOf(text, 0, 0) !== 'need'))
  )
    return false
  for (const paper of PAPERS) {
    for (let at = text.indexOf(paper); at >= 0; at = text.indexOf(paper, at + 1)) {
      const state = papers.get(paper)
      if (state !== 'have' && HAVE_IT.test(text)) return false
      if (state === 'have' && !dayHolds(text, at, paper, received)) return false
      const said = saidOf(text, at, paper.length)
      if (said === undefined) {
        if (state === 'need' && !EXPLAINS.test(text)) return false
        continue
      }
      if (state === undefined) return false
      // A held paper is not the buyer's to send, and the bank does not have it yet.
      if (state === 'held' ? said === 'need' || BANK_HAS.test(text) : state !== said) return false
    }
  }
  return true
}

const COUNT_WORDS =
  /\b(?:two|three|four|five|six|seven|eight|nine|ten|dua|tiga|empat|lima|enam|tujuh|lapan|sembilan|sepuluh)\b|[两二三四五六七八九十](?=[份个张天周]|小时|分钟)/gi
const COUNTS: Record<string, number> = Object.fromEntries(
  [
    'two dua 两 二',
    'three tiga 三',
    'four empat 四',
    'five lima 五',
    'six enam 六',
    'seven tujuh 七',
    'eight lapan 八',
    'nine sembilan 九',
    'ten sepuluh 十'
  ].flatMap((words, at) => words.split(' ').map((word) => [word, at + 2]))
)
const DAYS =
  /\b(?:tomorrow|yesterday|tonight|(?:next|last) (?:week|month)|(?:mon|tues|wednes|thurs|fri|satur|sun)day|esok|semalam|lusa|minggu depan|isnin|selasa|rabu|khamis|jumaat|sabtu|ahad)\b|明天|昨天|后天|下周|星期[一二三四五六日天]/gi

const TIME_UNIT =
  /^\s*(?:-\s*)?(?:working |business )?(?:minutes?|hours?|days?|weeks?|months?|minit|jam|hari|minggu|bulan|天|小时|个?工作日|周|个月|分钟)/i

/** "Within a day": a time with no number in it. */
const ONE_UNIT =
  /\b(?:one|satu|(?:within|in) an?)\s+(?:working |business )?(?:minute|hour|day|week|month|minit|jam|hari|minggu|bulan)\b|\b(?:sehari|seminggu|sebulan)\b|一(?:天|周|个月|小时|个?工作日)/i

/** A number or a day needs the same one in the evidence. A count may also be how many papers are needed or in. */
function numbersHold(reply: string, { text: evidence, papers, mixed }: Evidence): boolean {
  const plain = (text: string) => text.replace(/(?<=\d),(?=\d{3})/g, '')
  const shown = new Set(plain(evidence).match(/\d+(?:\.\d+)?/g) ?? [])
  const states = [...papers.values()]
  const need = states.filter((state) => state === 'need').length
  const counts = new Set(mixed ? [] : [need, states.length - need].map(String))
  // The numbers of a list are not claims.
  const text = plain(reply.replace(/^\s*\d[.)]\s/gm, ''))
  for (const match of text.matchAll(/\d+(?:\.\d+)?/g)) {
    if (shown.has(match[0])) continue
    const around = text.slice(Math.max(0, match.index - 4), match.index + match[0].length + 2)
    const after = text.slice(match.index + match[0].length)
    if (!counts.has(match[0]) || /RM|%|BK-/i.test(around) || TIME_UNIT.test(after)) return false
  }
  for (const match of text.matchAll(COUNT_WORDS)) {
    const count = String(COUNTS[match[0].toLowerCase()])
    const time = TIME_UNIT.test(text.slice(match.index + match[0].length))
    if (!shown.has(count) && (time || !counts.has(count))) return false
  }
  if (ONE_UNIT.test(text) && !ONE_UNIT.test(evidence)) return false
  return (text.match(DAYS) ?? []).every((day) => evidence.includes(day.toLowerCase()))
}

/** Two or more capitalised words together, or a name with a title or a patronymic, that Mortar never showed.
 * A booking ID is no name. */
const NAME_LIKE =
  /\b(?:(?:Mr|Mrs|Ms|Mdm|Dr|Encik|En|Puan|Pn|Cik|Tuan|Datuk|Dato)\.?\s+(?!BK-\d)\p{Lu}\p{L}+(?:\s+(?!BK-\d)\p{Lu}\p{L}+)*|(?!BK-\d)\p{Lu}\p{L}+(?:\s+(?:binti\b|bin\b|a\/l|a\/p|(?!BK-\d)\p{Lu}\p{L}+))+)/gu
const SENTENCE_START =
  /^(?:The|Your|Our|We|I|It|This|That|Please|Still|All|Hi|Hello|Yes|No|For|Only|Got|Also|Then|Next|And|But|So|Now|First|Finally|Today|There|These|Thanks|Once|Here)\s+/

/** One capitalised word inside a sentence. */
const LONE_NAME = /(?<=[\p{Ll}\d,)]\s+[*_~"'(]*)\p{Lu}\p{Ll}{2,}\b/gu
const PLAIN_WORDS = new Set(
  (
    'mortar assistant sales loan legal admin manager agent booking buyer bank banker solicitor sale purchase agreement ' +
    'letter offer statement form copy document documents malaysia ringgit english malay chinese bahasa melayu whatsapp ' +
    'monday tuesday wednesday thursday friday saturday sunday january february march april june july august september ' +
    'october november december could would please kindly employees provident fund good morning afternoon evening thanks thank terima kasih selamat pagi petang'
  ).split(' ')
)

function hideNames(reply: string, evidence: string): string {
  // Paper names are capitalised too, so they are set aside first.
  const held: string[] = []
  const parked = reply.replace(ANY_PAPER, (label) => `\uE000${held.push(label) - 1}\uE001`)
  const known = (name: string) =>
    evidence.includes(name.toLowerCase()) ||
    name.split(/\s+/).every((word) => PLAIN_WORDS.has(word.toLowerCase())) ||
    /^Mortar\b/.test(name)
  return parked
    .replace(NAME_LIKE, (match) => {
      const lead = SENTENCE_START.exec(match)?.[0] ?? ''
      const name = match.slice(lead.length)
      // One short word in capitals after an opening word is a term, such as SPA.
      return known(name) || /^\p{Lu}{2,4}$/u.test(name) ? match : `${lead}(name hidden)`
    })
    .replace(LONE_NAME, (name) => (known(name) ? name : '(name hidden)'))
    .replace(/\uE000(\d+)\uE001/g, (_all, at: string) => held[Number(at)] ?? '')
}

/** "The bank has:" and a list under it: each item says what the heading says. */
function joinLists(text: string): string {
  let heading = ''
  return text
    .split('\n')
    .map((line) => {
      if (/[:：]\s*$/.test(line)) heading = line
      else if (line.trim() === '') return line
      else if (/^\s*(?:[-*•]|\d[.)])\s/.test(line)) return `${heading} ${line}`
      else heading = ''
      return line
    })
    .join('\n')
}

export type ReplyRule =
  | 'disguised'
  | 'empty'
  | 'too-long'
  | 'internals'
  | 'name-token'
  | 'hidden-details'
  | 'other-booking'
  | 'number-or-day'
  | 'paper-state'
  | 'outcome'

/** The reply as it may be sent, or undefined when it may not. `booking` is the external child's one booking.
 * `refused` gets the name of the rule that dropped it, never the text. */
export function checkReply(
  raw: string,
  evidence: Evidence,
  booking: string | undefined,
  refused?: (rule: ReplyRule) => void
): string | undefined {
  const drop = (rule: ReplyRule): undefined => {
    refused?.(rule)
  }
  // Bold, italics and the like go first: a marker beside a word hides it from the patterns below.
  const reply = normal(raw)
    .replace(/(?<![\p{L}\p{N}*_~`])[*_~`]+(?=\S)|(?<=\S)[*_~`]+(?![\p{L}\p{N}*_~`])/gu, '')
    .trim()
  if (DISGUISED.test(reply)) return drop('disguised')
  if (reply === '') return drop('empty')
  if (reply.length > MAX_REPLY_CHARS) return drop('too-long')
  if (/<<\s*(?:DATA|END)|mortar__|"bookingId"/i.test(reply)) return drop('internals')

  // Only a name token the group used can turn back into a name. Any other token stays hidden.
  for (const token of reply.match(/\[[A-Z]+(?:_[A-Z]+)*_\d+\]/g) ?? []) {
    if (token.startsWith('[NAME_') && !evidence.names.has(token)) return drop('name-token')
  }
  const tokens: string[] = []
  const text = reply.replace(
    /\[NAME_\d+\]/g,
    (token) => `\uE200${String.fromCharCode(0xe300 + tokens.push(token) - 1)}`
  )
  const details = hideDetails(
    text.replace(/\[([A-Z]+)(?:_[A-Z]+)*_\d+\]/g, (_all, kind: string) => `(${kind.toLowerCase()} hidden)`)
  )
  const checked = hideNames(details, evidence.text)
  if ((checked.match(/\([a-z]+ hidden\)/g) ?? []).length > MAX_HIDDEN) return drop('hidden-details')

  if (booking !== undefined && (checked.match(/\bBK-?\s?\d+/gi) ?? []).some((id) => id.toUpperCase() !== booking))
    return drop('other-booking')
  // The child's own booking number is no claim, and Mortar's papers result does not repeat it.
  const claimed = withoutRefusedIc(checked, evidence.cases)
  const unnumbered = booking === undefined ? claimed : claimed.replace(new RegExp(booking, 'gi'), 'the booking')
  if (!numbersHold(unnumbered, evidence)) return drop('number-or-day')
  // shortcut: a decided word is matched to this turn's results as a whole, not to the booking a sentence names; match
  // it per booking if an internal answer ever mixes two cases up.
  for (const sentence of joinLists(claimed).split(/(?<=[.!?;。！？；])\s*|\n+|\bbut\b|\btetapi\b|但/i)) {
    if (!papersAgree(sentence, evidence)) return drop('paper-state')
    for (const clause of sentence.split(/[,，:：]|\b(?:and|so|because|dan|jadi|kerana)\b/i)) {
      if (OUTCOMES.some(([said, shown]) => claims(clause, said) && !reported(evidence.text, shown)))
        return drop('outcome')
    }
  }
  return checked.replace(/\uE200([\uE300-\uF8FF])/g, (_all, at: string) => tokens[at.charCodeAt(0) - 0xe300] ?? '')
}
