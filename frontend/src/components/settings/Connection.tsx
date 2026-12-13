import { useRef, useState } from 'react'
import { DEMO_PROFILES } from '@mortar/core'
import * as connections from '@/lib/connections'
import { isHttpsAddress, SLACK_WEBHOOK_HELP_URL } from '@/lib/mcpSetup'
import { StatusPill } from '@/components/v2/Card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ACTIONS, CardShell, ConfirmDialog, Copy, Field, NOTE, Steps } from './parts'

export function Connection({
  kind,
  Setup,
  manager,
  data,
  set,
  busy,
  wait
}: {
  busy: boolean
  wait: (value: boolean) => void
  Setup?: React.ComponentType<{ accessKey: string | null }>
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
  const tone = off ? 'neutral' : warning ? 'warning' : 'positive'
  const word = off ? 'Off' : warning ? 'Needs Attention' : 'On'
  const body = manager && (
    <>
      {locked && (
        <p id={`${kind}-reason`} className={NOTE}>
          Set by the server
        </p>
      )}
      {hint && !secret && <p className={NOTE}>Ends in {hint}</p>}
      {agent ? (
        <Field>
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
        </Field>
      ) : locked ? null : (
        <>
          <Steps folded={!off}>
            <li>
              <a className="text-v2-link underline" href={SLACK_WEBHOOK_HELP_URL} target="_blank" rel="noreferrer">
                Open Slack’s Incoming Webhooks Page
              </a>{' '}
              to get a delivery address.
            </li>
            <li>Pick a channel for the summary.</li>
            <li>Paste the address below and choose Save.</li>
          </Steps>
          <Field>
            <Label htmlFor="slack">Slack Address</Label>
            <Input
              id="slack"
              disabled={locked || busy}
              value={address}
              onChange={(event) => edit(event.target.value)}
            />
          </Field>
        </>
      )}
      <div className={ACTIONS}>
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
      <p role="status" className={`${NOTE} empty:-mt-4`}>
        {message}
      </p>
      {secret && (
        <Field>
          <Label htmlFor="key">Connection Key</Label>
          <p className={NOTE}>Copy it now. It will not show again.</p>
          <Input ref={field} id="key" readOnly value={secret} className="font-v2-mono" />
          <Copy text={secret} />
        </Field>
      )}
      {Setup && <Setup accessKey={secret} />}
      <ConfirmDialog
        action={confirm}
        destructive={confirm === 'Turn Off'}
        onClose={() => ask(null)}
        onConfirm={() => run(confirm === 'Replace Key' ? 'save' : 'off')}
      >
        {confirm === 'Replace Key'
          ? 'The old key stops working at once.'
          : agent
            ? 'The agent will lose access.'
            : 'Weekly summaries will stop.'}
      </ConfirmDialog>
    </>
  )
  if (!agent)
    return (
      <CardShell
        title="Team Channel (Slack)"
        status={{ tone, word }}
        about="Send a weekly summary to your team in Slack."
      >
        {body}
      </CardShell>
    )
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-[14px] font-medium leading-5">Connection Key</h4>
        <StatusPill tone={tone}>{word}</StatusPill>
      </div>
      <p className={NOTE}>Read only. It answers as the profile you chose and never changes anything.</p>
      {body}
    </div>
  )
}
