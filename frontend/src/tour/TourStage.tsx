/**
 * The Guided Tour while it runs: the whole app, drawn from the practice copy on
 * its own router, with the story over it. The real app is not on the page at all
 * while this is, so the address, the profile and the bookings stay as they were,
 * and closing this throws everything the tour did away.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MemoryRouter, parsePath, useNavigate } from 'react-router-dom'
import { buildAskContext, todayInMalaysia, type Snapshot, type Task } from '@mortar/core'
import { App } from '@/App'
import { ChatProvider } from '@/components/brain/ChatProvider'
import { useChatStore } from '@/components/brain/chatStore'
import { ScrollToTop } from '@/components/layout/ScrollToTop'
import { PracticeSnapshot } from '@/lib/data'
import { PracticePersona } from '@/lib/persona'
import { startPractice } from '@/lib/practice'
import { practiseWhatWorks, undoWhatWorks } from '@/lib/whatWorks'
import { Spotlight } from './Spotlight'
import { StoryCard } from './StoryCard'
import { TourStepBar } from './TourStepBar'
import { practiceProject, practiceSnapshot, practiceSnapshotFor } from './story/practiceCopy'
import { createPracticeServer } from './story/practiceServer'
import { TOUR_STEPS, type TourStep } from './story/script'
import { useStageActions } from './useStageActions'
import { onStage, useStageGuard } from './useStageGuard'

const firstWhatWorks = TOUR_STEPS.findIndex((step) => step.route === '/what-works')

/** Where a step happens, with the files it hands the page. */
const placeOf = ({ route, drops }: TourStep) => ({
  ...parsePath(route),
  state: drops ? { bringIn: { files: [new File(['%PDF-1.4'], drops, { type: 'application/pdf' })] } } : null
})

/** Moves the stage's own router when the story goes to another page. */
function StageRoute({ step }: { step: TourStep }) {
  const navigate = useNavigate()
  const shown = useRef(step.route)
  useEffect(() => {
    if (shown.current === step.route) return
    shown.current = step.route
    const { state, ...place } = placeOf(step)
    navigate(place, { state })
  }, [step, navigate])
  return null
}

/** Keeps the stage's unsaved chat aligned with the current step, even on Back or a chapter jump. */
function StageChat({ step, scene, snapshot }: { step: TourStep; scene: number; snapshot: Snapshot }) {
  const store = useChatStore()!
  const { clear, openThread, openToday } = store
  const asked = useRef<string | null>(null)
  const wantAsk =
    step.route === '/ai' && step.thread ? step.stage?.find((a): a is { ask: string } => 'ask' in a)?.ask : undefined

  useLayoutEffect(() => {
    asked.current = null
    clear()
    if (step.thread) openThread(step.thread)
    else openToday()
  }, [step, scene, clear, openThread, openToday])

  useEffect(() => {
    if (!wantAsk || !step.thread || asked.current === `${scene}:${wantAsk}`) return
    if (store.active.bookingId !== step.thread) return
    asked.current = `${scene}:${wantAsk}`
    const context = buildAskContext({
      ...snapshot,
      partial: true,
      bookings: snapshot.bookings.filter((b) => b.id === step.thread),
      applications: snapshot.applications.filter((a) => a.bookingId === step.thread),
      events: snapshot.events.filter((e) => e.bookingId === step.thread),
      messages: snapshot.messages.filter((m) => m.bookingId === step.thread),
      tasks: snapshot.tasks.filter((t) => t.bookingId === step.thread)
    })
    void store.send(store.active, { question: wantAsk, context, persona: step.who.persona, bookingId: step.thread })
  }, [wantAsk, step, scene, snapshot, store])

  return null
}

export default function TourStage({
  index,
  scene,
  onGoTo,
  onEnd
}: {
  index: number
  /** Changes when the page must be opened fresh rather than carried on from the step before. */
  scene: number
  onGoTo: (index: number) => void
  onEnd: (finished: boolean) => void
}) {
  const step = TOUR_STEPS[index]
  const last = index === TOUR_STEPS.length - 1
  const [project] = useState(() => practiceProject(todayInMalaysia()))
  const [approval, setApproval] = useState<{ key: string; tasks: Task[] } | null>(null)
  const stepKey = `${index}:${scene}`
  const approvedHere = approval?.key === stepKey
  const practiceTasks = useMemo(() => (approvedHere ? approval.tasks : []), [approvedHere, approval])

  const whole = useMemo(() => {
    const base = practiceSnapshot(project, step.beat)
    return practiceTasks.length ? { ...base, tasks: [...base.tasks, ...practiceTasks] } : base
  }, [project, step.beat, practiceTasks])
  const snapshot = useMemo(() => {
    const base = practiceSnapshotFor(project, step.beat, step.who)
    return practiceTasks.length ? { ...base, tasks: [...base.tasks, ...practiceTasks] } : base
  }, [project, step.beat, step.who, practiceTasks])

  const current = useRef(whole)
  const approveRef = useRef<(task: Task) => void>(() => {})
  // Set before any page effect runs, so a page's first call already finds the practice server.
  useLayoutEffect(() => {
    current.current = whole
    approveRef.current = (task) => {
      setApproval((prev) => ({
        key: stepKey,
        tasks: prev?.key === stepKey ? [...prev.tasks, task] : [task]
      }))
    }
  }, [whole, stepKey])
  useLayoutEffect(() => {
    const endPractice = startPractice(
      createPracticeServer(
        () => current.current,
        (task) => approveRef.current(task)
      )
    )
    const restoreWhatWorks = practiseWhatWorks()
    return () => {
      restoreWhatWorks()
      endPractice()
    }
  }, [])

  // The story draws in its own layer on the body, above any dialog the page opens.
  const [layer] = useState(() => {
    const element = document.createElement('div')
    element.dataset.tourLayer = ''
    element.style.pointerEvents = 'auto'
    return element
  })
  const overlay = useRef<HTMLElement | null>(layer)
  useLayoutEffect(() => {
    document.body.append(layer)
    // A dialog on the page closes when it hears a press or focus outside itself, so it must not hear these.
    const keep = (event: Event) => event.stopPropagation()
    const kinds = ['pointerdown', 'mousedown', 'touchstart', 'focusin'] as const
    for (const kind of kinds) layer.addEventListener(kind, keep)
    return () => {
      for (const kind of kinds) layer.removeEventListener(kind, keep)
      layer.remove()
    }
  }, [layer])

  // A sample run belongs to the Manager's chapter: going back before it, Lim's case is as it was.
  useEffect(() => {
    if (index < firstWhatWorks) undoWhatWorks()
  }, [index])

  const press = step.press && !(step.press.inPlace && approvedHere) ? step.press : undefined
  const shownStep = press === step.press ? step : { ...step, press: undefined }
  const advance = () => (last ? onEnd(true) : onGoTo(index + 1))
  const next = () => {
    if (press?.inPlace) {
      const target = document.querySelector<HTMLElement>(press.target)
      if (target) {
        onStage(() => target.click())
        return
      }
    }
    advance()
  }
  const back = () => onGoTo(index - 1)
  useStageGuard({
    overlay,
    lit: press?.target,
    inPlace: press?.inPlace,
    onNext: advance,
    onBack: back,
    onEnd: () => onEnd(last)
  })
  useStageActions(step.route === '/ai' && step.thread ? { ...step, stage: undefined } : step, scene)
  useEffect(() => {
    layer.querySelector<HTMLElement>('[data-tour-next]')?.focus({ preventScroll: true })
  }, [layer, index])

  const controls = { onBack: back, onNext: next, canBack: index > 0, last }
  return (
    <>
      <PracticePersona profile={step.who}>
        {/* The tour's own unsaved chats: nothing is read from or saved to a real thread. */}
        <ChatProvider saved={false}>
          <StageChat step={step} scene={scene} snapshot={snapshot} />
          <PracticeSnapshot snapshot={snapshot}>
            <MemoryRouter key={scene} initialEntries={[placeOf(step)]}>
              <ScrollToTop />
              <StageRoute step={step} />
              <App />
            </MemoryRouter>
          </PracticeSnapshot>
        </ChatProvider>
      </PracticePersona>
      {createPortal(
        <>
          <TourStepBar index={index} onGoTo={onGoTo} onEnd={() => onEnd(last)} />
          {shownStep.target ? (
            <Spotlight step={{ ...shownStep, target: shownStep.target }} {...controls} />
          ) : (
            <StoryCard step={shownStep} snapshot={whole} onRestart={() => onGoTo(0)} {...controls} />
          )}
        </>,
        layer
      )}
    </>
  )
}
