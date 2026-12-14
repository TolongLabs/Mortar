import * as connections from '@/lib/connections'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Connection } from './Connection'
import { EmailIntakeCard } from './EmailIntakeCard'
import { McpCard } from './McpCard'
import { SlackCard } from './SlackCard'

/** Two columns that grow on their own, so a long card never stretches its neighbour. */
const COLUMN = 'flex min-w-0 flex-col gap-4'

export function ConnectionsCard({ manager }: { manager: boolean }) {
  const [busy, wait] = useState(false)
  const { data, loading, error, refresh, set } = connections.useConnections()
  if (error)
    return <div role="alert">Connections could not load. {manager && <Button onClick={refresh}>Try Again</Button>}</div>
  if (loading || !data) return <Skeleton className="h-48" />
  const props = { busy, wait, manager, data, set }
  return (
    <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-2">
      <div className={COLUMN}>
        <Connection key={`channel-${manager}`} {...props} kind="channel" />
        <McpCard key={`mcp-${manager}`} {...props} />
      </div>
      <div className={COLUMN}>
        <SlackCard key={`slack-${manager}`} {...props} />
        {manager && <EmailIntakeCard />}
      </div>
    </div>
  )
}
