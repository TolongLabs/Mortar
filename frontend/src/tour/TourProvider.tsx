import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useSnapshot } from '@/lib/data'
import { profileFor, summarizeCases, type StaffProfile } from '@mortar/core'
import { usePersona, type Persona } from '@/lib/persona'
import { notify } from '@/components/ui/toastConfig'
import { TOUR_STEPS, type TourStep } from './tourSteps'
import { Spotlight } from './Spotlight'
import { TourStepBar } from './TourStepBar'

type TourContextValue = {
  active: boolean
  start: (persona?: Persona) => void
  /** The fold the current step needs open, so a page can open it; `null` when none. */
  openFold: TourStep['opens'] | null
}
const TourContext = createContext<TourContextValue>({ active: false, start: () => {}, openFold: null })
export const useTour = () => useContext(TourContext)

function resolveRoute(step: TourStep, snapshot: ReturnType<typeof useSnapshot>['snapshot']) {
  if (!step.route.includes(':id')) return step.route
  const summaries = snapshot
    ? summarizeCases(
        {
          bookings: snapshot.bookings,
          applications: snapshot.applications,
          events: snapshot.events,
          tasks: snapshot.tasks
        },
        snapshot.meta.referenceDate
      )
    : []
  // A case with a message Mortar AI read and no one has confirmed yet, so every case step has its target.
  const proposed = new Set(
    (snapshot?.events ?? [])
      .filter((event) => event.messageId && event.status === 'provisional')
      .map((event) => event.bookingId)
  )
  const preferred =
    summaries.find((item) => proposed.has(item.bookingId) && item.stallReasons.length > 0) ??
    summaries.find((item) => proposed.has(item.bookingId)) ??
    summaries.find((item) => item.stallReasons.length > 0) ??
    summaries.find((item) => !['spa_signed', 'disbursed', 'cancelled', 'lapsed'].includes(item.stage))
  const booking = snapshot?.bookings.find((item) => item.id === preferred?.bookingId)
  return booking ? `/bookings/${booking.id}` : '/bookings'
}

export function TourProvider({ children }: { children: ReactNode }) {
  const { persona, profile, home, setPersona, setProfile } = usePersona()
  const { snapshot } = useSnapshot()
  const location = useLocation()
  const navigate = useNavigate()
  // Steps can carry a query string, so the current route is path plus search.
  const currentPath = location.pathname + location.search
  const fromAnotherProfile = location.state?.tourPersona === persona
  const [active, setActive] = useState(false)
  const [pendingStart, setPendingStart] = useState<{ persona: Persona; dialogs: HTMLElement[] } | null>(null)
  const [launchKey, setLaunchKey] = useState<string>()
  const [progress, setProgress] = useState({ persona, index: 0 })
  const index = progress.persona === persona ? progress.index : 0
  if (progress.persona !== persona) setProgress({ persona, index })
  if (fromAnotherProfile && launchKey !== location.key) {
    setLaunchKey(location.key)
    setActive(true)
  }
  const requestedPath = useRef<string | null>(null)
  const ignorePersonaPathChange = useRef(false)
  const lastPath = useRef(currentPath)
  // A profile switch remounts this provider, so a role switch carries the
  // profile the tour started from in the route state for the new instance.
  const restoreRef = useRef<StaffProfile | null>(null)
  const tourRestoreProfileId: unknown = location.state?.tourRestoreProfileId
  useEffect(() => {
    if (typeof tourRestoreProfileId !== 'string' || restoreRef.current?.id === tourRestoreProfileId) return
    const restore = profileFor(tourRestoreProfileId)
    if (restore) restoreRef.current = restore
  }, [tourRestoreProfileId])
  // A profile whose cases hold no unconfirmed Mortar AI reading skips the step that reviews one.
  const hasReading = (snapshot?.events ?? []).some(
    (event) => event.messageId && (event.status === 'provisional' || event.status === 'disputed')
  )
  const steps = useMemo(
    () => TOUR_STEPS[persona].filter((item) => hasReading || !item.needsReading),
    [persona, hasReading]
  )
  const step = steps[index]
  const route = step ? resolveRoute(step, snapshot) : home

  const goTo = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= steps.length) return
      setProgress({ persona, index: nextIndex })
      const next = steps[nextIndex]
      const target = resolveRoute(next, snapshot)
      requestedPath.current = target
      if (currentPath !== target) navigate(target)
    },
    [steps, snapshot, persona, currentPath, navigate]
  )

  const begin = useCallback(
    (forPersona: Persona = persona) => {
      const firstRoute = TOUR_STEPS[forPersona][0].route
      const restore = restoreRef.current ?? profile
      restoreRef.current = restore
      if (forPersona !== persona) {
        // Changing profiles remounts the workspace with that profile's data.
        setPersona(forPersona)
        navigate(firstRoute, { state: { tourPersona: forPersona, tourRestoreProfileId: restore.id } })
        return
      }
      setProgress({ persona, index: 0 })
      setActive(true)
      requestedPath.current = firstRoute
      if (currentPath !== firstRoute) navigate(firstRoute)
    },
    [persona, profile, setPersona, currentPath, navigate]
  )

  const start = useCallback(
    (forPersona: Persona = persona) => {
      // Use the app's close controls so Radix releases its focus trap, scrim and pointer lock.
      const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"][data-state]')].filter((dialog) => {
        if (dialog.dataset.state === 'closed') return true
        const close = [...dialog.querySelectorAll<HTMLButtonElement>('button')].find(
          (button) => button.getAttribute('aria-label') === 'Close' || button.textContent?.trim() === 'Close'
        )
        close?.click()
        return Boolean(close)
      })
      if (dialogs.length) setPendingStart({ persona: forPersona, dialogs })
      else begin(forPersona)
    },
    [begin, persona]
  )

  useEffect(() => {
    if (!pendingStart) return
    // Radix keeps the dialog mounted during its exit animation.
    const finish = () => {
      if (pendingStart.dialogs.some((dialog) => dialog.isConnected)) return
      observer.disconnect()
      setPendingStart(null)
      begin(pendingStart.persona)
    }
    const observer = new MutationObserver(finish)
    observer.observe(document.body, { childList: true, subtree: true })
    finish()
    return () => observer.disconnect()
  }, [begin, pendingStart])

  const stop = useCallback(
    (finish = false, leftPage = false) => {
      setActive(false)
      requestedPath.current = null
      if (leftPage) notify.info('Tour Ended. Take A Guided Tour To Start Again.')
      if (finish) navigate(home)
      const restore = restoreRef.current
      restoreRef.current = null
      if (restore && restore.id !== profile.id) setProfile(restore)
    },
    [home, navigate, profile, setProfile]
  )

  useEffect(() => {
    if (!fromAnotherProfile) return
    requestedPath.current = currentPath
    navigate(currentPath, { replace: true, state: null })
  }, [fromAnotherProfile, currentPath, navigate])

  // Persona changes restart the active tour at the new persona’s first step.
  const personaRef = useRef(persona)
  useEffect(() => {
    if (personaRef.current === persona) return
    personaRef.current = persona
    if (!active) return
    const firstRoute = TOUR_STEPS[persona][0].route
    ignorePersonaPathChange.current = currentPath !== firstRoute
    requestedPath.current = firstRoute
    if (currentPath !== firstRoute) navigate(firstRoute)
  }, [persona, active, currentPath, navigate])

  useEffect(() => {
    if (personaRef.current !== persona) return
    if (lastPath.current === currentPath) return
    lastPath.current = currentPath
    if (ignorePersonaPathChange.current) {
      ignorePersonaPathChange.current = false
      return
    }
    // A page may write its own state to the query (a tab, a filter); only leaving the step's page ends the tour.
    if (active && requestedPath.current && location.pathname !== requestedPath.current.split('?')[0]) stop(false, true)
  }, [active, currentPath, location.pathname, stop, persona])

  useEffect(() => {
    if (!active || !step?.route.includes(':id') || route === '/bookings' || location.pathname !== '/bookings') return
    requestedPath.current = route
    navigate(route)
  }, [active, step, route, location.pathname, navigate])

  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return
      const target = event.target instanceof Element ? event.target : null
      // A control that reads the arrows itself keeps them: a radio group moves
      // between its options, as a task's close-out does.
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], [role="combobox"], [role="dialog"], [role="radiogroup"]'
        )
      )
        return
      if (event.key === 'Escape') {
        event.preventDefault()
        stop()
        return
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (index === steps.length - 1) stop(true)
        else goTo(index + 1)
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        goTo(index - 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [active, index, steps.length, goTo, stop])

  const openFold = (active && step?.opens) || null
  const value = useMemo(() => ({ active, start, openFold }), [active, start, openFold])
  return (
    <TourContext.Provider value={value}>
      {children}
      {active && step ? (
        <>
          <TourStepBar
            steps={steps}
            index={index}
            onGoTo={goTo}
            onEnd={() => stop()}
            persona={persona}
            onSwitchRole={start}
          />
          <Spotlight
            step={step}
            onBack={() => goTo(index - 1)}
            onNext={() => (index === steps.length - 1 ? stop(true) : goTo(index + 1))}
            canBack={index > 0}
            last={index === steps.length - 1}
          />
        </>
      ) : null}
    </TourContext.Provider>
  )
}
