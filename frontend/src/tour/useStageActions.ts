/**
 * Does on the page what a step asks for before the person reads it: opens the
 * comparison, finds the unit, runs a sample, asks a question. Each waits for its
 * control to be there, because the page may still be drawing.
 */
import { useEffect } from 'react'
import { askMortarAI } from '@/components/brain/askBus'
import type { StageAction, TourStep } from './story/script'
import { onStage } from './useStageGuard'

const LOOK_AGAIN_MS = 60
const GIVE_UP_MS = 5000

/** True once the action is done; false while its control is not on the page yet. */
function act(action: StageAction): boolean {
  if ('ask' in action) {
    onStage(() => askMortarAI(action.ask))
    return true
  }
  const control = document.querySelector<HTMLElement>(action.click)
  if (!control) return false
  onStage(() => control.click())
  return true
}

/** `scene` changes when the page is opened fresh, so its actions run again. */
export function useStageActions(step: TourStep, scene: number) {
  useEffect(() => {
    const todo = [...(step.stage ?? [])]
    const startedAt = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    const next = () => {
      const action = todo[0]
      if (!action || Date.now() - startedAt > GIVE_UP_MS) return
      if (act(action)) todo.shift()
      timer = setTimeout(next, LOOK_AGAIN_MS)
    }
    timer = setTimeout(next, LOOK_AGAIN_MS)
    return () => clearTimeout(timer)
  }, [step, scene])
}
