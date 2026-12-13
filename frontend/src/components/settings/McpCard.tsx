import { Connection, Copy } from './Connection'
import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogClose } from '@/components/ui/dialog'
import { fetchConnectedApps, revokeApp, setMcpSignIn, type ConnectedApp } from '@/lib/api'
import { CARD, StatusPill } from '@/components/v2/Card'
import { mcpAddress, mcpClientSetup, TRY_ASKING } from '@/lib/mcpSetup'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'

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
        <TabsList className="max-w-full flex-wrap gap-2">
          {tabs.map(([label]) => (
            <TabsTrigger key={label} value={label.split(' ').join('-')}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map(([label, text, step]) => (
          <TabsContent key={label} value={label.split(' ').join('-')} className="min-w-0 space-y-3">
            <pre className="whitespace-pre-wrap wrap-anywhere rounded-v2-lg bg-v2-hover p-3">
              <code>{text}</code>
            </pre>
            <Copy text={text} />
            {step && <p>{step}</p>}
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
    <article className={`${CARD} min-w-0 space-y-4 p-6 text-v2-text`}>
      <h3 className="text-xl">AI Agent (MCP)</h3>
      {signIn?.available && signIn.url && (
        <>
          <header className="flex flex-wrap items-center gap-2">
            <h4>Sign In From Your AI App</h4>
            <StatusPill tone={on ? 'positive' : 'neutral'}>{on ? 'On' : 'Off'}</StatusPill>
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
          {manager && <p>Turning off stops every token at once. Turning on again restores unexpired tokens.</p>}
          {on && <SignInSetup url={signIn.url} />}
        </>
      )}
      {signIn && (
        <>
          <h4>Connected Apps</h4>
          {error && <p role="alert">{error}</p>}
          {loadFailed && <p role="alert">Could not load connected apps.</p>}
          {!apps && !loadFailed && <p role="status">Loading apps...</p>}
          {apps?.length === 0 && <p>No connected apps.</p>}
          {apps?.map((app) => (
            <div key={app.id} className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 wrap-anywhere">
                <strong>
                  <bdi>{app.clientName}</bdi>
                </strong>{' '}
                ({app.profileName})<p>Connected {date.format(new Date(app.connectedAt))}</p>
                <p>Last used {app.lastUsedAt ? date.format(new Date(app.lastUsedAt)) : 'Never'}</p>
              </div>
              <Button
                variant="destructive"
                aria-label={`Revoke ${app.clientName}`}
                disabled={busy}
                onClick={() => ask(app)}
              >
                Revoke
              </Button>
            </div>
          ))}
        </>
      )}
      <Dialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open) ask(null)
        }}
      >
        <DialogContent>
          <DialogTitle>{action}</DialogTitle>
          <DialogDescription>
            {confirm === 'off' ? 'Every connected app stops at once.' : 'The app will lose access.'}
          </DialogDescription>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          <Button
            variant="destructive"
            onClick={() => {
              ask(null)
              void update(confirm === 'off' ? undefined : (confirm ?? undefined))
            }}
          >
            {action}
          </Button>
        </DialogContent>
      </Dialog>
      {signIn?.available ? (
        <details className="space-y-4">
          <summary className="cursor-pointer">Use A Connection Key Instead</summary>
          {keyForm}
        </details>
      ) : (
        keyForm
      )}
    </article>
  )
}
