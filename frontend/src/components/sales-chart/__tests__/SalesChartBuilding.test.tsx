import { act, fireEvent, render, screen, within } from '@testing-library/react'
import * as THREE from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { chartUnits, DEFAULT_PROJECT_SETTINGS, type PlanJson } from '@mortar/core'

const r3fState = vi.hoisted(() => ({
  domElement: null as unknown as HTMLCanvasElement,
  camera: null as unknown as THREE.PerspectiveCamera,
  controls: null as unknown as {
    target: THREE.Vector3
    minPolarAngle: number
    maxPolarAngle: number
    minAzimuthAngle: number
    maxAzimuthAngle: number
    enablePan: boolean
    update: ReturnType<typeof vi.fn>
    addEventListener: ReturnType<typeof vi.fn>
    removeEventListener: ReturnType<typeof vi.fn>
  },
  invalidate: null as unknown as ReturnType<typeof vi.fn>,
  state: {} as {
    size: { width: number; height: number }
    camera: THREE.PerspectiveCamera
    controls: {
      target: THREE.Vector3
      minPolarAngle: number
      maxPolarAngle: number
      minAzimuthAngle: number
      maxAzimuthAngle: number
      enablePan: boolean
      update: ReturnType<typeof vi.fn>
      addEventListener: ReturnType<typeof vi.fn>
      removeEventListener: ReturnType<typeof vi.fn>
    }
    scene: THREE.Scene
    gl: {
      domElement: HTMLCanvasElement
      render: ReturnType<typeof vi.fn>
      autoClear: boolean
      shadowMap: { needsUpdate: boolean }
    }
    invalidate: ReturnType<typeof vi.fn>
    get: () => unknown
  }
}))

const useFrameMock = vi.hoisted(() => vi.fn())
const gltfFail = vi.hoisted(() => new Set<string>())

const layoutMock = vi.hoisted(() => ({
  fetchUnitLayout: vi.fn(async () => ({ layout: null as string | null, source: null, plan: null as PlanJson | null }))
}))

vi.mock('@react-three/fiber', async () => {
  const React = await import('react')
  return {
    Canvas: ({ children }: { children?: React.ReactNode }) => <div data-testid="r3f-canvas">{children}</div>,
    createPortal: (children: React.ReactNode) => children,
    useThree: (selector: (s: typeof r3fState.state) => unknown) => selector(r3fState.state),
    useFrame: useFrameMock
  }
})

vi.mock('@react-three/drei', () => ({
  OrbitControls: ({ enablePan }: { enablePan?: boolean }) => (
    <div data-testid="orbit-controls" data-enable-pan={String(Boolean(enablePan))} />
  ),
  ContactShadows: () => null,
  useGLTF: Object.assign(
    (url: string) => {
      if (gltfFail.has(url)) throw new Error('model failed')
      return { scene: new THREE.Group() }
    },
    { clear: () => {} }
  ),
  useTexture: Object.assign(() => ({}), { clear: () => {} })
}))

vi.mock('@/components/sales-chart/interior/layoutLookup', () => ({
  fetchUnitLayout: layoutMock.fetchUnitLayout
}))

vi.mock('@/lib/renovation', () => ({
  useRenovationPackages: () => ({
    packages: [{ id: 'pkg-1', name: 'Warm Minimalist', priceRm: 38000, packId: 'warm', finishId: 'warm' }]
  })
}))

import { Framing, SalesChartBuilding, WheelZoom } from '../SalesChartBuilding'
import { BuildingMaterial, BuildingMaterials } from '../materials'
import { DetailBudget, supportsDetail } from '../WorldEnvironment'
import UnitInterior, { InteriorChrome, Rig } from '../interior/InteriorScene'
import { entryViewpoint, viewpoints } from '../interior/geometry'
import type { TowerCam } from '../interior/types'
import { siteModel } from '../siteModel'
import { towerModel } from '../towerModel'

const domElement = document.createElement('canvas')
domElement.getBoundingClientRect = () =>
  ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => {} }) as DOMRect
const camera = new THREE.PerspectiveCamera(30, 800 / 600, 1, 5000)
const controls = {
  target: new THREE.Vector3(0, 10, 0),
  minPolarAngle: 0.01,
  maxPolarAngle: Math.PI / 2 - 0.02,
  minAzimuthAngle: -Infinity,
  maxAzimuthAngle: Infinity,
  enablePan: true,
  update: vi.fn(() => {
    camera.lookAt(controls.target)
    camera.updateMatrixWorld()
  }),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn()
}
const invalidate = vi.fn()
const getParameter = vi.fn(() => 'GPU')
const getContext = () => ({ getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 37446 }), getParameter })
Object.assign(r3fState.state, {
  size: { width: 800, height: 600 },
  camera,
  controls,
  scene: new THREE.Scene(),
  gl: { domElement, getContext, render: vi.fn(), autoClear: true, shadowMap: { needsUpdate: false } },
  invalidate,
  get: () => r3fState.state
})
Object.assign(r3fState, { domElement, camera, controls, invalidate })

vi.spyOn(THREE.PMREMGenerator.prototype, 'fromScene').mockReturnValue({
  texture: new THREE.Texture(),
  dispose: () => {}
} as unknown as THREE.WebGLRenderTarget)
vi.spyOn(THREE.PMREMGenerator.prototype, 'dispose').mockImplementation(() => {})

const origCreateElement = document.createElement.bind(document)
vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
  const el = origCreateElement(tagName, options)
  const lower = tagName.toLowerCase()
  if (lower === 'instancedmesh') {
    Object.assign(el, {
      setMatrixAt: () => {},
      setColorAt: () => {},
      computeBoundingSphere: () => {},
      instanceMatrix: { needsUpdate: false },
      instanceColor: { needsUpdate: false }
    })
  } else if (lower === 'directionallight') {
    Object.assign(el, { shadow: { camera: new THREE.OrthographicCamera() } })
  }
  return el
}) as typeof document.createElement)

const SETTINGS = { ...DEFAULT_PROJECT_SETTINGS, blocks: ['A'], minFloor: 3, maxFloor: 4, unitsPerFloor: 2 }
const UNITS = chartUnits(SETTINGS, [])
const MODEL = towerModel(UNITS)
const SITE = siteModel(MODEL, 'The Project')

const PLAN: PlanJson = {
  version: 1,
  units: 'mm',
  bounds: { min: { x: 0, y: 0 }, max: { x: 10000, y: 8000 } },
  walls: [],
  rooms: [
    {
      type: 'LIVING',
      label: 'Living',
      outline: [
        { x: 0, y: 0 },
        { x: 5000, y: 0 },
        { x: 5000, y: 4000 },
        { x: 0, y: 4000 }
      ]
    },
    {
      type: 'MASTER BED',
      label: 'Master Bedroom',
      outline: [
        { x: 5000, y: 0 },
        { x: 10000, y: 0 },
        { x: 10000, y: 4000 },
        { x: 5000, y: 4000 }
      ]
    },
    {
      type: 'BED',
      label: 'Bedroom 1',
      outline: [
        { x: 0, y: 4000 },
        { x: 5000, y: 4000 },
        { x: 5000, y: 8000 },
        { x: 0, y: 8000 }
      ]
    },
    {
      type: 'BED',
      label: 'Bedroom 2',
      outline: [
        { x: 5000, y: 4000 },
        { x: 10000, y: 4000 },
        { x: 10000, y: 8000 },
        { x: 5000, y: 8000 }
      ]
    }
  ],
  anchors: [],
  warnings: []
}

function drawRoom() {
  const pass = useFrameMock.mock.calls.findLast(([, priority]) => priority === 1)
  act(() => pass![0](r3fState.state))
}

function makeFrame() {
  const s = 0.001
  return {
    c: { x: 5000, y: 4000 },
    s,
    diag: Math.hypot(10000, 8000),
    toWorld: (p: { x: number; y: number; h: number }) => new THREE.Vector3((p.x - 5000) * s, p.h * s, -(p.y - 4000) * s)
  }
}

function stubMatchMedia(opts: { lg?: boolean; reduced?: boolean; coarse?: boolean }) {
  const original = Object.getOwnPropertyDescriptor(window, 'matchMedia')
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: query.includes('1024px')
        ? Boolean(opts.lg)
        : query.includes('prefers-reduced-motion')
          ? Boolean(opts.reduced)
          : query.includes('pointer: coarse')
            ? Boolean(opts.coarse)
            : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {}
    })
  })
  return () => {
    if (original) Object.defineProperty(window, 'matchMedia', original)
    else Reflect.deleteProperty(window, 'matchMedia')
  }
}

describe('Building materials', () => {
  it('drops a slow hardware renderer for the session without counting demand idle time', () => {
    const restore = stubMatchMedia({ coarse: false })
    const renderer = r3fState.state.gl as unknown as THREE.WebGLRenderer
    const onSlow = vi.fn()
    const clock = vi.spyOn(performance, 'now')
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    try {
      expect(supportsDetail(renderer)).toBe(true)
      const sample = (ms: number) => {
        clock.mockReturnValueOnce(10000).mockReturnValueOnce(10000 + ms)
        useFrameMock.mock.lastCall![0]()
        raf.mock.lastCall![0](10000 + ms)
      }
      const first = render(<DetailBudget onSlow={onSlow} />)
      for (let index = 0; index < 12; index++) sample(400)
      for (let index = 0; index < 40; index++) sample(index < 5 ? 200 : 16)
      expect(onSlow).not.toHaveBeenCalled()
      first.unmount()
      render(<DetailBudget onSlow={onSlow} />)
      for (let index = 0; index < 12; index++) sample(16)
      for (let index = 0; index < 11; index++) sample(50)
      expect(onSlow).not.toHaveBeenCalled()
      sample(50)
      expect(onSlow).toHaveBeenCalledOnce()
      expect(supportsDetail(renderer)).toBe(false)
    } finally {
      sessionStorage.removeItem('mortar.salesChart.lowDetail')
      clock.mockRestore()
      raf.mockRestore()
      restore()
    }
  })

  it('drops when orbit or zoom frames run slow after a fast still start, and only once', () => {
    const restore = stubMatchMedia({ coarse: false })
    const onSlow = vi.fn()
    const clock = vi.spyOn(performance, 'now')
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1)
    try {
      const frame = (ms: number) => {
        const asked = raf.mock.calls.length
        clock.mockReturnValueOnce(10000).mockReturnValueOnce(10000 + ms)
        useFrameMock.mock.lastCall![0]()
        if (raf.mock.calls.length > asked) raf.mock.lastCall![0](10000 + ms)
      }
      render(<DetailBudget onSlow={onSlow} />)
      for (let index = 0; index < 12; index++) frame(400)
      for (let index = 0; index < 60; index++) frame(16)
      expect(onSlow).not.toHaveBeenCalled()
      for (let index = 0; index < 12; index++) frame(90)
      expect(onSlow).toHaveBeenCalledOnce()
      for (let index = 0; index < 12; index++) frame(90)
      expect(onSlow).toHaveBeenCalledOnce()
    } finally {
      sessionStorage.removeItem('mortar.salesChart.lowDetail')
      clock.mockRestore()
      raf.mockRestore()
      restore()
    }
  })

  const sample = (
    <BuildingMaterials>
      <BuildingMaterial surface="unit" />
      <BuildingMaterial surface="structure" />
    </BuildingMaterials>
  )
  const draw = (environment: THREE.Texture | null) =>
    act(() => useFrameMock.mock.lastCall![0]({ scene: { environment } }))

  it.each([
    { coarse: true, renderer: 'GPU' },
    { coarse: false, renderer: 'ANGLE (SwiftShader)' },
    { coarse: false, renderer: 'llvmpipe (LLVM)' }
  ])('keeps flat materials without loading maps on $renderer, coarse: $coarse', ({ coarse, renderer }) => {
    const restore = stubMatchMedia({ coarse })
    getParameter.mockReturnValueOnce(renderer)
    const load = vi.spyOn(THREE.TextureLoader.prototype, 'load')
    try {
      const { container } = render(sample)
      draw(new THREE.Texture())
      expect(load).not.toHaveBeenCalled()
      expect(container.querySelectorAll('meshLambertMaterial')).toHaveLength(2)
      expect(container.querySelector('meshStandardMaterial')).toBeNull()
    } finally {
      getParameter.mockReset()
      load.mockRestore()
      restore()
    }
  })

  it('swaps after the last map, redraws and falls back when the environment goes away', () => {
    const restore = stubMatchMedia({ coarse: false })
    const load = vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => new THREE.Texture())
    try {
      const { container } = render(sample)
      expect(load).not.toHaveBeenCalled()
      draw(new THREE.Texture())
      expect(load).toHaveBeenCalledTimes(3)
      const finish = (index: number) => act(() => load.mock.calls[index]![1]!(new THREE.Texture()))
      finish(0)
      finish(1)
      expect(container.querySelectorAll('meshLambertMaterial')).toHaveLength(2)
      invalidate.mockClear()
      finish(2)
      expect(invalidate).toHaveBeenCalled()
      expect(container.querySelectorAll('meshStandardMaterial')).toHaveLength(2)
      draw(null)
      expect(container.querySelectorAll('meshLambertMaterial')).toHaveLength(2)
    } finally {
      load.mockRestore()
      restore()
    }
  })
})

describe('SalesChartBuilding camera and HUD fixes', () => {
  beforeEach(() => {
    r3fState.camera.position.set(0, 40, 80)
    r3fState.camera.zoom = 1
    r3fState.camera.fov = 30
    r3fState.camera.lookAt(0, 10, 0)
    r3fState.camera.updateProjectionMatrix()
    r3fState.camera.updateMatrixWorld()
    r3fState.controls.target.set(0, 10, 0)
    r3fState.controls.minPolarAngle = 0.01
    r3fState.controls.maxPolarAngle = Math.PI / 2 - 0.02
    r3fState.controls.enablePan = true
    r3fState.controls.update.mockClear()
    layoutMock.fetchUnitLayout.mockReset()
    layoutMock.fetchUnitLayout.mockResolvedValue({ layout: null, source: null, plan: null })
  })

  it('signals Framing readiness only on the final frame, including reduced motion', () => {
    const restore = stubMatchMedia({ reduced: false })
    const callbacks = new Map<number, FrameRequestCallback>()
    let nextId = 1
    let now = 0
    const origRaf = window.requestAnimationFrame
    const origCancel = window.cancelAnimationFrame
    const origNow = performance.now
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      const id = nextId++
      callbacks.set(id, cb)
      return id
    }) as typeof window.requestAnimationFrame
    window.cancelAnimationFrame = ((id: number) => {
      callbacks.delete(id)
    }) as typeof window.cancelAnimationFrame
    performance.now = () => now
    try {
      const onFramed = vi.fn()
      const resumeRef = { current: null }
      const tweeningRef = { current: false }
      const { rerender, unmount } = render(
        <Framing
          model={MODEL}
          site={SITE}
          focus={null}
          side="front"
          nonce={0}
          resumeRef={resumeRef}
          tweeningRef={tweeningRef}
          paused={false}
          onFramed={onFramed}
        />
      )
      expect(onFramed).toHaveBeenCalledTimes(1)

      onFramed.mockClear()
      rerender(
        <Framing
          model={MODEL}
          site={SITE}
          focus="A"
          side="front"
          nonce={1}
          resumeRef={resumeRef}
          tweeningRef={tweeningRef}
          paused={false}
          onFramed={onFramed}
        />
      )
      expect(onFramed).not.toHaveBeenCalled()

      const firstStep = [...callbacks.values()][0]
      callbacks.clear()
      now = 50
      firstStep?.(50)
      expect(onFramed).not.toHaveBeenCalled()

      const finalStep = [...callbacks.values()][0]
      callbacks.clear()
      now = 250
      finalStep?.(250)
      expect(onFramed).toHaveBeenCalledTimes(1)
      unmount()

      const restoreReduced = stubMatchMedia({ reduced: true })
      const onReducedFramed = vi.fn()
      const reducedRender = render(
        <Framing
          model={MODEL}
          site={SITE}
          focus="A"
          side="back"
          nonce={2}
          resumeRef={{ current: null }}
          tweeningRef={{ current: false }}
          paused={false}
          onFramed={onReducedFramed}
        />
      )
      expect(onReducedFramed).toHaveBeenCalledTimes(1)
      reducedRender.unmount()
      restoreReduced()
    } finally {
      window.requestAnimationFrame = origRaf
      window.cancelAnimationFrame = origCancel
      performance.now = origNow
      restore()
    }
  })

  it('keeps the card hidden for a no-layout unit until Framing lands, and cancels if deselected', async () => {
    const restore = stubMatchMedia({ lg: true, reduced: false })
    const callbacks = new Map<number, FrameRequestCallback>()
    let nextId = 1
    let now = 0
    const origRaf = window.requestAnimationFrame
    const origCancel = window.cancelAnimationFrame
    const origNow = performance.now
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      const id = nextId++
      callbacks.set(id, cb)
      return id
    }) as typeof window.requestAnimationFrame
    window.cancelAnimationFrame = ((id: number) => {
      callbacks.delete(id)
    }) as typeof window.cancelAnimationFrame
    performance.now = () => now
    try {
      const onCardReady = vi.fn()
      const { rerender } = render(
        <SalesChartBuilding units={UNITS} lit={null} selected={null} onSelect={vi.fn()} onCardReady={onCardReady} />
      )
      onCardReady.mockClear()

      rerender(
        <SalesChartBuilding units={UNITS} lit={null} selected="A-03-01" onSelect={vi.fn()} onCardReady={onCardReady} />
      )
      await act(async () => {
        await Promise.resolve()
      })
      expect(onCardReady).not.toHaveBeenCalledWith(true)

      now = 250
      const step = [...callbacks.values()].pop()
      callbacks.clear()
      act(() => {
        step?.(250)
      })
      expect(onCardReady).toHaveBeenCalledWith(true)

      onCardReady.mockClear()
      rerender(
        <SalesChartBuilding units={UNITS} lit={null} selected="A-03-02" onSelect={vi.fn()} onCardReady={onCardReady} />
      )
      await act(async () => {
        await Promise.resolve()
      })
      expect(onCardReady).not.toHaveBeenCalledWith(true)

      rerender(
        <SalesChartBuilding units={UNITS} lit={null} selected={null} onSelect={vi.fn()} onCardReady={onCardReady} />
      )
      now = 500
      for (const cb of [...callbacks.values()]) cb(500)
      expect(onCardReady).not.toHaveBeenCalledWith(true)
    } finally {
      window.requestAnimationFrame = origRaf
      window.cancelAnimationFrame = origCancel
      performance.now = origNow
      restore()
    }
  })

  it('still calls onEntered when entry is interrupted by a room preset or a cancelled departure', () => {
    const restore = stubMatchMedia({ reduced: false })
    const callbacks = new Map<number, FrameRequestCallback>()
    let nextId = 1
    let now = 0
    const origRaf = window.requestAnimationFrame
    const origCancel = window.cancelAnimationFrame
    const origNow = performance.now
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      const id = nextId++
      callbacks.set(id, cb)
      return id
    }) as typeof window.requestAnimationFrame
    window.cancelAnimationFrame = ((id: number) => {
      callbacks.delete(id)
    }) as typeof window.cancelAnimationFrame
    performance.now = () => now
    // Frames at 60 fps until the flight's animation frames stop.
    const flyToEnd = () => {
      for (let i = 0; i < 400; i++) {
        const step = [...callbacks.values()].pop()
        if (!step) return
        callbacks.clear()
        now += 16
        step(now)
      }
    }
    try {
      const vps = viewpoints(PLAN)
      const frame = makeFrame()
      const towerCam = { current: null as TowerCam | null }
      const onEntered = vi.fn()
      const onExit = vi.fn()

      const { rerender } = render(
        <Rig
          frame={frame}
          plan={PLAN}
          vps={vps}
          preset={{ id: '', n: 0 }}
          leaving={false}
          towerCam={towerCam}
          onEntered={onEntered}
          onExit={onExit}
        />
      )
      expect(onEntered).not.toHaveBeenCalled()

      rerender(
        <Rig
          frame={frame}
          plan={PLAN}
          vps={vps}
          preset={{ id: 'room-1', n: 1 }}
          leaving={false}
          towerCam={towerCam}
          onEntered={onEntered}
          onExit={onExit}
        />
      )
      flyToEnd()
      expect(onEntered).toHaveBeenCalledTimes(1)

      onEntered.mockClear()
      rerender(
        <Rig
          frame={frame}
          plan={PLAN}
          vps={vps}
          preset={{ id: 'room-1', n: 1 }}
          leaving
          towerCam={towerCam}
          onEntered={onEntered}
          onExit={onExit}
        />
      )
      rerender(
        <Rig
          frame={frame}
          plan={PLAN}
          vps={vps}
          preset={{ id: 'room-1', n: 1 }}
          leaving={false}
          towerCam={towerCam}
          onEntered={onEntered}
          onExit={onExit}
        />
      )
      expect(onExit).not.toHaveBeenCalled()
      flyToEnd()
      expect(onEntered).toHaveBeenCalledTimes(1)
    } finally {
      window.requestAnimationFrame = origRaf
      window.cancelAnimationFrame = origCancel
      performance.now = origNow
      restore()
    }
  })

  it('waits for the room to be ready before flying in, and slows on a stalled frame instead of skipping', () => {
    const restore = stubMatchMedia({ reduced: false })
    const callbacks = new Map<number, FrameRequestCallback>()
    let nextId = 1
    let now = 0
    const origRaf = window.requestAnimationFrame
    const origCancel = window.cancelAnimationFrame
    const origNow = performance.now
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      const id = nextId++
      callbacks.set(id, cb)
      return id
    }) as typeof window.requestAnimationFrame
    window.cancelAnimationFrame = ((id: number) => {
      callbacks.delete(id)
    }) as typeof window.cancelAnimationFrame
    performance.now = () => now
    try {
      const vps = viewpoints(PLAN)
      const frame = makeFrame()
      const onEntered = vi.fn()
      const props = {
        frame,
        plan: PLAN,
        vps,
        preset: { id: '', n: 0 },
        leaving: false,
        towerCam: { current: null as TowerCam | null },
        onEntered,
        onExit: vi.fn()
      }
      const { rerender } = render(<Rig {...props} ready={false} />)
      expect(callbacks.size).toBe(0)

      rerender(<Rig {...props} ready />)
      expect(callbacks.size).toBe(1)
      // One frame stalls for 2 s, longer than the whole 1.3 s flight, as a cold room's first upload can.
      const stalled = [...callbacks.values()].pop()
      callbacks.clear()
      now = 2000
      stalled?.(now)
      expect(onEntered).not.toHaveBeenCalled()
      expect(callbacks.size).toBe(1)
    } finally {
      window.requestAnimationFrame = origRaf
      window.cancelAnimationFrame = origCancel
      performance.now = origNow
      restore()
    }
  })

  it('reports ready once the room is loaded and compiled, so the walk-in cover lifts', async () => {
    const restore = stubMatchMedia({ reduced: true })
    const origFetch = globalThis.fetch
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ phonePrefix: 'phone/', packs: { bare: { name: 'Bare', items: {} } }, finishes: {} })
    })) as unknown as typeof fetch
    try {
      const onReady = vi.fn()
      const unit = (
        <UnitInterior
          unit="A-12-03"
          plan={PLAN}
          packId="bare"
          finishId="bare"
          mode="bare"
          tier="desktop"
          onReady={onReady}
          onExit={vi.fn()}
          place={{ center: [0, 0, 0], size: [10, 10], back: false }}
          leaving={false}
          preset={{ id: '', n: 0 }}
          towerCam={{ current: null }}
        />
      )
      const { gl, scene } = r3fState.state
      gl.render.mockClear()
      const { rerender } = render(unit)
      expect(onReady).not.toHaveBeenCalled()
      drawRoom()
      expect(gl.render).toHaveBeenNthCalledWith(1, scene, camera)
      expect(gl.render.mock.calls[1]![0]).not.toBe(scene)
      expect(gl.autoClear).toBe(true)
      expect(THREE.PMREMGenerator.prototype.fromScene).not.toHaveBeenCalled()
      expect(onReady).not.toHaveBeenCalled()
      drawRoom()
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 100))
      })
      // A later render, as setting ready itself causes, must not cancel the pending report.
      rerender(unit)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 100))
      })
      expect(onReady).toHaveBeenCalledTimes(1)
    } finally {
      globalThis.fetch = origFetch
      restore()
    }
  })

  it('counts a furniture model that fails to load once, so the room settles and reports ready', async () => {
    const restore = stubMatchMedia({ reduced: true })
    const origFetch = globalThis.fetch
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => {})
    gltfFail.add('/interior/broken.glb')
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        phonePrefix: 'phone/',
        packs: {
          bare: { name: 'Bare', items: {} },
          warm: {
            name: 'Warm',
            items: { SOFA: { glb: 'broken.glb', w: 1800, d: 800, h: 700, scale: 1000, room: 'LIVING' } }
          }
        },
        finishes: {}
      })
    })) as unknown as typeof fetch
    try {
      const onReady = vi.fn()
      const unit = (
        <UnitInterior
          unit="A-12-03"
          plan={{ ...PLAN, anchors: [{ slot: 'SOFA', at: { x: 5000, y: 4000 }, rotation: 0 }] } as PlanJson}
          packId="warm"
          finishId="bare"
          mode="renovated"
          tier="desktop"
          onReady={onReady}
          onExit={vi.fn()}
          place={{ center: [0, 0, 0], size: [10, 10], back: false }}
          leaving={false}
          preset={{ id: '', n: 0 }}
          towerCam={{ current: null }}
        />
      )
      const { rerender } = render(unit)
      drawRoom()
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 200))
      })
      rerender(unit)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 200))
      })
      expect(errors.mock.calls.some(([message]) => String(message).includes('Maximum update depth'))).toBe(false)
      expect(onReady).toHaveBeenCalledTimes(1)
    } finally {
      gltfFail.clear()
      globalThis.fetch = origFetch
      errors.mockRestore()
      warns.mockRestore()
      restore()
    }
  })

  it('does not touch enablePan and restores exterior polar limits even after towerCam clears before unmount', () => {
    const restore = stubMatchMedia({ reduced: true })
    try {
      const vps = viewpoints(PLAN)
      const frame = makeFrame()
      const towerCam = { current: null as TowerCam | null }
      r3fState.controls.enablePan = false
      const { rerender, unmount } = render(
        <Rig
          frame={frame}
          plan={PLAN}
          vps={vps}
          preset={{ id: '', n: 0 }}
          leaving={false}
          towerCam={towerCam}
          onEntered={vi.fn()}
          onExit={() => {
            towerCam.current = null
          }}
        />
      )
      expect(r3fState.controls.enablePan).toBe(false)
      r3fState.controls.enablePan = true

      rerender(
        <Rig
          frame={frame}
          plan={PLAN}
          vps={vps}
          preset={{ id: '', n: 0 }}
          leaving
          towerCam={towerCam}
          onEntered={vi.fn()}
          onExit={() => {
            towerCam.current = null
          }}
        />
      )
      expect(towerCam.current).toBeNull()
      r3fState.controls.minPolarAngle = 0
      r3fState.controls.maxPolarAngle = Math.PI
      unmount()

      expect(r3fState.controls.enablePan).toBe(true)
      expect(r3fState.controls.minPolarAngle).toBeCloseTo(0.01)
      expect(r3fState.controls.maxPolarAngle).toBeCloseTo(Math.PI / 2 - 0.02)
    } finally {
      restore()
    }
  })

  it('anchors WheelZoom on the y = 0 ground plane rather than the elevated target plane', () => {
    const restore = stubMatchMedia({ lg: true })
    try {
      render(<WheelZoom />)
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
      const raycaster = new THREE.Raycaster()
      const ndc = new THREE.Vector2(0.3, -0.2)
      const clientX = ((ndc.x + 1) / 2) * 800
      const clientY = ((1 - ndc.y) / 2) * 600

      raycaster.setFromCamera(ndc, r3fState.camera)
      const beforeGround = new THREE.Vector3()
      raycaster.ray.intersectPlane(plane, beforeGround)

      fireEvent.wheel(r3fState.domElement, { deltaY: -350, clientX, clientY })

      raycaster.setFromCamera(ndc, r3fState.camera)
      const afterGround = new THREE.Vector3()
      raycaster.ray.intersectPlane(plane, afterGround)

      expect(afterGround.distanceTo(beforeGround)).toBeLessThan(1e-5)
    } finally {
      restore()
    }
  })

  it('clears hover but skips camera work and redraw at the zoom limit', () => {
    const restore = stubMatchMedia({ lg: true })
    try {
      const onCameraChange = vi.fn()
      render(<WheelZoom onCameraChange={onCameraChange} />)
      camera.zoom = 8
      invalidate.mockClear()
      fireEvent.wheel(domElement, { deltaY: -120, clientX: 400, clientY: 300 })
      expect(onCameraChange).toHaveBeenCalledOnce()
      expect(controls.update).not.toHaveBeenCalled()
      expect(invalidate).not.toHaveBeenCalled()
      fireEvent.wheel(domElement, { deltaY: 120, clientX: 400, clientY: 300 })
      expect(camera.zoom).toBeLessThan(8)
      expect(invalidate).toHaveBeenCalledOnce()
    } finally {
      restore()
    }
  })

  it('calls WheelZoom onCameraChange on wheel so Building hover clears on camera zoom', () => {
    const restore = stubMatchMedia({ lg: true })
    try {
      const onCameraChange = vi.fn()
      render(<WheelZoom onCameraChange={onCameraChange} />)
      fireEvent.wheel(r3fState.domElement, { deltaY: -120, clientX: 400, clientY: 300 })
      expect(onCameraChange).toHaveBeenCalledTimes(1)
    } finally {
      restore()
    }
  })

  it('routes Reset View to the interior entry viewpoint while inside a unit', async () => {
    const restore = stubMatchMedia({ lg: true, reduced: true })
    layoutMock.fetchUnitLayout.mockResolvedValue({ layout: 'Type A', source: 'fixture', plan: PLAN })
    try {
      const vps = viewpoints(PLAN)
      const entry = entryViewpoint(vps, PLAN)
      const frame = makeFrame()
      const entryWorld = frame.toWorld(entry.eye)
      const towerCam = { current: null as TowerCam | null }
      const { rerender } = render(
        <Rig
          frame={frame}
          plan={PLAN}
          vps={vps}
          preset={{ id: '', n: 0 }}
          leaving={false}
          towerCam={towerCam}
          onEntered={vi.fn()}
          onExit={vi.fn()}
        />
      )
      rerender(
        <Rig
          frame={frame}
          plan={PLAN}
          vps={vps}
          preset={{ id: 'room-1', n: 1 }}
          leaving={false}
          towerCam={towerCam}
          onEntered={vi.fn()}
          onExit={vi.fn()}
        />
      )
      expect(r3fState.camera.position.distanceTo(entryWorld)).toBeGreaterThan(0.5)

      rerender(
        <Rig
          frame={frame}
          plan={PLAN}
          vps={vps}
          preset={{ id: '__entry__', n: 2 }}
          leaving={false}
          towerCam={towerCam}
          onEntered={vi.fn()}
          onExit={vi.fn()}
        />
      )
      expect(r3fState.camera.position.distanceTo(entryWorld)).toBeLessThan(1e-5)

      render(<SalesChartBuilding units={UNITS} lit={null} selected="A-03-01" onSelect={vi.fn()} />)
      await screen.findByRole('button', { name: 'Back To Building' })
      fireEvent.click(screen.getByRole('button', { name: 'Master Bedroom' }))
      expect(screen.getByRole('button', { name: 'Master Bedroom' }).getAttribute('aria-pressed')).toBe('true')
      fireEvent.click(screen.getByRole('button', { name: 'Reset View' }))
      expect(screen.getByRole('button', { name: 'Master Bedroom' }).getAttribute('aria-pressed')).toBe('false')
    } finally {
      restore()
    }
  })

  it('repositions desktop finish controls when narrow, keeps rooms unwrapped, and places phone controls below the canvas', async () => {
    const restoreDesktop = stubMatchMedia({ lg: true })
    try {
      const host = document.createElement('div')
      Object.defineProperty(host, 'clientWidth', { configurable: true, value: 592 })
      let measure = () => {}
      vi.stubGlobal(
        'ResizeObserver',
        class {
          constructor(callback: () => void) {
            measure = callback
          }
          observe() {}
          disconnect() {}
        }
      )
      const chrome = (mode: 'bare' | 'renovated') => (
        <InteriorChrome
          plan={PLAN}
          active=""
          onPreset={vi.fn()}
          onBack={vi.fn()}
          renovation={{
            mode,
            packages: [{ id: 'pkg-1', name: 'Warm Minimalist', priceRm: 38000, packId: 'warm', finishId: 'warm' }],
            packageId: mode === 'bare' ? null : 'pkg-1',
            onMode: vi.fn(),
            onPackage: vi.fn()
          }}
          variant="glass"
        />
      )
      const { container, rerender } = render(chrome('bare'), { container: document.body.appendChild(host) })
      const backBtn = within(container).getByRole('button', { name: 'Back To Building' })
      Object.defineProperty(backBtn, 'offsetParent', { configurable: true, value: host })
      Object.defineProperty(backBtn, 'offsetWidth', { configurable: true, value: 140 })
      const finishGroup = within(container).getByRole('group', { name: 'Interior finish' })
      Object.defineProperty(finishGroup, 'offsetWidth', { configurable: true, value: 160 })

      act(() => measure())
      expect(finishGroup.parentElement?.className).toContain('left-3')
      expect(finishGroup.parentElement?.className).toContain('top-14')

      // With room for the switch it is centred, and the package list never moves it.
      for (const width of [900, 1400]) {
        Object.defineProperty(host, 'clientWidth', { configurable: true, value: width })
        rerender(chrome('bare'))
        act(() => measure())
        const place = finishGroup.parentElement?.className
        expect(place).toContain('left-1/2')
        rerender(chrome('renovated'))
        act(() => measure())
        expect(finishGroup.parentElement?.className).toBe(place)
        const list = within(container).getByRole('combobox', { name: 'Renovation package' })
        expect(list.parentElement?.className).toContain('absolute')
      }

      const roomsGroup = within(container).getByRole('group', { name: 'Rooms' })
      expect(roomsGroup.className).toContain('overflow-x-auto')
      expect(within(roomsGroup).getByRole('button', { name: 'Master Bedroom' }).className).toContain(
        'whitespace-nowrap'
      )
      expect(within(roomsGroup).getByRole('button', { name: 'Bedroom 1' }).className).toContain('whitespace-nowrap')
      host.remove()
    } finally {
      vi.unstubAllGlobals()
      restoreDesktop()
    }

    const restorePhone = stubMatchMedia({ coarse: true, reduced: true })
    layoutMock.fetchUnitLayout.mockResolvedValue({ layout: 'Type A', source: 'fixture', plan: PLAN })
    try {
      render(<SalesChartBuilding units={UNITS} lit={null} selected="A-03-01" onSelect={vi.fn()} />)
      const backBtn = await screen.findByRole('button', { name: 'Back To Building' })
      const canvas = screen.getByTestId('r3f-canvas')
      const canvasArea = canvas.parentElement!.parentElement!
      expect(canvasArea.className).toContain('flex-1')
      expect(canvasArea.contains(backBtn)).toBe(false)
      const roomsGroup = screen.getByRole('group', { name: 'Rooms' })
      expect(roomsGroup.className).toContain('overflow-x-auto')
      expect(within(roomsGroup).getByRole('button', { name: 'Master Bedroom' }).className).toContain(
        'whitespace-nowrap'
      )
    } finally {
      restorePhone()
    }
  })

  it('renders the Bare and Renovated island as a rounded-full glass pill in unit view', () => {
    render(
      <InteriorChrome
        plan={PLAN}
        active=""
        onPreset={vi.fn()}
        onBack={vi.fn()}
        renovation={{
          mode: 'bare',
          packages: [{ id: 'pkg-1', name: 'Warm Minimalist', priceRm: 38000, packId: 'warm', finishId: 'warm' }],
          packageId: null,
          onMode: vi.fn(),
          onPackage: vi.fn()
        }}
        variant="glass"
      />
    )
    const finishGroup = screen.getByRole('group', { name: 'Interior finish' })
    expect(finishGroup.className).toContain('rounded-full')
    expect(finishGroup.className).toContain('bg-v2-glass-float')
    expect(within(finishGroup).getByRole('button', { name: 'Bare' })).toBeTruthy()
    expect(within(finishGroup).getByRole('button', { name: 'Renovated' })).toBeTruthy()
  })
})
