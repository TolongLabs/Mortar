import { fetchEmailIntake, type EmailSettings } from '@/lib/api'
import { SENDER_ROLE_LABELS } from '@/components/bookings/labels'
import { useRef, useState } from 'react'
import { DEMO_PROFILES } from '@mortar/core'
import * as connections from '@/lib/connections'
import { Connection, Copy } from './Connection'
import { McpCard } from './McpCard'
import { SLACK_APPS_URL, SLACK_BOT_TOKEN_PATTERN, SLACK_SIGNING_SECRET_PATTERN, slackManifest } from '@/lib/slackSetup'
import { CARD, StatusPill } from '@/components/v2/Card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog'

export function ConnectionsCard({ manager }: { manager: boolean }) {
  const [busy, wait] = useState(false)
  const { data, loading, error, refresh, set } = connections.useConnections()
  if (error)
    return <div role="alert">Connections could not load. {manager && <Button onClick={refresh}>Try Again</Button>}</div>
  if (loading || !data) return <Skeleton className="h-48" />
  const props = { busy, wait, manager, data, set }
  return (
    <div className="grid grid-cols-1 min-w-0 gap-4 xl:grid-cols-2">
      <article className={`${CARD} min-w-0 space-y-4 p-6 text-v2-text`}>
        <Connection key={String(manager)} {...props} kind="channel" />
      </article>
      <McpCard key={String(manager)} {...props} />
      {manager && <EmailIntake />}
      <SlackConnection key={`slack-${manager}`} busy={busy} wait={wait} manager={manager} data={data} set={set} />
    </div>
  )
}

function SlackConnection({
  manager,
  data,
  set,
  busy,
  wait
}: {
  busy: boolean
  wait: (value: boolean) => void
  manager: boolean
  data: connections.Connections
  set: (next: connections.Connections) => void
}) {
  const slack = data.slack ?? {
    status: 'off' as const,
    source: null,
    profileId: null,
    tokenHint: null,
    updatedAt: null,
    requestUrl: `${window.location.origin}/api/slack/events`
  }
  const locked = slack.source === 'env'
  const off = !locked && slack.status === 'off'
  const [member, setMember] = useState('')
  const [person, selectPerson] = useState('')
  const manifest = slackManifest(slack.requestUrl)
  const [signingSecret, setSigningSecret] = useState('')
  const [botToken, setBotToken] = useState('')
  const [message, report] = useState('')
  const [showManifest, setShowManifest] = useState(false)
  const [confirmOff, setConfirmOff] = useState(false)
  const [secretError, setSecretError] = useState(false)
  const [tokenError, setTokenError] = useState(false)
  const primary = useRef<HTMLButtonElement>(null)
  const secretField = useRef<HTMLInputElement>(null)
  const tokenField = useRef<HTMLInputElement>(null)
  async function run(task: 'save' | 'test' | 'off' | 'link' | 'unlink', id = member.trim()) {
    const badSecret = task === 'save' && !SLACK_SIGNING_SECRET_PATTERN.test(signingSecret.trim())
    const badToken = task === 'save' && !SLACK_BOT_TOKEN_PATTERN.test(botToken.trim())
    setSecretError(badSecret)
    setTokenError(badToken)
    if (badSecret || badToken) {
      report('')
      requestAnimationFrame(() => (badSecret ? secretField : tokenField).current?.focus())
      return
    }
    wait(true)
    report('Working...')
    try {
      if (task === 'link' || task === 'unlink') {
        set({ ...data, links: await connections.linkSlack(id, task === 'link' ? person : null) })
        setMember('')
        selectPerson('')
        report(task === 'link' ? 'Member linked.' : 'Member unlinked.')
      } else if (task === 'test') {
        const result = await connections.testSlack()
        report(result.ok ? `Working. Connected to ${result.team} as ${result.bot}.` : result.message)
      } else if (task === 'off') {
        set({ ...data, slack: await connections.turnOffSlack() })
        setSigningSecret('')
        setBotToken('')
        report('Connection turned off.')
        requestAnimationFrame(() => primary.current?.focus())
      } else {
        set({
          ...data,
          slack: await connections.saveSlack({
            signingSecret: signingSecret.trim(),
            botToken: botToken.trim()
          })
        })
        setSigningSecret('')
        setBotToken('')
        report('Connection saved.')
      }
    } catch (error) {
      report(error instanceof Error ? error.message : 'Something went wrong. Try again.')
      // Every control was disabled while busy, so focus fell to the page.
      requestAnimationFrame(() => primary.current?.focus())
    } finally {
      wait(false)
    }
  }
  return (
    <article className={`${CARD} min-w-0 space-y-4 p-6 text-v2-text`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl">Slack Assistant</h3>
        <StatusPill tone={off ? 'neutral' : 'positive'}>{off ? 'Off' : 'On'}</StatusPill>
      </header>
      <p>
        Mortar answers from every booking. It hides IC and phone numbers. Only the linked person who asked can approve a
        change.
      </p>
      {manager && (
        <>
          {locked && <p id="slack-reason">Set by the server</p>}
          {!off && (
            <div className="space-y-2">
              <Label htmlFor="slack-member">Slack Member ID</Label>
              <Input
                id="slack-member"
                value={member}
                onChange={(event) => setMember(event.target.value)}
                placeholder="U..."
                disabled={busy}
              />
              <Label htmlFor="slack-person">Mortar Profile</Label>
              <Select value={person} onValueChange={selectPerson} disabled={busy}>
                <SelectTrigger id="slack-person" className="w-full">
                  <SelectValue placeholder="Choose a profile" />
                </SelectTrigger>
                <SelectContent position="popper">
                  {DEMO_PROFILES.map((profile) => (
                    <SelectItem key={profile.id} value={profile.id}>
                      {profile.name}
                      {profile.persona === 'manager' ? ' (Manager)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button disabled={busy || !person || !member.trim()} onClick={() => void run('link')}>
                Link Member
              </Button>
              {Object.entries(data.links ?? {}).map(([id, linked]) => (
                <div className="flex flex-wrap items-center justify-between gap-2" key={id}>
                  <span>
                    {id} · {DEMO_PROFILES.find((profile) => profile.id === linked)?.name}
                  </span>
                  <Button variant="outline" disabled={busy} onClick={() => void run('unlink', id)}>
                    Unlink
                  </Button>
                </div>
              ))}
            </div>
          )}
          {slack.tokenHint && <p>Ends in {slack.tokenHint}</p>}
          {!locked && (
            <>
              <ol className="list-decimal pl-5">
                <li>Choose Copy Manifest below.</li>
                <li>
                  Open{' '}
                  <a className="text-v2-link underline" href={SLACK_APPS_URL} target="_blank" rel="noopener noreferrer">
                    api.slack.com/apps
                  </a>
                  , choose Create New App, then From a manifest. Pick your workspace and paste.
                </li>
                <li>Choose Install to Workspace and allow it.</li>
                <li>
                  Copy the Signing Secret from Basic Information and the Bot User OAuth Token (starts with xoxb-) from
                  OAuth and Permissions. Paste both below and choose Save.
                </li>
                <li>
                  Back in Slack, open Event Subscriptions and choose Retry next to the Request URL until it shows
                  Verified.
                </li>
                <li>Invite the app to a channel with /invite @Mortar, then mention @Mortar with a question.</li>
              </ol>
              <Copy text={manifest} label="Copy Manifest" />
              <div>
                <Button
                  variant="secondary"
                  aria-expanded={showManifest}
                  onClick={() => setShowManifest((open) => !open)}
                >
                  {showManifest ? 'Hide Manifest' : 'Show Manifest'}
                </Button>
                {showManifest && (
                  <pre className="mt-3 max-h-64 overflow-auto rounded-v2-lg bg-v2-hover p-3">
                    <code>{manifest}</code>
                  </pre>
                )}
              </div>
              <Label htmlFor="slack-signing-secret">Signing Secret</Label>
              <Input
                ref={secretField}
                id="slack-signing-secret"
                type="password"
                autoComplete="off"
                aria-invalid={secretError || undefined}
                aria-describedby={secretError ? 'slack-secret-error' : undefined}
                disabled={busy}
                value={signingSecret}
                onChange={(event) => {
                  setSigningSecret(event.target.value)
                  setSecretError(false)
                }}
              />
              {secretError && (
                <p id="slack-secret-error" className="text-v2-danger-fg">
                  Paste the signing secret from Basic Information
                </p>
              )}
              <Label htmlFor="slack-bot-token">Bot Token</Label>
              <Input
                ref={tokenField}
                id="slack-bot-token"
                type="password"
                autoComplete="off"
                aria-invalid={tokenError || undefined}
                aria-describedby={tokenError ? 'slack-token-error' : undefined}
                disabled={busy}
                value={botToken}
                onChange={(event) => {
                  setBotToken(event.target.value)
                  setTokenError(false)
                }}
              />
              {tokenError && (
                <p id="slack-token-error" className="text-v2-danger-fg">
                  Paste the bot token that starts with xoxb-
                </p>
              )}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              ref={primary}
              variant="secondary"
              disabled={locked || busy}
              aria-describedby={locked ? 'slack-reason' : undefined}
              onClick={() => void run('save')}
            >
              Save
            </Button>
            <Button variant="secondary" disabled={off || busy} onClick={() => void run('test')}>
              Test Connection
            </Button>
            <Button
              variant="destructive"
              disabled={off || locked || busy}
              aria-describedby={locked ? 'slack-reason' : undefined}
              onClick={() => setConfirmOff(true)}
            >
              Turn Off
            </Button>
          </div>
          <p id="slack-message" role="status">
            {message}
          </p>
          <Dialog open={confirmOff} onOpenChange={setConfirmOff}>
            <DialogContent>
              <DialogTitle>Turn Off</DialogTitle>
              <DialogDescription>The assistant will stop answering in Slack.</DialogDescription>
              <DialogClose asChild>
                <Button variant="secondary">Cancel</Button>
              </DialogClose>
              <Button
                variant="destructive"
                onClick={() => {
                  setConfirmOff(false)
                  void run('off')
                }}
              >
                Turn Off
              </Button>
            </DialogContent>
          </Dialog>
        </>
      )}
    </article>
  )
}

const reasons = { too_large: 'Over 1 MB', unknown_sender: 'Unknown Sender', no_booking: 'No Matching Booking' }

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
      className="flex flex-wrap items-end gap-2 sm:flex-nowrap"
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
      <Button type="submit" className="h-10">
        {item ? 'Add Sender And Record' : 'Save Sender'}
      </Button>
    </form>
  )
}

function EmailIntake() {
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
    <article className={`${CARD} min-w-0 space-y-4 p-6 text-v2-text`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl">Email Intake</h3>
        {data && <StatusPill tone={data.enabled ? 'positive' : 'neutral'}>{data.enabled ? 'On' : 'Off'}</StatusPill>}
      </header>
      <p>Record emails from known senders when they copy your intake address and include a booking ID.</p>
      {failure && <p role="alert">{failure}</p>}
      <Button variant="secondary" disabled={busy} onClick={() => run()}>
        {data ? 'Refresh List' : 'Manage Email Intake'}
      </Button>
      {data && (
        <fieldset className="min-w-0 space-y-4" disabled={busy}>
          {data.locked ? (
            <p>Set by the server</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => (data.enabled ? ask('Replace Key') : void run('POST'))}>
                {data.enabled ? 'Replace Key' : 'Create Key'}
              </Button>
              {data.enabled && (
                <Button variant="secondary" onClick={() => ask('Turn Off')}>
                  Turn Off
                </Button>
              )}
              <Dialog
                open={!!confirm}
                onOpenChange={(open) => {
                  if (!open) ask(null)
                }}
              >
                <DialogContent>
                  <DialogTitle>{confirm}</DialogTitle>
                  <DialogDescription>
                    {confirm === 'Replace Key'
                      ? 'The current email header will stop working.'
                      : 'Incoming emails will no longer be recorded.'}
                  </DialogDescription>
                  <DialogClose asChild>
                    <Button variant="secondary">Cancel</Button>
                  </DialogClose>
                  <Button
                    variant={confirm === 'Turn Off' ? 'destructive' : 'primary'}
                    onClick={() => {
                      ask(null)
                      void run(confirm === 'Replace Key' ? 'POST' : 'DELETE')
                    }}
                  >
                    {confirm}
                  </Button>
                </DialogContent>
              </Dialog>
            </div>
          )}
          {data.webhook && data.authorization && (
            <div className="space-y-2">
              <p>Copy the webhook URL and Authorization header value separately. The header appears only once.</p>
              <code className="block break-all">{data.webhook}</code>
              <Copy text={data.webhook} label="Copy Webhook URL" />
              <p>Authorization</p>
              <code className="block break-all">{data.authorization}</code>
              <Copy text={data.authorization} label="Copy Header Value" />
              <Button
                variant="secondary"
                onClick={() => setData({ ...data, webhook: undefined, authorization: undefined })}
              >
                Hide Details
              </Button>
            </div>
          )}
          <h4>Known Senders</h4>
          {data.senders.map((sender) => (
            <div className="flex flex-wrap items-center justify-between gap-2" key={sender.address}>
              <span className="break-all">
                {sender.name} · {sender.address} · {SENDER_ROLE_LABELS[sender.role]}
              </span>
              <Button
                variant="secondary"
                onClick={() => run('DELETE', '/senders/' + encodeURIComponent(sender.address))}
              >
                Remove
              </Button>
            </div>
          ))}
          <SenderForm run={run} />
          <h4>Held And Skipped Emails</h4>
          <p>Review unknown senders within 30 minutes. After that, paste the message into the case.</p>
          {!data.rejects.length && <p>No Held Or Skipped Emails</p>}
          {data.rejects.map((item) => (
            <div key={item.id} className="space-y-2 break-words">
              <p>
                {item.held ? 'Held' : reasons[item.reason]} · {item.bookingId && item.bookingId + ' · '}{' '}
                {new Date(item.receivedAt)
                  .toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                  .replace('Sept', 'Sep')}
              </p>
              <p className="break-all">
                {item.address} {item.subject}
              </p>
              {item.held && <SenderForm item={item} run={run} />}
              <Button variant="secondary" onClick={() => run('DELETE', '/rejects/' + item.id)}>
                Discard
              </Button>
            </div>
          ))}
        </fieldset>
      )}
    </article>
  )
}
