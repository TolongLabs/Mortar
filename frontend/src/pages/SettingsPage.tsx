import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ConnectionsCard } from '@/components/settings/ConnectionsCard'
import { useSnapshot } from '@/lib/data'
import { fetchHealth, type Health } from '@/lib/api'
import { usePersona } from '@/lib/persona'
import { useProjectSettings } from '@/lib/projectSettings'
import { formatDate } from '@/components/case/format'
import { CARD, StatusPill } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { DemoDataCard } from '@/components/settings/DemoDataCard'
import { ProjectSettingsCard } from '@/components/settings/ProjectSettingsCard'
import { LayoutsCard } from '@/components/settings/LayoutsCard'
import { RenovationPackagesCard } from '@/components/settings/RenovationPackagesCard'
import { HealthCard } from '@/components/settings/HealthCard'

function SettingsSection({
  id,
  title,
  note,
  badge,
  children
}: {
  id: string
  title: string
  note?: string
  badge?: string
  children: ReactNode
}) {
  return (
    <section
      data-tour={id === 'connections' ? 'settings-connections' : undefined}
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-4 px-2 sm:px-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 id={id} className="text-[34px] leading-10 tracking-[-0.04em]">
            {title}
          </h2>
          {badge && <StatusPill tone="neutral">{badge}</StatusPill>}
        </div>
        {note && (
          <p className="max-w-[420px] text-[15px] leading-[22px] text-v2-text-secondary sm:ml-auto sm:text-right">
            {note}
          </p>
        )}
      </header>
      {children}
    </section>
  )
}

export function SettingsPage() {
  const { snapshot, loading, error, refresh } = useSnapshot()
  const { persona } = usePersona()
  const projectSettings = useProjectSettings()
  const [health, setHealth] = useState<Health | null>(null)
  const [healthFailed, setHealthFailed] = useState(false)

  const latestHealthRequest = useRef<ReturnType<typeof fetchHealth> | null>(null)

  const checkHealth = useCallback(async () => {
    const request = fetchHealth()
    latestHealthRequest.current = request
    try {
      const nextHealth = await request
      if (latestHealthRequest.current !== request) return
      setHealth(nextHealth)
      setHealthFailed(false)
    } catch {
      if (latestHealthRequest.current === request) setHealthFailed(true)
    }
  }, [])

  useEffect(() => {
    if (!latestHealthRequest.current) void checkHealth()
  }, [checkHealth])

  const onDemoDataChange = async () => {
    await refresh()
    await checkHealth()
  }

  const referenceDate = snapshot ? formatDate(snapshot.meta.referenceDate) : ''
  const meta = (
    <>
      <span className="mr-3">{projectSettings.settings.projectName}</span>
      {referenceDate}
    </>
  )

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-8 px-2 pt-2 pb-12 font-v2-sans text-v2-text">
      <HeroCard
        image="settings"
        numeral="00"
        title="Settings"
        tour="settings-header"
        meta={meta}
        stickyMeta={<span className="max-sm:hidden">{meta}</span>}
      />

      {error ? (
        <div className="px-2 sm:px-6">
          <div className={`${CARD} flex flex-col items-center gap-3 p-6`} role="alert">
            <h2 className="text-[17px] font-medium">Settings Could Not Load</h2>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="motion-reduce:transition-none motion-reduce:active:scale-100"
              onClick={() => void refresh()}
            >
              Try Again
            </Button>
          </div>
        </div>
      ) : loading && !snapshot ? (
        <div className="flex flex-col gap-4 px-2 sm:px-6" role="status" aria-label="Loading Settings">
          <Skeleton className="h-72 rounded-v2-lg bg-v2-hover motion-reduce:animate-none" />
          <Skeleton className="h-72 rounded-v2-lg bg-v2-hover motion-reduce:animate-none" />
        </div>
      ) : snapshot ? (
        <>
          <SettingsSection
            id="project-layout"
            title="Project Layout"
            badge="Saved By The Manager"
            note={
              persona !== 'manager' ? 'Only a manager can change these settings. You can read them here.' : undefined
            }
          >
            <ProjectSettingsCard projectSettings={projectSettings} onSaved={refresh}>
              <LayoutsCard />
            </ProjectSettingsCard>
          </SettingsSection>
          <SettingsSection
            id="connections"
            title="Connections"
            note={persona !== 'manager' ? 'Only a manager can set up connections.' : undefined}
          >
            <ConnectionsCard manager={persona === 'manager'} />
          </SettingsSection>
          <SettingsSection
            id="demo-data"
            title="Demo Data"
            note={persona !== 'manager' ? 'Only a manager can add or delete shared demo data.' : undefined}
          >
            <DemoDataCard
              snapshot={snapshot}
              referenceDate={referenceDate}
              jevAnswers={health?.jevAnswers ?? null}
              onChange={onDemoDataChange}
            />
          </SettingsSection>
          <SettingsSection id="renovation-packages" title="Renovation Packages">
            <RenovationPackagesCard />
          </SettingsSection>
          <SettingsSection id="system-status" title="System Status">
            <HealthCard health={health} failed={healthFailed} />
          </SettingsSection>
        </>
      ) : null}
    </div>
  )
}
