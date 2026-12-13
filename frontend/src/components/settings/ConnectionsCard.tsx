import { fetchEmailIntake, type EmailSettings } from '@/lib/api'
import { SENDER_ROLE_LABELS } from '@/components/bookings/labels'
import { useRef, useState } from 'react'
import { DEMO_PROFILES } from '@mortar/core'
import * as connections from '@/lib/connections'
import { isHttpsAddress, mcpAddress, mcpClientSetup, SLACK_WEBHOOK_HELP_URL, TRY_ASKING } from '@/lib/mcpSetup'
import { SLACK_APPS_URL, SLACK_BOT_TOKEN_PATTERN, SLACK_SIGNING_SECRET_PATTERN, slackManifest } from '@/lib/slackSetup'
import { CARD, StatusPill } from '@/components/v2/Card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog'

function Copy({ text, label = 'Copy' }: { text: string; label?: string }) {
  const [notice, announce] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      announce('Copied')
    } catch {
      announce('Select the text and copy it by hand.')
    }
  }
  return (
    <div>
      <Button variant="secondary" onClick={copy}>
        {label}
      </Button>{' '}
      <span aria-live="polite">{notice}</span>
    </div>
  )
}

const clients = ['claude-code', 'claude-desktop', 'cursor', 'chatgpt', 'other'] as const
function Setup({ accessKey }: { accessKey: string | null }) {
  const setups = clients.map((client) => ({ client, ...mcpClientSetup(client, mcpAddress(), accessKey) }))
  return (
    <>
      <Tabs defaultValue="claude-code">
        <TabsList className="max-w-full flex-wrap gap-2">
          {setups.map(({ client, label }) => (
            <TabsTrigger key={client} value={client}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {setups.map(({ client, steps, snippet, snippetLabel }) => (
          <TabsContent key={client} value={client} className="min-w-0 space-y-3">
            <ol className="list-decimal pl-5">
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {snippet && (
              <>
                <h4>{snippetLabel}</h4>
                <pre className="overflow-x-auto rounded-v2-lg bg-v2-hover p-3">
                  <code>{snippet}</code>
                </pre>
                <Copy key={accessKey ? 'ready' : 'empty'} text={snippet} />
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
      <h4>Try Asking</h4>
      <ul className="list-disc pl-5">
        {TRY_ASKING.map((question) => (
          <li key={question}>{question}</li>
        ))}
      </ul>
    </>
  )
}

export function ConnectionsCard({ manager }: { manager: boolean }) {
  const [busy, wait] = useState(false)
  const { data, loading, error, refresh, set } = connections.useConnections()
  if (error)
    return <div role="alert">Connections could not load. {manager && <Button onClick={refresh}>Try Again</Button>}</div>
  if (loading || !data) return <Skeleton className="h-48" />
  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      {(['channel', 'mcp'] as const).map((kind) => (
        <Connection
          key={`${kind}-${manager}`}
          busy={busy}
          wait={wait}
          kind={kind}
          manager={manager}
          data={data}
          set={set}
        />
      ))}
      {manager && <EmailIntake />}
      <SlackConnection key={`slack-${manager}`} busy={busy} wait={wait} manager={manager} data={data} set={set} />
    </div>
  )
}

function Connection({
  kind,
  manager,
  data,
  set,
  busy,
  wait
}: {
  busy: boolean
  wait: (value: boolean) => void
  kind: 'channel' | 'mcp'
  manager: boolean
  data: connections.Connections
  set: (next: connections.Connections) => void
}) {
  const agent = kind === 'mcp'
  const { status, source } = data[kind]
  const locked = source === 'env'
  const off = !locked && status === 'off'
  const warning = !locked && status === 'needs_attention'
  const hint = agent ? data.mcp.keyHint : data.channel.hint
  const [address, edit] = useState('')
  const [profile, choose] = useState(data.mcp.profileId ?? 'manager')
  const [secret, reveal] = useState<string | null>(null)
  const [message, report] = useState('')
  const [confirm, ask] = useState<'Replace Key' | 'Turn Off' | null>(null)
  const primary = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const action = agent ? (off || locked ? 'Create Connection' : 'Replace Key') : 'Save'
  async function run(task: 'save' | 'test' | 'off') {
    ask(null)
    wait(true)
    report('Working...')
    try {
      if (task === 'test') {
        if (agent) {
          const result = await connections.testMcp()
          report(
            result.ok
              ? `Working. The agent can use ${result.tools} read-only tools.`
              : 'The connection did not work. Check your setup.'
          )
        } else {
          const result = await connections.testChannel()
          report(result.ok ? 'Test message sent.' : (result.error ?? 'The test message could not be sent.'))
        }
      } else if (task === 'off') {
        if (agent) {
          set({ ...data, mcp: await connections.turnOffMcp() })
          reveal(null)
        } else {
          set({ ...data, channel: await connections.turnOffChannel() })
          edit('')
        }
        report('Connection turned off.')
        requestAnimationFrame(() => primary.current?.focus())
      } else if (agent) {
        const result = await connections.createMcpKey(profile)
        set({ ...data, mcp: result.mcp })
        reveal(result.key)
        report('')
        requestAnimationFrame(() => field.current?.focus())
      } else if (!isHttpsAddress(address.trim()))
        report('Paste a Slack address that starts with https://hooks.slack.com/.')
      else {
        set({ ...data, channel: await connections.saveChannel(address.trim()) })
        edit('')
        report('Address saved.')
      }
    } catch (error) {
      report(!agent && task === 'save' && error instanceof Error ? error.message : 'Something went wrong. Try again.')
    } finally {
      wait(false)
    }
  }
  return (
    <article className={`${CARD} min-w-0 space-y-4 p-6 text-v2-text`}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl">{agent ? 'AI Agent (MCP)' : 'Team Channel (Slack)'}</h3>
        <StatusPill tone={off ? 'neutral' : warning ? 'warning' : 'positive'}>
          {off ? 'Off' : warning ? 'Needs Attention' : 'On'}
        </StatusPill>
      </header>
      <p>
        {agent
          ? 'Read only. It answers as the profile you chose and never changes anything.'
          : 'Send a weekly summary to your team in Slack.'}
      </p>
      {manager && (
        <>
          {locked && <p id={`${kind}-reason`}>Set by the server</p>}
          {hint && !secret && <p>Ends in {hint}</p>}
          {agent ? (
            <>
              <p>Connect an artificial intelligence app using Model Context Protocol (MCP).</p>
              <Label htmlFor="profile">Answers As</Label>
              <Select value={profile} onValueChange={choose} disabled={locked || busy}>
                <SelectTrigger id="profile" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {DEMO_PROFILES.map((person) => (
                    <SelectItem key={person.id} value={person.id}>
                      {person.name}
                      {person.persona === 'manager' ? ' (Manager)' : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          ) : locked ? null : (
            <>
              <ol className="list-decimal pl-5">
                <li>
                  <a className="text-v2-link underline" href={SLACK_WEBHOOK_HELP_URL} target="_blank" rel="noreferrer">
                    Open Slack’s Incoming Webhooks Page
                  </a>{' '}
                  to get a delivery address.
                </li>
                <li>Pick a channel for the summary.</li>
                <li>Paste the address below and choose Save.</li>
              </ol>
              <Label htmlFor="slack">Slack Address</Label>
              <Input
                id="slack"
                disabled={locked || busy}
                value={address}
                onChange={(event) => edit(event.target.value)}
              />
            </>
          )}
          <div className="flex flex-wrap gap-2">
            {/* Settings keeps one Primary action per view (DESIGN.md Acceptance 6): card actions are Secondary. */}
            <Button
              ref={primary}
              variant="secondary"
              disabled={locked || busy}
              aria-describedby={locked ? `${kind}-reason` : undefined}
              onClick={() => (agent && !off ? ask('Replace Key') : void run('save'))}
            >
              {action}
            </Button>
            <Button variant="secondary" disabled={off || busy} onClick={() => run('test')}>
              {agent ? 'Test Connection' : 'Send Test Message'}
            </Button>
            <Button
              variant="destructive"
              disabled={off || locked || busy}
              aria-describedby={locked ? `${kind}-reason` : undefined}
              onClick={() => ask('Turn Off')}
            >
              Turn Off
            </Button>
          </div>
          <p role="status">{message}</p>
          {secret && (
            <>
              <Label htmlFor="key">Connection Key</Label>
              <p>Copy it now. It will not show again.</p>
              <Input ref={field} id="key" readOnly value={secret} />
              <Copy text={secret} />
            </>
          )}
          {agent && <Setup accessKey={secret} />}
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
                  ? 'The old key stops working at once.'
                  : agent
                    ? 'The agent will lose access.'
                    : 'Weekly summaries will stop.'}
              </DialogDescription>
              <DialogClose asChild>
                <Button variant="secondary">Cancel</Button>
              </DialogClose>
              <Button
                variant={confirm === 'Turn Off' ? 'destructive' : 'primary'}
                onClick={() => run(confirm === 'Replace Key' ? 'save' : 'off')}
              >
                {confirm}
              </Button>
            </DialogContent>
          </Dialog>
        </>
      )}
    </article>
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
