import { Connection } from './Connection'
import { CardShell, Code, ConfirmDialog, Copy, Fold, NOTE, ROW, ROWS, Section } from './parts'
import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { fetchConnectedApps, revokeApp, setMcpSignIn, type ConnectedApp } from '@/lib/api'
import { StatusPill } from '@/components/v2/Card'
import { mcpAddress, mcpClientSetup, TRY_ASKING } from '@/lib/mcpSetup'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'

const TABS = 'max-w-full flex-wrap justify-start gap-x-4 gap-y-0'

const clients = ['claude-code', 'claude-desktop', 'cursor', 'chatgpt', 'other'] as const
function Setup({ accessKey }: { accessKey: string | null }) {
  const setups = clients.map((client) => ({ client, ...mcpClientSetup(client, mcpAddress(), accessKey) }))
  return (
    <>
      <Tabs defaultValue="claude-code">
        <TabsList className={TABS}>
          {setups.map(({ client, label }) => (
            <TabsTrigger key={client} value={client} className="flex-none">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {setups.map(({ client, steps, snippet, snippetLabel }) => (
          <TabsContent key={client} value={client} className="flex min-w-0 flex-col gap-3">
            <ol className={`${NOTE} list-decimal space-y-1 pl-5`}>
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            {snippet && (
              <>
                <h5 className="text-[12px] font-medium leading-4">{snippetLabel}</h5>
                <Code>{snippet}</Code>
                <Copy key={accessKey ? 'ready' : 'empty'} text={snippet} />
              </>
            )}
          </TabsContent>
        ))}
      </Tabs>
      <h5 className="text-[12px] font-medium leading-4">Try Asking</h5>
      <ul className={`${NOTE} list-disc space-y-1 pl-5`}>
        {TRY_ASKING.map((question) => (
          <li key={question}>{question}</li>
        ))}
      </ul>
    </>
  )
}

function SignInSetup({ url }: { url: string }) {
  const tabs = [
    ['Claude Code', `claude mcp add --transport http mortar ${url}`, 'Run /mcp, choose mortar, then Authenticate.'],
    [
      'Claude Desktop And claude.ai',
      url,
      'Open Customize, then Connectors, then Add custom connector. Paste the address.'
    ],
    ['Codex', `codex mcp add mortar --url ${url}`, 'Then run codex mcp login mortar.'],
    ['Cursor', url, ''],
    ['Other App', url, '']
  ] as const
  const prompt = `Connect to Mortar at ${url} using browser sign-in. Access is read-only. Try these questions:\n${TRY_ASKING.join('\n')}`
  return (
    <>
      <Tabs defaultValue="Claude-Code">
        <TabsList className={TABS}>
          {tabs.map(([label]) => (
            <TabsTrigger key={label} value={label.split(' ').join('-')} className="flex-none">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map(([label, text, step]) => (
          <TabsContent key={label} value={label.split(' ').join('-')} className="flex min-w-0 flex-col gap-3">
            <Code>{text}</Code>
            <Copy text={text} />
            {step && <p className={NOTE}>{step}</p>}
          </TabsContent>
        ))}
      </Tabs>
      <Copy label="Copy Setup Prompt" text={prompt} />
    </>
  )
}

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export function McpCard(props: Omit<React.ComponentProps<typeof Connection>, 'kind' | 'Setup'>) {
  const { data, set, wait, busy, manager } = props
  const { signIn } = data.mcp
  const on = signIn?.status === 'on'
  const hasSignIn = !!signIn
  const [apps, list] = useState<ConnectedApp[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [error, report] = useState('')
  // A destructive action waits here for the person to confirm it: 'off' or the app to revoke.
  const [confirm, ask] = useState<ConnectedApp | 'off' | null>(null)
  useEffect(() => {
    if (!hasSignIn) return
    let current = true
    fetchConnectedApps().then(
      ({ apps }) => {
        if (current) list(apps)
      },
      () => {
        if (current) setLoadFailed(true)
      }
    )
    return () => {
      current = false
    }
  }, [hasSignIn])
  async function update(app?: ConnectedApp) {
    wait(true)
    report('')
    try {
      if (app) {
        await revokeApp(app.id)
        list((current) => current?.filter((item) => item.id !== app.id) ?? null)
      } else set({ ...data, mcp: await setMcpSignIn(!on) })
    } catch {
      report('Could not save the change. Try again.')
    } finally {
      wait(false)
    }
  }
  const keyForm = <Connection {...props} kind="mcp" Setup={Setup} />
  const action = confirm === 'off' ? 'Turn Off' : 'Revoke'
  return (
    <CardShell title="AI Agent (MCP)" about="Your AI app reads Mortar for you. It cannot change anything.">
      {signIn?.available && signIn.url && (
        <>
          <header className="flex flex-wrap items-center gap-2">
            <h4 className="text-[14px] font-medium leading-5">Sign In From Your AI App</h4>
            <StatusPill tone={on ? 'positive' : 'neutral'}>{on ? 'On' : 'Off'}</StatusPill>
            <span className="flex-1" />
            {manager && (
              <Button
                variant={on ? 'destructive' : 'secondary'}
                disabled={busy}
                onClick={() => (on ? ask('off') : update())}
              >
                {on ? 'Turn Off' : 'Turn On'}
              </Button>
            )}
          </header>
          {on && <SignInSetup url={signIn.url} />}
        </>
      )}
      {error && (
        <p role="alert" className="text-[13px] leading-[18px] text-v2-danger-fg">
          {error}
        </p>
      )}
      {signIn && (
        <Section title="Connected Apps">
          {loadFailed && (
            <p role="alert" className="text-[13px] leading-[18px] text-v2-danger-fg">
              Could not load connected apps.
            </p>
          )}
          {!apps && !loadFailed && (
            <p role="status" className={NOTE}>
              Loading apps...
            </p>
          )}
          {apps?.length === 0 && <p className={NOTE}>No Connected Apps</p>}
          {!!apps?.length && (
            <ul className={ROWS}>
              {apps.map((app) => (
                <li key={app.id} className={ROW}>
                  <div className="wrap-anywhere min-w-0 flex-1">
                    <p className="text-[13px] font-medium leading-[18px]">
                      <bdi>{app.clientName}</bdi>
                    </p>
                    <p className={NOTE}>
                      {app.profileName} · Connected {date.format(new Date(app.connectedAt))} · Last used{' '}
                      {app.lastUsedAt ? date.format(new Date(app.lastUsedAt)) : 'Never'}
                    </p>
                  </div>
                  <Button
                    variant="destructive"
                    size="sm"
                    aria-label={`Revoke ${app.clientName}`}
                    disabled={busy}
                    onClick={() => ask(app)}
                  >
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      <ConfirmDialog
        action={confirm ? action : null}
        onClose={() => ask(null)}
        onConfirm={() => {
          ask(null)
          void update(confirm === 'off' ? undefined : (confirm ?? undefined))
        }}
      >
        {confirm === 'off'
          ? 'Every connected app stops at once. Turning on again restores unexpired tokens.'
          : 'The app will lose access.'}
      </ConfirmDialog>
      {signIn?.available ? (
        <div className="border-t border-v2-hairline pt-4">
          <Fold title="Use A Connection Key Instead">{keyForm}</Fold>
        </div>
      ) : (
        keyForm
      )}
    </CardShell>
  )
}
