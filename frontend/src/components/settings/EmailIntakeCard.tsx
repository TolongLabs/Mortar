import { useState } from 'react'
import { fetchEmailIntake, type EmailSettings } from '@/lib/api'
import { SENDER_ROLE_LABELS } from '@/components/bookings/labels'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ACTIONS, CardShell, Code, ConfirmDialog, Copy, NOTE, ROW, ROWS, Section } from './parts'

const reasons = {
  too_large: 'Over 1 MB',
  unknown_sender: 'Unknown Sender',
  no_booking: 'No Matching Booking',
  not_read: 'PDF Not Read'
}

function SenderForm({
  item,
  run
}: {
  item?: EmailSettings['rejects'][number]
  run: (method: string, suffix: string, body: FormData) => Promise<boolean>
}) {
  const id = item?.id ?? 'sender'
  return (
    <form
      className="flex min-w-0 flex-wrap items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault()
        const form = e.currentTarget
        const body = new FormData(form)
        if (item) await run('POST', '/rejects/' + id + '/record', body)
        else if (await run('PUT', '/senders', body)) form.reset()
      }}
    >
      {!item && (
        <div className="flex min-w-0 flex-1 basis-40 flex-col gap-2">
          <Label htmlFor="sender-email">Email Address</Label>
          <Input required id="sender-email" type="email" name="address" maxLength={254} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 basis-32 flex-col gap-2">
        <Label htmlFor={id + '-name'}>Display Name</Label>
        <Input required id={id + '-name'} name="name" maxLength={300} defaultValue={item?.fromName ?? ''} />
      </div>
      {/* A gap, not a margin: Radix adds a hidden select after the trigger inside a form. */}
      <div className="flex min-w-0 flex-1 basis-32 flex-col gap-2">
        <Label htmlFor={id + '-role'}>Sender Role</Label>
        <Select name="role" defaultValue={item ? 'banker' : 'buyer'}>
          <SelectTrigger id={id + '-role'} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(SENDER_ROLE_LABELS).map(([role, label]) => (
              <SelectItem key={role} value={role}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" variant="secondary" className="h-10">
        {item ? 'Add Sender And Record' : 'Save Sender'}
      </Button>
    </form>
  )
}

export function EmailIntakeCard() {
  const [data, setData] = useState<EmailSettings>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [confirm, ask] = useState<'Replace Key' | 'Turn Off' | null>(null)
  async function run(method = 'GET', suffix = '', body?: FormData) {
    setBusy(true)
    setFailure('')
    try {
      const result = await fetchEmailIntake(suffix, {
        method,
        body: body && JSON.stringify(Object.fromEntries(body))
      })
      setData(result)
      return true
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Could not update email intake.')
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <CardShell
      title="Email Intake"
      status={data && { tone: data.enabled ? 'positive' : 'neutral', word: data.enabled ? 'On' : 'Off' }}
      about="Record emails from known senders when they copy your intake address and include a booking ID."
    >
      {failure && (
        <p role="alert" className="text-[13px] leading-[18px] text-v2-danger-fg">
          {failure}
        </p>
      )}
      {data?.locked && <p className={NOTE}>Set by the server</p>}
      <div className={ACTIONS}>
        {data && !data.locked && (
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => (data.enabled ? ask('Replace Key') : void run('POST'))}
          >
            {data.enabled ? 'Replace Key' : 'Create Key'}
          </Button>
        )}
        <Button variant="secondary" disabled={busy} onClick={() => run()}>
          {data ? 'Refresh List' : 'Manage Email Intake'}
        </Button>
        {data && !data.locked && data.enabled && (
          <Button variant="destructive" disabled={busy} onClick={() => ask('Turn Off')}>
            Turn Off
          </Button>
        )}
      </div>
      <ConfirmDialog
        action={confirm}
        destructive={confirm === 'Turn Off'}
        onClose={() => ask(null)}
        onConfirm={() => {
          ask(null)
          void run(confirm === 'Replace Key' ? 'POST' : 'DELETE')
        }}
      >
        {confirm === 'Replace Key'
          ? 'The current email header will stop working.'
          : 'Incoming emails will no longer be recorded.'}
      </ConfirmDialog>
      {data && (
        <fieldset className="flex min-w-0 flex-col gap-4" disabled={busy}>
          {data.webhook && data.authorization && (
            <div className="flex min-w-0 flex-col gap-2">
              <p className={NOTE}>
                Copy the webhook URL and Authorization header value separately. The header appears only once.
              </p>
              <Code>{data.webhook}</Code>
              <Copy text={data.webhook} label="Copy Webhook URL" />
              <p className="text-[12px] font-medium leading-4">Authorization</p>
              <Code>{data.authorization}</Code>
              <Copy text={data.authorization} label="Copy Header Value" />
              <Button
                variant="ghost"
                className="self-start"
                onClick={() => setData({ ...data, webhook: undefined, authorization: undefined })}
              >
                Hide Details
              </Button>
            </div>
          )}
          <Section title="Known Senders">
            <ul className={ROWS}>
              {data.senders.map((sender) => (
                <li className={ROW} key={sender.address}>
                  <span className={`${NOTE} wrap-anywhere min-w-0 flex-1`}>
                    {sender.name} · {sender.address} · {SENDER_ROLE_LABELS[sender.role]}
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => run('DELETE', '/senders/' + encodeURIComponent(sender.address))}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
            <SenderForm run={run} />
          </Section>
          <Section title="Held And Skipped Emails">
            <p className={NOTE}>
              Review unknown senders within 30 minutes. After that, paste the message into the case.
            </p>
            {!data.rejects.length && <p className={NOTE}>No Held Or Skipped Emails</p>}
            <ul className={ROWS}>
              {data.rejects.map((item) => (
                <li key={item.id} className="wrap-anywhere flex min-w-0 flex-col gap-2 py-3">
                  <p className="text-[13px] font-medium leading-[18px]">
                    {item.held ? 'Held' : reasons[item.reason]} · {item.bookingId && item.bookingId + ' · '}{' '}
                    {new Date(item.receivedAt)
                      .toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                      .replace('Sept', 'Sep')}
                  </p>
                  <p className={NOTE}>
                    {item.address} {item.subject}
                  </p>
                  {item.held && <SenderForm item={item} run={run} />}
                  <Button
                    variant="secondary"
                    size="sm"
                    className="self-start"
                    onClick={() => run('DELETE', '/rejects/' + item.id)}
                  >
                    Discard
                  </Button>
                </li>
              ))}
            </ul>
          </Section>
        </fieldset>
      )}
    </CardShell>
  )
}
