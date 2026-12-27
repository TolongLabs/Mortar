import { expect, it } from 'vitest'
import { readBookingRows, readBookingText } from '../bookingText'

it.each([
  'Open up a booking for Gin',
  'Open a booking for Gin',
  'Create a booking for Gin',
  'Can you add a new booking for Gin?'
])('prefills a buyer from %s', (text) =>
  expect(readBookingText(text)).toEqual({ kind: 'create', fields: { buyerName: 'Gin' } })
)

it.each([
  'New booking',
  'Import a booking',
  'Please create a booking',
  'Open a new booking',
  'Create a new case',
  'Create this booking',
  'Import this as a new case'
])('starts without details for %s', (text) => expect(readBookingText(text)).toEqual({ kind: 'create', fields: {} }))

it.each([
  'What do I need to create a booking?',
  'What data is needed to create a booking?',
  'What is required for a new booking?',
  'How do I add a new booking?',
  'What fields are required for a new booking?'
])('answers %s without starting a draft', (text) => expect(readBookingText(text)?.kind).toBe('help'))

it.each([
  'open BK-9009',
  'open Gin’s booking',
  'Open booking BK-9009',
  'open the booking for Gin',
  'Open a booking for BK-9009',
  'Do not create a booking for Gin',
  'I don’t want to add a booking',
  'Show new bookings',
  'Which buyer booked unit A-18-06?',
  'Unit A-18-06 buyer details?',
  'Unit A-18-06',
  'Price 400000 income 8200',
  'Add a note to the booking'
])('leaves %s to the assistant', (text) => expect(readBookingText(text)).toBeNull())

const lines = ['Unit A-18-06', 'Buyer Gin Tan', 'Price RM 480,000', 'Booked 24/12/2026', 'Income RM 8,200']
it.each([
  'Create a booking for Gin:\nUnit A-18-06',
  'Unit A-18-06\nBuyer Gin\nImport this as a new case.',
  'Unit\tBuyer\nA-18-06\tGin\nCreate this booking'
])('handles a command above or below the data', (text) => {
  expect(readBookingText(text)).toEqual({ kind: 'create', fields: { unit: 'A-18-06', buyerName: 'Gin' } })
})
it.each(['\n', ' ', ', '])('reads fields separated by %j', (separator) => {
  expect(readBookingText(lines.join(separator))).toEqual({
    kind: 'suggest',
    fields: {
      unit: 'A-18-06',
      buyerName: 'Gin Tan',
      priceRm: 'RM 480,000',
      bookingDate: '24/12/2026',
      grossMonthlyIncomeRm: 'RM 8,200'
    }
  })
})

it('reads fields after the command and preserves multiword values', () => {
  expect(
    readBookingText(
      'Create a booking for Gin Tan, Unit: A-18-06; IC=000000-00-0001 Phone: +60 00-000 0001 Financing: Bank Loan'
    )?.fields
  ).toEqual({
    buyerName: 'Gin Tan',
    unit: 'A-18-06',
    ic: '000000-00-0001',
    phone: '+60 00-000 0001',
    financing: 'Bank Loan'
  })
})

it.each([',', '\t'])('reads one pasted spreadsheet row with %j as delimiter', (delimiter) => {
  const header =
    'Unit No,Purchaser Name,IC Number,Age,Phone,SPA Price (RM),Booking Date,Gross Monthly Income (RM),Monthly Commitments (RM),Properties Owned,Sales Agent,Solicitor,Financing'
  const row = [
    'A-18-06',
    'Gin Tan',
    '000000-00-0001',
    '30',
    '+60 00-000 0001',
    '"480,000"',
    '24/12/2026',
    '8200',
    '300',
    '1',
    'Agent A',
    'Firm B',
    'Bank Loan'
  ]
  expect(readBookingText(header.split(',').join(delimiter) + '\n' + row.join(delimiter))?.fields).toEqual({
    unit: 'A-18-06',
    buyerName: 'Gin Tan',
    ic: '000000-00-0001',
    age: '30',
    phone: '+60 00-000 0001',
    priceRm: '480,000',
    bookingDate: '24/12/2026',
    grossMonthlyIncomeRm: '8200',
    monthlyCommitmentsRm: '300',
    propertiesOwned: '1',
    salesOwner: 'Agent A',
    legalFirm: 'Firm B',
    financing: 'Bank Loan'
  })
})

it.each([
  'Do not create a booking\nUnit A-18-06\nBuyer Gin',
  'Create a booking, separate from BK-9009\nUnit A-18-06\nBuyer Gin',
  'Unit,Buyer\nA-18-06,Gin\nA-18-07,Tan',
  'Unit,Buyer,Purchaser\nA-18-06,Gin,Tan',
  'Create booking for Gin Buyer: Tan',
  'Buyer Gin Unit A-18-06 Buyer Tan'
])('stops ambiguous data without echoing values', (text) => {
  const result = readBookingText(text)
  expect(result?.error).toBeTruthy()
  expect(result?.error).not.toContain('Gin')
  expect(result?.fields).toEqual({})
})

it('reads RM-labelled fields separated by a colon or an equals sign', () => {
  expect(
    readBookingText('Buyer: Gin Tan, Unit: A-18-06, SPA Price (RM): RM 480,000, Gross Monthly Income (RM)=RM 8,200')
      ?.fields
  ).toEqual({
    buyerName: 'Gin Tan',
    unit: 'A-18-06',
    priceRm: 'RM 480,000',
    grossMonthlyIncomeRm: 'RM 8,200'
  })
})

it('keeps a quoted CSV buyer name that contains the delimiter', () => {
  expect(readBookingText('Unit,Buyer,SPA Price (RM)\nA-18-06,"Gin, Tan","480,000"')?.fields).toEqual({
    unit: 'A-18-06',
    buyerName: 'Gin, Tan',
    priceRm: '480,000'
  })
})

it.each([
  'New booking count this month?',
  'Which documents are needed for a new booking?',
  'Unit A-18-06 buyer wants to cancel',
  'I don’t understand why\nthe buyer thinks the price is wrong',
  'For BK-9009\ncan the buyer change the date?'
])('leaves ordinary questions and updates in chat', (text) => expect(readBookingText(text)).toBeNull())

it('keeps labelled data local even with an introduction and a trailing question', () => {
  expect(
    readBookingText(
      'Here is a booking:\nUnit A-18-06\nBuyer Gin Price Tan\nIC 000000-00-0001\nSolicitor Lim Law Firm LLP\nUnknown detail\nDate 24/12/2026\nCan you check this?'
    )
  ).toEqual({
    kind: 'suggest',
    fields: {
      unit: 'A-18-06',
      buyerName: 'Gin Price Tan',
      ic: '000000-00-0001',
      legalFirm: 'Lim Law Firm LLP',
      bookingDate: '24/12/2026'
    }
  })
})

it.each([',', '\t'])('uses sheet aliases for an embedded table', (separator) => {
  const data = 'Buyer,Contact,Salary,Date,Bank\nGin,+60 00-000 0001,8200,24/12/2026,Sample Bank'.replaceAll(
    ',',
    separator
  )
  expect(readBookingText('Please help:\n' + data + '\nWhat is missing?')).toEqual({
    kind: 'suggest',
    fields: {
      buyerName: 'Gin',
      phone: '+60 00-000 0001',
      grossMonthlyIncomeRm: '8200',
      bookingDate: '24/12/2026',
      bankApplied: 'Sample Bank'
    }
  })
})

it('intercepts contact details even without a buyer name or unit', () => {
  expect(readBookingText('Here are the details:\nIC 000000-00-0001\nContact +60 00-000 0001')?.kind).toBe('suggest')
})

it.each(['Can you open up a booking for Gin?', 'I want to create a booking', 'Book unit A-18-06 for Gin'])(
  'opens directly for %s',
  (text) => expect(readBookingText(text)?.kind).toBe('create')
)

it('reads a plain booking instruction', () =>
  expect(readBookingText('Book unit A-18-06 for Gin')?.fields).toEqual({ unit: 'A-18-06', buyerName: 'Gin' }))

it.each([
  'Unit A-18-06 buyer status',
  'Buyer Lim financing status',
  'Name every buyer waiting on a bank',
  'Unit, buyer, and price for Lim'
])('passes through %s', (text) => expect(readBookingText(text)).toBeNull())

it('stops single-line data mixed with a lookup locally', () => {
  expect(readBookingText('Unit A-18-06, Buyer Gin, IC 000000-00-0001, separate from BK-9009')?.error).toBeTruthy()
})

it('reads uploaded numeric values and date cells', () => {
  expect(
    readBookingRows([
      ['Bookings'],
      ['Unit', 'Buyer', 'Price', 'Date'],
      ['A-18-06', 'Gin', 480000, new Date('2026-12-24')]
    ])
  ).toEqual({
    kind: 'suggest',
    fields: { unit: 'A-18-06', buyerName: 'Gin', priceRm: '480000', bookingDate: '2026-12-24' }
  })
})
it('rejects unsupported uploads locally', () => {
  expect(readBookingRows([['unknown'], ['Gin']]).error).toBeTruthy()
  expect(
    readBookingRows([
      ['Unit', 'Buyer'],
      ['A-18-06', 'Gin'],
      ['A-18-07', 'Tan']
    ]).error
  ).toBeTruthy()
})

it('keeps a table without buyer or unit fields local', () => {
  expect(readBookingText('IC,Phone\n000000-00-0001,+60 00-000 0001')?.kind).toBe('suggest')
})

it('protects single-line data with an introductory note and a booking ID', () => {
  expect(readBookingText('Compare BK-9009 with Unit A-18-06, Buyer Gin, IC 000000-00-0001')?.error).toBeTruthy()
})

it('keeps names and firms intact in a flattened message', () => {
  expect(readBookingText('Unit A-18-06 Buyer Gin Price Tan Solicitor Lim Law Firm LLP')?.fields).toEqual({
    unit: 'A-18-06',
    buyerName: 'Gin Price Tan',
    legalFirm: 'Lim Law Firm LLP'
  })
})

it.each([
  'Can you help me create a booking for Gin?',
  'Please make a new booking for Gin',
  "I'd like to open up a booking for Gin",
  'I would like to create a booking for Gin please'
])('understands a conversational request: %s', (text) => {
  expect(readBookingText(text)).toEqual({ kind: 'create', fields: { buyerName: 'Gin' } })
})

it('distinguishes asking for a booking from a note about one', () => {
  const fields = { buyerName: 'Gin', unit: 'A-18-06' }
  expect(readBookingText('Create a booking for Gin at unit A-18-06')).toEqual({ kind: 'create', fields })
  expect(readBookingText('Gin wants to book unit A-18-06')).toEqual({ kind: 'suggest', fields })
  expect(readBookingText('Can you book A-18-06 for Gin?')).toEqual({ kind: 'create', fields })
})

it.each([
  'Here is a booking:\nUnit A-18-06, Buyer Gin, IC 000000-00-0001, Phone +60 00-000 0001',
  'IC: 000000-00-0001, Phone: +60 00-000 0001',
  'Unit A-18-06 IC 000000-00-0001',
  'Here is the IC: 000000-00-0001'
])('keeps pasted identifiers in a local suggestion: %s', (text) => {
  expect(readBookingText(text)).toMatchObject({ kind: 'suggest', fields: { ic: '000000-00-0001' } })
})

it('keeps a comparison with a flat booking row out of the assistant', () => {
  const result = readBookingText('Compare BK-9009:\nUnit A-18-06, Buyer Gin, IC 000000-00-0001, Phone +60 00-000 0001')
  expect(result?.error).toBeTruthy()
  expect(result?.fields).toEqual({})
})

it.each(['Who needs an IC copy?', 'Phone number for BK-9009?', 'Can the buyer change the date?'])(
  'still answers queries without pasted contacts: %s',
  (input) => {
    expect(readBookingText(input)).toBeNull()
  }
)

it.each([
  'Which buyer booked unit A-18-06 and which bank did they apply to?',
  'Unit A-18-06, buyer status?',
  'Unit A-18-06 has an issue.\nBuyer Lim wants to cancel.',
  'Unit, buyer, price for BK-9009?\nStatus?'
])('does not offer a booking for an existing-case query: %s', (text) => expect(readBookingText(text)).toBeNull())

it('keeps blank outer TSV cells and understands the Booked header', () => {
  expect(readBookingText('Unit\tBuyer\tBooked\tPhone\n\tGin\t24/12/2026\t')).toEqual({
    kind: 'suggest',
    fields: { buyerName: 'Gin', bookingDate: '24/12/2026' }
  })
})

it.each([
  'Is unit A-18-06 price RM 480,000?',
  'Buyer Lim wants to cancel.\nSolicitor has not sent the SPA.',
  'Who had no contact 10 days ago?'
])('preserves ordinary chat intent for %s', (text) => expect(readBookingText(text)).toBeNull())

it('preserves blank outer header cells and trims the trailing instruction', () => {
  expect(readBookingText('Unit\tBuyer\t\nA-18-06\tGin\t\n  Create this booking')).toEqual({
    kind: 'create',
    fields: { unit: 'A-18-06', buyerName: 'Gin' }
  })
})
