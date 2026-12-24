/** A question that names a shape gets that tool named for it. */
import { describe, expect, test } from 'bun:test'
import { shapeAsked } from '../shape'

describe('shapeAsked', () => {
  test.each([
    ['Plan my week as a timeline', 'form timeline'],
    ['Make that a swimlane by desk', 'form lanes'],
    ['Draw the flow as a flowchart', 'form flow'],
    ['Give me a mind map of the causes', 'form map'],
    ['Put my stalled bookings in a 2x2 by value', 'form matrix'],
    ['Sort them two by two', 'form matrix'],
    ['Write me a handover memo for my open cases', 'show_document'],
    ['Prepare an agenda for Monday', 'show_document'],
    ['Shorten the memo to three lines', 'show_document'],
    ['What if signings go 20% faster over the next 6 months?', 'show_what_if'],
    ['What if new bookings slow down by 10 percent?', 'show_what_if']
  ])('%s', (question, tool) => expect(shapeAsked(question)).toContain(tool))

  test.each([
    'Which bank is slowest?',
    'What if the buyer of BK-0042 withdraws?',
    'How many bookings do I have?',
    'What did the valuation report say?',
    'Tell me the week in words, not as a timeline',
    "I don't need a memo, just give me the report date"
  ])('nothing for: %s', (question) => expect(shapeAsked(question)).toBe(''))
})
