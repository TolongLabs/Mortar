import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Tower } from '@/components/landing/tower/Tower'
import type { TowerCell } from '@/components/landing/tower/towerCells'
import { BuildingBoundary } from '@/components/sales-chart/BuildingBoundary'
import { canUseWebGL } from '@/components/sales-chart/webgl'

const TowerScene = lazy(() => import('./TowerScene'))

type Phase = 'poster' | 'loading' | 'ready' | 'failed'

export function TowerPane({ lit }: { lit: (cell: TowerCell) => boolean }) {
  const container = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('poster')
  const failed = phase === 'failed'

  useEffect(() => {
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
    if (failed || !window.matchMedia || navigator.hardwareConcurrency <= 2 || (memory != null && memory <= 2)) return

    const pane = container.current!
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const idle = typeof window.requestIdleCallback === 'function'
    let handle: number | undefined
    function load() {
      if (window.innerWidth >= 900 && !reduce.matches && canUseWebGL()) setPhase('loading')
    }
    function cancel() {
      if (handle === undefined) return
      if (idle) window.cancelIdleCallback?.(handle)
      else window.clearTimeout(handle)
      handle = undefined
    }
    function update() {
      if (window.innerWidth < 900 || reduce.matches) {
        cancel()
        setPhase('poster')
      } else if (handle === undefined) {
        handle = idle ? window.requestIdleCallback(load) : window.setTimeout(load, 300)
      }
    }
    const loseContext = () => setPhase('failed')
    pane.addEventListener('webglcontextlost', loseContext, true)
    window.addEventListener('resize', update)
    reduce.addEventListener?.('change', update)
    update()
    return () => {
      cancel()
      pane.removeEventListener('webglcontextlost', loseContext, true)
      window.removeEventListener('resize', update)
      reduce.removeEventListener?.('change', update)
    }
  }, [failed])

  const ready = phase === 'ready'
  const poster = (
    <Tower
      size="pane"
      className={`tower-roomy ${ready ? 'opacity-0 motion-safe:transition-opacity motion-safe:duration-400' : ''}`}
      lit={lit}
    />
  )
  return (
    <div ref={container} className="relative flex w-full justify-center">
      <Suspense fallback={poster}>
        {poster}
        {(phase === 'loading' || ready) && (
          <div
            className={`absolute inset-x-0 -top-12 -bottom-6 motion-safe:transition-opacity motion-safe:duration-400 ${ready ? 'opacity-100' : 'opacity-0'}`}
          >
            <BuildingBoundary onFail={() => setPhase('failed')}>
              <TowerScene lit={lit} onReady={() => setPhase('ready')} />
            </BuildingBoundary>
          </div>
        )}
      </Suspense>
    </div>
  )
}
