import { expect, it } from 'vitest'
import { readBookingText } from '../bookingText'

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
    kind: 'create',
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
