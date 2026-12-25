import { useEffect, useRef, useState } from 'react'
import { DEMO_PROFILES } from '@mortar/core'
import * as connections from '@/lib/connections'
import { SLACK_APPS_URL, SLACK_BOT_TOKEN_PATTERN, SLACK_SIGNING_SECRET_PATTERN, slackManifest } from '@/lib/slackSetup'
import { Button } from '@/components/ui/button'
import { Fold } from '@/components/ui/fold'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ACTIONS, CardShell, Code, ConfirmDialog, Copy, Field, NOTE, ROW, ROWS, Section, Steps } from './parts'

export function SlackCard({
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
  // Focus returns to Save only after a render has enabled it again.
  const refocus = useRef(false)
  useEffect(() => {
    if (!refocus.current || busy) return
    refocus.current = false
    primary.current?.focus()
  })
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
        refocus.current = true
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
      refocus.current = true
    } finally {
      wait(false)
    }
  }
  return (
    <CardShell
      title="Slack Assistant"
      status={{ tone: off ? 'neutral' : 'positive', word: off ? 'Off' : 'On' }}
      about="Mortar answers from every booking. It hides IC and phone numbers. Only the linked person who asked can approve a change."
    >
      {manager && (
        <>
          {locked && (
            <p id="slack-reason" className={NOTE}>
              Set by the server
            </p>
          )}
          {slack.tokenHint && <p className={NOTE}>Ends in {slack.tokenHint}</p>}
          {!locked && (
            <>
              <Steps folded={!off}>
                <li>Choose Copy Manifest below.</li>
                <li>
                  Open{' '}
                  <Button asChild variant="secondary" size="sm" className="h-7">
                    <a href={SLACK_APPS_URL} target="_blank" rel="noopener noreferrer">
                      api.slack.com/apps
                    </a>
                  </Button>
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
              </Steps>
              <div className={ACTIONS}>
                <Copy text={manifest} label="Copy Manifest" />
                <Button
                  variant="secondary"
                  aria-expanded={showManifest}
                  onClick={() => setShowManifest((open) => !open)}
                >
                  {showManifest ? 'Hide Manifest' : 'Show Manifest'}
                </Button>
              </div>
              <Fold open={showManifest} className="-mt-4">
                <div className="pt-4">
                  <Code className="max-h-64 overflow-auto">{manifest}</Code>
                </div>
              </Fold>
              <Field>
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
                  <p id="slack-secret-error" className="text-[13px] leading-[18px] text-v2-danger-fg">
                    Paste the signing secret from Basic Information
                  </p>
                )}
              </Field>
              <Field>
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
                  <p id="slack-token-error" className="text-[13px] leading-[18px] text-v2-danger-fg">
                    Paste the bot token that starts with xoxb-
                  </p>
                )}
              </Field>
            </>
          )}
          <div className={ACTIONS}>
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
          <p id="slack-message" role="status" className="text-[13px] leading-[18px] text-v2-text empty:-mt-4">
            {message}
          </p>
          {!off && (
            <Section title="Linked Members">
              <Field>
                <Label htmlFor="slack-member">Slack Member ID</Label>
                <Input
                  id="slack-member"
                  value={member}
                  onChange={(event) => setMember(event.target.value)}
                  placeholder="U..."
                  disabled={busy}
                />
              </Field>
              <Field>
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
              </Field>
              <Button
                variant="secondary"
                className="self-start"
                disabled={busy || !person || !member.trim()}
                onClick={() => void run('link')}
              >
                Link Member
              </Button>
              <ul className={ROWS}>
                {Object.entries(data.links ?? {}).map(([id, linked]) => (
                  <li className={ROW} key={id}>
                    <span className={`${NOTE} wrap-anywhere min-w-0`}>
                      {id} · {DEMO_PROFILES.find((profile) => profile.id === linked)?.name}
                    </span>
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => void run('unlink', id)}>
                      Unlink
                    </Button>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <ConfirmDialog
            action={confirmOff ? 'Turn Off' : null}
            onClose={() => setConfirmOff(false)}
            onConfirm={() => {
              setConfirmOff(false)
              void run('off')
            }}
          >
            The assistant will stop answering in Slack.
          </ConfirmDialog>
        </>
      )}
    </CardShell>
  )
}
