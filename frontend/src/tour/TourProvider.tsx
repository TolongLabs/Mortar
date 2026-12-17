/**
 * Runs the Guided Tour in place of the app. It sits above the router and the
 * signed-in workspace: while the tour runs neither is on the page, and when it
 * ends both open again where the person left them, with fresh data.
 */
import { Suspense, createContext, lazy, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { TOUR_STEPS, flowsOn } from './story/script'

const TourStage = lazy(() => import('./TourStage'))

type TourContextValue = {
  active: boolean
  /** The step the person left part way, to carry on from; `null` when there is none. */
  leftAt: number | null
  /** True from the end of a tour until the next one, so focus can return to the button. */
  ended: boolean
  start: (from?: number) => void
  /** Called once focus is back on the tour button, so a later page change does not move it there again. */
  settle: () => void
}
const TourContext = createContext<TourContextValue>({
  active: false,
  leftAt: null,
  ended: false,
  start: () => {},
  settle: () => {}
})
export const useTour = () => useContext(TourContext)

export function TourProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false)
  const [ended, setEnded] = useState(false)
  const [leftAt, setLeftAt] = useState<number | null>(null)
  const [{ index, scene }, setAt] = useState({ index: 0, scene: 0 })

  const goTo = useCallback((next: number) => {
    if (next < 0 || next >= TOUR_STEPS.length) return
    setAt((at) => ({ index: next, scene: flowsOn(at.index, next) ? at.scene : at.scene + 1 }))
  }, [])
  const start = useCallback((from = 0) => {
    setAt((at) => ({ index: from, scene: at.scene + 1 }))
    setActive(true)
    setEnded(false)
  }, [])
  const end = (finished: boolean) => {
    setLeftAt(finished || index === 0 ? null : index)
    setActive(false)
    setEnded(true)
  }

  const settle = useCallback(() => setEnded(false), [])
  const value = useMemo(() => ({ active, leftAt, ended, start, settle }), [active, leftAt, ended, start, settle])
  return (
    <TourContext.Provider value={value}>
      {active ? (
        <Suspense fallback={<div className="h-dvh bg-v2-canvas" />}>
          <TourStage index={index} scene={scene} onGoTo={goTo} onEnd={end} />
        </Suspense>
      ) : (
        children
      )}
    </TourContext.Provider>
  )
}
