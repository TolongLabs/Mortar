import { useRef, useState } from 'react'
import { DEMO_PROFILES } from '@mortar/core'
import * as connections from '@/lib/connections'
import { isHttpsAddress, mcpAddress, mcpClientSetup, SLACK_WEBHOOK_HELP_URL, TRY_ASKING } from '@/lib/mcpSetup'
import { CARD, StatusPill } from '@/components/v2/Card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog'

function Copy({ text }: { text: string }) {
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
        Copy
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
  kind: keyof connections.Connections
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
                <SelectContent>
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
