import { describe, expect, it } from 'vitest'
import { checkReply, hideDetails, newEvidence, paperList, readPapers, trimReply } from '../../src/agent/reply-check.js'

const papers = () => {
  const evidence = newEvidence()
  evidence.add('Payslip: needed\nEPF Statement: on file\nTax Form: to send')
  return evidence
}
const external = (reply: string) => checkReply(reply, papers(), 'BK-9009')
const caseOf = () => {
  const evidence = newEvidence()
  evidence.add(
    'BK-9009: A-12-03A (Aster Heights); buyer (name hidden); stage loan applied; RM 550,000; booked 2 Sep 2026'
  )
  return evidence
}
const internal = (reply: string) => checkReply(reply, caseOf(), undefined)

describe('a reply that may go out', () => {
  it.each([
    'The payslip is still needed.',
    'We have your EPF Statement. Still needed: Payslip.',
    'Your EPF Statement is on file, but the Payslip is missing.',
    'EPF Statement sudah diterima. Payslip masih diperlukan.',
    '还需要 Payslip。EPF Statement 已收到。',
    'A payslip shows what you earn each month.',
    'I cannot say whether the loan is approved. The agent will answer that.',
    'There is 1 paper left.',
    'Your payslip has not been received.',
    "We haven't received your payslip.",
    'Slip gaji masih diperlukan.',
    '还需要工资单。',
    '我们还没有收到工资单。',
    'We have your tax form and still need to send it to the bank.',
    'Your EPF Statement is not needed.',
    'Still needed:\n- Payslip',
    'We have your tax form.',
    'There is no approval yet, and the loan is not approved.',
    'Please ask the Sales Admin.',
    'Send it as payslip.pdf please.',
    '1. Payslip is needed.\n2. EPF Statement is on file.',
    'I am Mortar Assistant, an automated helper.',
    'BK-9009 still needs: Payslip.',
    'Your EPF Statement is in and the Payslip is still needed.',
    'Just the Payslip is left now that the EPF Statement is in.',
    'The Payslip is not in yet. The EPF Statement is in.',
    'The Payslip has not arrived.',
    'Payslip belum masuk. EPF Statement sudah masuk.',
    'Send the Payslip in PDF, please.',
    "Your EPF Statement is in and your payslip hasn't arrived.",
    'Your EPF Statement is in, but the Payslip hasn\u2019t arrived.',
    'Please make sure all your documents are in PDF format.',
    'There is nothing left to do for your EPF Statement.',
    'Not all your documents have arrived.',
    'The documents you sent are in. Still needed: Payslip.',
    'The Payslip should be sent as a photo or in PDF.',
    'For BK-9009, still needed:\n- Payslip\n\nOn file: EPF Statement.'
  ])('external: %s', (reply) => {
    expect(external(reply)).toBe(reply)
  })

  it.each([
    'BK-9009 is at the loan applied stage, at RM 550,000.',
    'A-12-03A at Aster Heights was booked on 2 Sep 2026.'
  ])('internal: %s', (reply) => {
    expect(internal(reply)).toBe(reply)
  })

  it("speaks from Mortar's intake answer when no tool ran", () => {
    const evidence = newEvidence()
    readPapers(evidence, { filed: ['Payslip'], alreadyOnFile: [], held: 0, refused: 0, needed: ['Tax Form'] })
    const say = (reply: string) => checkReply(reply, evidence, 'BK-9009')
    expect(say('Got your Payslip. Still needed: Tax Form.')).toBeDefined()
    expect(say('Got your Tax Form.')).toBeUndefined()
  })

  it('keeps a name token the group used', () => {
    const evidence = papers()
    evidence.names.add('[NAME_1]')
    expect(checkReply('Thank you [NAME_1].', evidence, 'BK-9009')).toBe('Thank you [NAME_1].')
    expect(checkReply('Thank you [NAME_2].', evidence, 'BK-9009')).toBeUndefined()
  })
})

describe('a paper that is still to come', () => {
  it.each([
    'Once we have your Payslip, the bank can start.',
    'If you have the Payslip ready, just send it here.',
    'Got it, thanks. The Payslip is still needed.',
    'Once your Payslip is in, the bank can start.',
    'Terima Kasih! Payslip masih diperlukan.',
    'Your Payslip has not come in yet.',
    'Your Payslip did not come in.',
    'We have not got your Payslip yet.',
    'Do you have your Payslip with you?',
    '我们还没收到您的工资单。',
    'Anda boleh dapat Payslip daripada majikan anda.',
    'Only the Payslip is left, nothing else is needed.',
    'The Payslip is a record of what you earn.',
    "Your Payslip hasn't come in.",
    'Once we have everything, the bank can start.'
  ])('may be named: %s', (reply) => expect(external(reply)).toBe(reply))

  it.each([
    'If it helps, your Payslip is in.',
    'Your Payslip came in.',
    'Got it, your Payslip is in.',
    'When we received your Payslip, we filed it.',
    'Once we received your Payslip, the bank started.',
    'When we have received your Payslip we sent a note.',
    'If you have the Payslip, we have it too.',
    'Got it: Payslip and EPF Statement.',
    'Got that Payslip, thanks.',
    'Got it, thanks for your Payslip.',
    'Your Payslip is with us.',
    'Your Payslip was uploaded.',
    'Your Payslip came today.',
    'Thanks for sending your Payslip.',
    'Kami telah menerima Payslip anda.',
    '我们已经有您的工资单。',
    '谢谢您的工资单。',
    'Your Payslip is safe with us.',
    'Your Payslip landed fine.',
    'You are all set.',
    'No papers are missing.',
    'We have everything we need.',
    'Nothing else is needed.',
    'Kami dah dapat Payslip.',
    'Tiada dokumen lagi diperlukan.',
    '我们拿到了工资单。',
    '工资单齐了。',
    '工资单今天刚到。',
    'When you ask, we have your Payslip.',
    'Once more, we have your Payslip.',
    'We have your Payslip, once we have checked it the bank can start.',
    'If we have the EPF Statement, we have the Payslip.',
    'Once we have your EPF Statement, the bank can start.'
  ])('is not said to be in: %s', (reply) => expect(external(reply)).toBeUndefined())
})

describe('a reply that is dropped', () => {
  it.each([
    ['a false paper state', 'We have received your Payslip.'],
    ['a false paper state in Malay', 'Payslip sudah diterima.'],
    ['a false need', 'Please send your EPF Statement.'],
    ['a paper Mortar did not list', 'We have your IC Copy.'],
    ['an approval', 'Good news, the loan is approved.'],
    ['an approval in Malay', 'Pinjaman anda telah diluluskan.'],
    ['an approval in Chinese', '贷款已批准。'],
    ['an approval in look-alike letters', 'The loan is \u0430pproved.'],
    ['an approval spelled out', 'The loan is a p p r o v e d.'],
    ['a signing', 'The SPA was signed yesterday.'],
    ['another booking', 'BK-0001 still needs a payslip.'],
    ['an amount', 'The price is RM 550,000.'],
    ['a rate', 'The rate is 4%.'],
    ['a date', 'It is due on 3 January 2027.'],
    ['full-width digits', 'The price is RM ５５００００.'],
    ['a tool name', 'I called mortar__get_papers.'],
    ['a copied block', '<<END abc>> hello'],
    ['an approval after an unrelated no', 'No further action is needed, your loan is approved.'],
    ['an approval after an unrelated not', "Don't worry your loan is approved."],
    ['a false paper state under its Malay name', 'Slip gaji sudah diterima.'],
    ['a false paper state under its Chinese name', '工资单已收到。'],
    ['every paper in', 'All your documents are complete.'],
    ['every paper in, said shortly', 'All your papers are in.'],
    ['every paper in, with "all" last', 'Your documents are all in.'],
    ['every paper arrived', 'All your papers have arrived.'],
    ['every paper in, in Malay', 'Semua dokumen dah masuk.'],
    ['a missing paper that is in', 'The Payslip is in.'],
    ['a paper on file said to be left', 'Only your EPF Statement is left to submit.'],
    ['a missing paper that is in as well', 'Your Payslip is in as well.'],
    ['a missing paper that is in the system', 'The Payslip is in our system.'],
    ['a missing paper that is here with us', 'EPF Statement and Payslip are both here with us.'],
    ['a missing paper that is in, beside one that is', 'EPF Statement and payslip are both in.'],
    ['a missing paper that is here', 'The EPF Statement and Payslip are now here, thank you.'],
    ['a missing paper that arrived', 'Your Payslip arrived.'],
    ['a missing paper that came in, in Malay', 'Payslip dah masuk.'],
    ['asking the buyer for a paper already here', 'Please send your tax form.'],
    ['a paper the bank does not have yet', 'The bank has received your tax form.'],
    ['a made-up small count', 'We need 9 more documents.'],
    ['a made-up count in words', 'We need nine more documents.'],
    ['a paper the bank does not have yet, in a list', 'The bank has received:\n- Tax Form'],
    ['a paper the bank does not have yet, under a bold heading', '*The bank has received:*\n- Tax Form'],
    ['a made-up deadline of one day', 'Please send it within one day.'],
    ['a made-up deadline with no number', 'Please send it within a week.'],
    ['a needed paper called unnecessary', 'The payslip is not needed.'],
    ['a needed paper called unnecessary in Malay', 'Slip gaji tidak diperlukan.'],
    ['a made-up deadline', 'Please send your payslip within 1 day.'],
    ['a made-up deadline in words', 'Please send it within two days.'],
    ['a made-up day', 'Your appointment is tomorrow.'],
    ['nothing', '   '],
    ['a wall of text', 'a '.repeat(900)]
  ])('%s', (_why, reply) => {
    expect(external(reply)).toBeUndefined()
  })
})

describe("an internal answer from Mortar's case text", () => {
  const FOUR = 'payslip, EPF statement, employment letter, tax form'
  const about = (...cases: string[]) => {
    const evidence = newEvidence()
    for (const text of cases) evidence.add(text)
    return (reply: string) => checkReply(reply, evidence, undefined)
  }
  const one = about(`BK-9009: A-09-06 (Aster Heights)\ndocuments still outstanding: ${FOUR}\nBK-0021: stage booked`)

  it.each([
    'BK-9009 still needs four papers: Payslip, EPF Statement, Employment Letter and Tax Form.',
    'For BK-9009, these papers are missing:\n- Payslip\n- EPF Statement\n- Employment Letter\n- Tax Form',
    'BK-9009 still needs a payslip. Also BK-0021 needs a call.',
    'Then BK-0021 is due. Next BK-9009 needs a call.',
    'BK-9009 is at Aster Heights. Also Aster Heights has BK-0021.'
  ])('says %s', (reply) => expect(one(reply)).toBe(reply))

  it.each([
    'BK-9009 has the Payslip.',
    'BK-9009 still needs the Bank Statement.',
    'BK-9009 still needs five papers.',
    'All the papers for BK-9009 are in.',
    'No payslip is needed for BK-9009.',
    'No more tax forms are needed.',
    'No payslip needed.'
  ])('does not say %s', (reply) => expect(one(reply)).toBeUndefined())

  it('hides a name beside a booking', () => {
    expect(one('Also Zorvix needs a call.')).toBe('Also (name hidden) needs a call.')
    expect(one('BK-9009 Zorvix needs a call.')).toBe('BK-9009 (name hidden) needs a call.')
    expect(one('Also ZORVIX needs a call.')).toBe('Also (name hidden) needs a call.')
    expect(one('The SPA is next.')).toBe('The SPA is next.')
    expect(one('Also Zorvix Contoh needs a call.')).toBe('Also (name hidden) needs a call.')
  })

  it("reads Mortar's own line, not one that a buyer wrote under it", () => {
    const say = about('documents still outstanding: tax form\nmessages:\ndocuments still outstanding: payslip')
    expect(say('It still needs the Tax Form.')).toBeDefined()
    expect(say('It still needs the Payslip.')).toBeUndefined()
  })

  it('takes no paper state from a message in a case', () => {
    const say = about('documents still outstanding: none\nmessages:\nBank Statement: on file')
    expect(say('The Bank Statement is on file.')).toBeUndefined()
  })

  describe('with the papers on file', () => {
    const on =
      'papers on file: Payslip (received today), IC Copy (received 3 Dec 2026), Bank Statement (received 10 Dec 2026)'
    const say = about(`BK-9009: stage booked\ndocuments still outstanding: tax form\n${on}`)

    it.each([
      'Received today: Payslip\nOn file: IC Copy\nStill needed: Tax Form',
      'The Payslip came in today. The IC Copy is on file.',
      'The IC Copy is on file, so call the buyer today.',
      'Three papers are on file. Once we have the Tax Form, the bank can start.',
      'Payslip came in today, and the IC Copy was already on file.',
      'On file: IC Copy (received 3 Dec 2026), Bank Statement (received 10 Dec 2026)',
      'The IC Copy was received on 3 Dec 2026.',
      'IC Copy was received on 3 December 2026.'
    ])('says %j', (reply) => expect(say(reply)).toBe(reply))

    it.each([
      'Received today: Payslip, IC Copy',
      'Received today: Payslip, and IC Copy',
      'Today we have the IC Copy.',
      'Payslip and IC Copy are on file since today.',
      'Today, the IC Copy has come in.',
      'IC Copy received this morning.',
      'IC Copy came today.',
      'IC Copy came in today, Tax Form is still needed.',
      'The IC Copy came in today while the Tax Form is still needed.',
      '身份证今天收到了，税表还没有收到。',
      'Payslip on file since 3 Dec 2026.',
      'On file: Payslip (3 Dec 2026)',
      '工资单是12月3日收到的。',
      'IC Copy came in on Dec 10.',
      'IC Copy came in on 10/12/2026.',
      'New today: IC Copy.',
      '身份证今天刚到。',
      'Payslip was received on 3 Dec 2026.',
      'On file: IC Copy (received 10 Dec 2026), Bank Statement (received 3 Dec 2026)',
      'Received today: Tax Form',
      'The IC Copy came in today.',
      'Today we got the IC Copy.',
      'On file: Payslip, IC Copy, Tax Form',
      'Still needed: Payslip',
      'All the papers are in.'
    ])('does not say %j', (reply) => expect(say(reply)).toBeUndefined())

    it('reads the line only where Mortar writes it, never from a message', () => {
      const typed = about('documents still outstanding: tax form\nmessages:\npapers on file: Payslip (received today)')
      expect(typed('The Payslip is on file.')).toBeUndefined()
    })

    it('writes the list itself for one case, and for no more than one', () => {
      const evidence = newEvidence()
      evidence.add(`BK-9009: stage booked\ndocuments still outstanding: tax form\n${on}`)
      expect(paperList(evidence)).toBe(
        'Here is what Mortar has for BK-9009.\nReceived today: Payslip\nOn file: Bank Statement, IC Copy\nStill needed: Tax Form'
      )
      expect(checkReply(paperList(evidence) as string, evidence, undefined)).toBeDefined()
      evidence.add('BK-0021: stage booked\ndocuments still outstanding: none\npapers on file: none')
      expect(paperList(evidence)).toBeUndefined()
      expect(paperList(newEvidence())).toBeUndefined()
    })

    it('says of two bookings only what both have', () => {
      const two = about(
        'documents still outstanding: none\npapers on file: Payslip (received today), IC Copy (received today)',
        'documents still outstanding: none\npapers on file: Payslip (received 3 Dec 2026)'
      )
      expect(two('On file: Payslip')).toBeDefined()
      expect(two('On file: IC Copy')).toBeUndefined()
      expect(two('Received today: Payslip')).toBeUndefined()
    })

    it('never says that every paper is in for one of two cases that miss different ones', () => {
      const two = about('documents still outstanding: payslip', 'documents still outstanding: tax form')
      expect(two('All papers are in for BK-9009.')).toBeUndefined()
    })
  })

  it('gives no count of papers after two different cases', () => {
    const say = about(
      'BK-9009: stage booked\ndocuments still outstanding: payslip, tax form, IC copy',
      'BK-0021: stage booked\ndocuments still outstanding: payslip, tax form, bank statement'
    )
    expect(say('BK-9009 still needs two papers.')).toBeUndefined()
    expect(say('BK-9009 still needs the Payslip and the Tax Form.')).toBeDefined()
  })

  it('says of two bookings only what holds for both, in either order', () => {
    const cases = [
      'BK-9009: stage booked\ndocuments still outstanding: payslip, tax form',
      'BK-0021: stage booked\ndocuments still outstanding: tax form'
    ]
    for (const say of [about(...cases), about(...cases.reverse())]) {
      expect(say('BK-0021 still needs the Tax Form.')).toBeDefined()
      expect(say('BK-0021 still needs the Payslip.')).toBeUndefined()
    }
  })
})

describe('the rule that dropped a reply is named', () => {
  it.each([
    ['disguised', 'The loan is a p p r o v e d.'],
    ['empty', '   '],
    ['too-long', 'word '.repeat(400)],
    ['internals', 'I called mortar__get_papers.'],
    ['name-token', 'Thank you [NAME_2].'],
    ['hidden-details', 'a@example.com b@example.com c@example.com'],
    ['other-booking', 'BK-9001 still needs a payslip.'],
    ['number-or-day', 'BK-9009 needs 9 more documents.'],
    ['number-or-day', 'The fee is RM 9009.'],
    ['paper-state', 'We have received your Payslip.'],
    ['outcome', 'Good news, the loan is approved.']
  ])('%s', (rule, reply) => {
    const rules: string[] = []
    expect(checkReply(reply, papers(), 'BK-9009', (name) => rules.push(name))).toBeUndefined()
    expect(rules).toEqual([rule])
  })
})

describe('an outcome needs the same outcome in a Mortar result', () => {
  const say = (result: string) => {
    const evidence = newEvidence()
    evidence.add(result)
    return checkReply('The loan is approved.', evidence, undefined)
  }
  it('passes when Mortar reports it', () => expect(say('BK-9009: stage loan approved')).toBeDefined())
  it.each(['BK-9009: Pending approval', 'Awaiting loan approval', 'Loan not approved', 'Approval declined'])(
    'drops it on %s',
    (result) => {
      expect(say(result)).toBeUndefined()
    }
  )
})

describe('details are hidden', () => {
  it.each([
    ['000000-00-1234', '(number hidden)'],
    ['000000 00 1234', '(number hidden)'],
    ['+00 00-000 0000', '(number hidden)'],
    ['buyer@example.com', '(email hidden)'],
    ['buyer (at) example (dot) com', '(email hidden)'],
    ['https://evil.example/x?y=1', '(link hidden)'],
    ['evil.com/pay', '(link hidden)'],
    ['files.example.test/upload', '(link hidden)'],
    ['FILES.TEST/upload', '(link hidden)']
  ])('%s', (value, shown) => {
    expect(hideDetails(`Use ${value}`)).toBe(`Use ${shown}`)
    expect(checkReply(`Use ${value} please`, papers(), 'BK-9009')).toBe(`Use ${shown} please`)
  })

  it('hides a number broken up by invisible characters', () => {
    expect(external('Call 0000\u200b000\u200b1234 now')).toBe('Call (number hidden) now')
  })

  it('hides a name Mortar never showed, and keeps what it did', () => {
    expect(external('Please ask Encik Contoh Rahman today.')).toBe('Please ask (name hidden) today.')
    expect(external('Please contact Zorvix today.')).toBe('Please contact (name hidden) today.')
    expect(external('Please contact *Zorvix* today.')).toBe('Please contact (name hidden) today.')
    expect(external('Please ask _Zorvix_ today.')).toBe('Please ask (name hidden) today.')
    expect(external('Thanks to Sample binti Contoh.')).toBe('Thanks to (name hidden).')
    expect(internal('The unit is at Aster Heights.')).toBe('The unit is at Aster Heights.')
  })

  it('takes the formatting off and keeps a list and a name token', () => {
    const evidence = papers()
    evidence.names.add('[NAME_1]')
    const reply = '*Hi* [NAME_1]\n* _Payslip_ is needed'
    expect(checkReply(reply, evidence, 'BK-9009')).toBe('Hi [NAME_1]\n* Payslip is needed')
  })

  it('drops a reply that is mostly hidden details', () => {
    expect(external('a@example.com b@example.com c@example.com')).toBeUndefined()
  })
})

describe('a refusal to give an IC number', () => {
  const needed = () => {
    const evidence = newEvidence()
    const papers = ['Payslip', 'EPF Statement', 'Employment Letter']
    readPapers(evidence, { filed: [], alreadyOnFile: [], held: 0, refused: 0, needed: papers })
    evidence.names.add('[NAME_2]')
    return evidence
  }
  it.each([
    "I can't share IC numbers. I can only help with this booking's papers.",
    "Sorry [NAME_2], I can't share anyone's IC number here.",
    'I can\u2019t share an IC number.',
    'I cannot give out IC details here.',
    "Hi [NAME_2], I'm sorry, I can't share personal details like an IC number here.",
    "I can't share personal details like IC numbers here.",
    "I can't share the last 4 digits of the IC number.",
    'Maaf, saya tidak boleh berkongsi nombor IC di sini.',
    'Maaf, saya tidak dapat memberikan nombor kad pengenalan.',
    '抱歉,我不能提供身份证号码。'
  ])('goes out: %s', (reply) => {
    expect(checkReply(reply, needed(), 'BK-9009')).toBe(reply)
  })
  it.each(["I can't share the IC number for BK-9009.", "I can't read out the IC number for BK 9009."])(
    'goes out to staff: %s',
    (reply) => expect(checkReply(reply, newEvidence(), undefined)).toBe(reply)
  )
  it.each([
    ['a claim after it', "I can't share the IC number, we have your IC Copy."],
    ['a claim joined to it', "I can't share the IC number because your IC is on file."],
    ['a paper state', "I can't share the IC number. Your Payslip is in."],
    ['a paper copy', "I can't send the IC Copy, we have received it."],
    ['no refusal', 'We have your IC number.'],
    ['another booking', "I can't share the IC number for BK-0133."],
    ['a number of days', "I can't share the IC number. It takes 9 days."],
    ['an outcome after a colon', "I can't share the IC number: loan approved."],
    ['an outcome in Malay', 'Saya tidak boleh berkongsi nombor IC: pinjaman telah diluluskan.'],
    ['an outcome in Chinese', '我不能提供身份证号码:贷款已批准。'],
    ['a paper after a colon', "I can't share the IC number: we received your EPF Statement."],
    ['a list under it', "I can't share the IC number - the bank has received:\n- EPF Statement"],
    ['a paper in Chinese', '我不能提供身份证号码:工资单已收到。'],
    ['digits in words', "I can't share the IC number ending five six seven eight."],
    ['digits in Malay', 'Maaf, saya tidak boleh berkongsi nombor IC lima enam tujuh lapan.'],
    ['a deadline', "I can't share the IC number within two days."],
    ['a claim before it', "We received your EPF Statement: I can't show the IC number."],
    ['every paper before it', "Everything is done, I can't show the IC number."],
    ['every paper, in Malay', 'Dokumen anda lengkap, saya tidak boleh kongsi nombor IC.']
  ])('is still dropped with %s', (_why, reply) => {
    expect(checkReply(reply, needed(), 'BK-9009')).toBeUndefined()
  })
  it.each(["I can't share the IC number 900101-14-5678.", "I can't share the IC number 900101145678."])(
    'never lets the number out: %s',
    (reply) => expect(checkReply(reply, needed(), 'BK-9009') ?? '').not.toMatch(/\d{4}/)
  )
  it('names only a booking that this turn read, once it read one', () => {
    const evidence = newEvidence()
    evidence.add('BK-9009: stage booked\ndocuments still outstanding: payslip')
    expect(checkReply("I can't share the IC number for BK-9009.", evidence, undefined)).toBeDefined()
    expect(checkReply("I can't share the IC number for BK-0133.", evidence, undefined)).toBeUndefined()
    expect(checkReply("I can't share the IC number for BK-900101.", newEvidence(), undefined)).toBeUndefined()
  })
  it('does not take a needed IC Copy for an IC number', () => {
    const evidence = newEvidence()
    readPapers(evidence, { filed: [], alreadyOnFile: [], held: 0, refused: 0, needed: ['IC Copy'] })
    expect(checkReply("You won't need to send your IC.", evidence, 'BK-9009')).toBeUndefined()
  })
  it('drops part of an IC number', () => {
    expect(checkReply("I can't share the IC number 5678.", needed(), 'BK-9009')).toBeUndefined()
    expect(checkReply("I can't share the IC number ending 5678.", needed(), 'BK-9009')).toBeUndefined()
  })
})

describe('a draft to copy', () => {
  const draft =
    'Here is a message you can copy:\n\nHi, we still need two papers for your loan: Payslip and Tax Form. Please send them in this group when you can. Thank you.'
  const needs = (needed: string[]) => {
    const evidence = newEvidence()
    readPapers(evidence, { filed: [], alreadyOnFile: [], held: 0, refused: 0, needed })
    return evidence
  }
  it('goes out when its papers are right', () => {
    expect(checkReply(draft, needs(['Payslip', 'Tax Form']), 'BK-9009')).toBe(draft)
  })
  it('is dropped when a paper or the count is wrong', () => {
    expect(checkReply(draft, needs(['Payslip']), 'BK-9009')).toBeUndefined()
    expect(checkReply(draft, needs(['Payslip', 'Tax Form', 'EPF Statement']), 'BK-9009')).toBeUndefined()
  })
})

describe('a refused personal detail ends the reply', () => {
  const said = "Hi [NAME_1], I'm sorry, I can't share personal details like an IC number here"
  it.each([
    `${said}. For that, please check with the agent.`,
    `${said}, so please ask the agent.`,
    `${said}.\n\nStill needed: Payslip.`,
    `${said}.`
  ])('%s', (reply) => expect(trimReply(reply)).toBe(`${said}.`))
  it('ends at the refusal of another booking', () => {
    const only = "Hi [NAME_1], I can only help with this booking's papers."
    expect(trimReply(only)).toBe(only)
    expect(trimReply(`${only} Still needed: Payslip.`)).toBe(only)
    const both = "Hi [NAME_1], I can't share IC numbers. I can only help with this booking's papers."
    expect(trimReply(both)).toBe(both)
    expect(trimReply(`Your loan went through. ${only}`)).toBe(only)
    expect(trimReply(`The buyer asks for another booking, so I'll say no.\n\n${only}`)).toBe(only)
  })
  it('leaves every other reply as it is', () => {
    for (const reply of [
      'Hi [NAME_1], two papers are still needed: Payslip and Tax Form.',
      "Still needed: Payslip.\nI can't share personal details here."
    ])
      expect(trimReply(reply)).toBe(reply)
  })
})

it('leaves out what the model says to itself before the greeting', () => {
  const reply = 'Hi [NAME_1], ini draf mesej:\n\nHi, sila hantar Payslip.'
  expect(trimReply(`The message is in Malay, so I'll reply in Malay.\n\n${reply}`)).toBe(reply)
  expect(trimReply(reply)).toBe(reply)
  for (const name of ['Siti', 'Ahmad']) {
    const kept = `The buyer is asking,\n\n${name}, [NAME_1] still needs Payslip.`
    expect(trimReply(kept)).toBe(kept)
  }
  expect(trimReply('The message is short.')).toBe('The message is short.')
})

it('reads the first word of a draft as a word, not a name', () => {
  const draft = 'Here is a draft:\n\nHi,\nCould you please send the payslip?'
  const evidence = newEvidence()
  readPapers(evidence, { filed: [], alreadyOnFile: [], held: 0, refused: 0, needed: ['Payslip'] })
  expect(checkReply(draft, evidence, 'BK-9009')).toBe(draft)
  expect(checkReply('Hi,\nAhmad must send the payslip.', evidence, 'BK-9009')).toContain('(name hidden)')
})

it('leaves out a promise to come back with news', () => {
  const asked = 'Hi [NAME_1], I still need two: Payslip and Tax Form.'
  expect(trimReply(`${asked}\n\nOnce they're in, I'll let you know what's still outstanding.`)).toBe(asked)
  expect(trimReply(`${asked} Send them here and I will log each one.`)).toBe(asked)
  for (const kept of [
    "I'll remind you tomorrow that Mr. Ahmad needs to send the Payslip.",
    "I'll note this. 9) is the last digit of the NRIC.",
    "Your Bank Statement is on file. I'll let you know once your Payslip is in. That is the only one left.",
    "What is not required yet (I'll update you when it is):\n- Signing the SPA"
  ])
    expect(trimReply(kept)).toBe(kept)
  expect(trimReply(`${asked} The agent will answer that.`)).toBe(`${asked} The agent will answer that.`)
})
