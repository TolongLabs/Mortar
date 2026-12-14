// Disposable recordings and full smoke runs stand in for the live email.
export async function postBankerRequest(request) {
  const { message, event } = await request('/api/messages', {
    bookingId: 'BK-9001',
    senderRole: 'banker',
    senderName: 'Kelvin Teo',
    body: 'Hi Mei Ling, Apex credit team checking Raymond Tan application. Still need latest 3 months slip gaji ah, current one only got June. Can get from buyer asap?'
  })
  if (
    !message?.id ||
    event?.messageId !== message.id ||
    event.bookingId !== 'BK-9001' ||
    event.applicationId !== 'APP-9001-1' ||
    event.kind !== 'documents_requested' ||
    event.document !== 'payslip' ||
    event.status !== 'provisional'
  ) {
    throw new Error('expected a provisional Apex Bank payslip request from the banker message')
  }
  return event.id
}
