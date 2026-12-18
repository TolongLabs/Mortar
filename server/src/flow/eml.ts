/** A draft email as an `.eml` file: marked unsent so a mail app opens it as a draft; nothing is sent from here. */
export interface EmlAttachment {
  name: string
  mime: string
  bytes: Uint8Array
}

/** One header value on one line: CR and LF removed so a value can never start another header. */
export const headerValue = (v: string) => v.replace(/[\r\n]+/g, ' ').trim()

const ascii = (v: string) => /^[\x20-\x7e]*$/.test(v)
/** RFC 2047 encoded word for a non-ASCII header value. */
const encodedWord = (v: string) => (ascii(v) ? v : `=?UTF-8?B?${Buffer.from(v, 'utf8').toString('base64')}?=`)

/** Lines of 76 characters, as mail expects. */
const wrap = (b64: string) => b64.replace(/(.{76})/g, '$1\r\n')

/** A file name safe on any disk: letters, digits, dot, dash and underscore only; made unique among `taken`. */
export function safeName(fileName: string, taken: Set<string>): string {
  const base = fileName.split(/[\\/]/).pop() ?? ''
  let clean = base
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^[._]+/, '')
    .slice(-80)
  if (!clean) clean = 'paper'
  const dot = clean.lastIndexOf('.')
  const stem = dot > 0 ? clean.slice(0, dot) : clean
  const ext = dot > 0 ? clean.slice(dot) : ''
  let name = clean
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem}-${n}${ext}`
  taken.add(name.toLowerCase())
  return name
}

/**
 * An attachment's name from its paper kind and the file's real extension only. The file name itself is
 * never kept, so a name shaped like an IC number cannot reach the mail headers or the zip.
 */
export function paperName(label: string, fileName: string, taken: Set<string>): string {
  const base = fileName.split(/[\\/]/).pop() ?? ''
  const dot = base.lastIndexOf('.')
  const rawExt = dot > 0 ? base.slice(dot + 1) : ''
  const ext = /^[A-Za-z0-9]{1,10}$/.test(rawExt) ? `.${rawExt.toLowerCase()}` : ''
  const stem = label.replace(/[^A-Za-z0-9]+/g, ' ').trim() || 'Paper'
  let name = `${stem}${ext}`
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${stem} ${n}${ext}`
  taken.add(name.toLowerCase())
  return name
}

export function buildEml(
  draft: { to: string; subject: string; body: string },
  attachments: EmlAttachment[],
  boundary = `mortar-${crypto.randomUUID()}`
): string {
  const lines = [
    'X-Unsent: 1',
    ...(draft.to ? [`To: ${headerValue(draft.to)}`] : []),
    `Subject: ${encodedWord(headerValue(draft.subject))}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap(Buffer.from(draft.body, 'utf8').toString('base64'))
  ]
  for (const a of attachments) {
    lines.push(
      `--${boundary}`,
      `Content-Type: ${headerValue(a.mime)}; name="${a.name}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${a.name}"`,
      '',
      wrap(Buffer.from(a.bytes).toString('base64'))
    )
  }
  lines.push(`--${boundary}--`, '')
  return lines.join('\r\n')
}
