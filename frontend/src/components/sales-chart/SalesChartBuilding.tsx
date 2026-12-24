/**
 * The Sales Chart's Building view: the project as a sales-gallery scale model.
 * Each block is a real tower (a double-loaded plate, slab edges, fins,
 * balconies, a core and a roof) on a podium, every unit a box in its state's
 * tone. It takes the same props as the Grid, so filters, the tooltip and the
 * unit card work the same way.
 *
 * DESIGN.md names this the one 3D surface in the product. Colours come from
 * CSS tokens; a hemisphere light and one soft-shadowed sun shade it; with a
 * filter on, the units it does not light and all structure turn see-through.
 * The scene renders on demand, never in a loop.
 */
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'
import { Canvas, events, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import type { ChartUnit } from '@mortar/core'
import { cn } from '@/lib/utils'
import { modelKey, towerModel, type Box, type TowerModel, type Vec3 } from './towerModel'
import { siteDetails, treeCrowns } from './siteDetails'
import { towerDetails } from './towerDetails'
import { sceneColors, type SceneColors } from './sceneColors'
import { DetailBudget, supportsDetail, useRefreshShadows, WorldEnvironment } from './WorldEnvironment'
import { BuildingMaterial, BuildingMaterials } from './materials'
import { siteModel, type SiteBox, type SiteMaterial, type SiteModel } from './siteModel'
import { Segmented, ViewControls } from './ViewControls'
import { clampToBounds } from './panClamp'
import { UnitTooltip, type TooltipAnchor } from './UnitTooltip'
import type { PlanJson } from '@mortar/core'
import type { TowerCam } from './interior/types'
import { detectTier } from './interior/tier'
import { fetchUnitLayout } from './interior/layoutLookup'
import { interiorOffer } from '@mortar/core'
import { useRenovationPackages } from '@/lib/renovation'

// The walk-in interior and its chrome share one lazy chunk; nothing else imports it.
const UnitInterior = lazy(() => import('./interior/InteriorScene'))
const InteriorChrome = lazy(() => import('./interior/InteriorScene').then((m) => ({ default: m.InteriorChrome })))

/** A unit the viewer is inside, or can enter: its code, drawing and layout name. */
type Inside = { code: string; plan: PlanJson; layout: string | null }
/** What the open canvas needs to draw the interior. */
type InteriorState = {
  inside: Inside
  leaving: boolean
  preset: { id: string; n: number }
  towerCam: RefObject<TowerCam | null>
  tier: 'phone' | 'desktop'
  packId: string
  finishId: string
  mode: 'bare' | 'renovated'
  onEntered: () => void
  onExit: () => void
  /** Told once the room is loaded and its first frame drawn, to lift the walk-in cover as the fly-in starts. */
  onDrawn: () => void
}

type SalesChartBuildingProps = {
  units: ChartUnit[]
  /** Units the active filter lights; `null` when no filter is on. */
  lit: ReadonlySet<string> | null
  selected: string | null
  onSelect: (unit: ChartUnit) => void
  /** Read out to screen readers in place of the canvas. */
  projectName?: string
  /** Told when the camera is inside a unit's interior, so the page can hide the card's close button. */
  onInteriorChange?: (inside: boolean) => void
  /** Told when the selected unit's card may appear (after fly-in, or after framing when no plan exists). */
  onCardReady?: (ready: boolean) => void
  /** Clears the page's unit selection when Back To Building or Esc leaves the interior. */
  onClearSelection?: () => void
  /** The renovation package on the selected unit's booking, if it has one: such a unit opens Renovated. */
  renovationPackageId?: string | null
  expanded?: boolean
  toolbarPresets?: HTMLDivElement | null
  /** The expanded chart's unit drawer is in. */
  drawerOpen?: boolean
}

type Side = 'front' | 'back'

/** The camera starts from the front left, about 30° above the deck. */
const START_AZIMUTH = -0.6
const START_POLAR = Math.PI / 2 - 0.52
const FOV = 30
const FIT_MARGIN = 1.06
const TWEEN_MS = 200
/** A click that travelled further than this since pointer down was a drag. */
const DRAG_PX = 4
const GHOST_OPACITY = 0.1
const STRUCTURE_GHOST_OPACITY = 0.16
/** The camera stays from straight above down to ground level, never below the ground. */
const MIN_POLAR = 0.01
const MAX_POLAR = Math.PI / 2 - 0.02
const LG_MEDIA_QUERY = '(min-width: 1024px)'

function isWideViewport(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(LG_MEDIA_QUERY).matches
}

/** The colours, re-read whenever the theme class on `<html>` changes. */
function useSceneColors() {
  const read = useCallback(() => {
    const root = document.documentElement
    const style = getComputedStyle(root)
    return { colors: sceneColors((name) => style.getPropertyValue(name)), dark: root.classList.contains('dark') }
  }, [])
  const [colors, setColors] = useState(read)
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const next = read()
      setColors((previous) =>
        previous.dark === next.dark &&
        (Object.keys(next.colors) as (keyof SceneColors)[]).every((key) => previous.colors[key] === next.colors[key])
          ? previous
          : next
      )
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style']
    })
    return () => observer.disconnect()
  }, [read])
  return colors
}

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** The eight corners of a box of `size` round its centre. */
function boxCorners(size: Vec3): THREE.Vector3[] {
  const corners: THREE.Vector3[] = []
  for (const sx of [-1, 1])
    for (const sy of [-1, 1])
      for (const sz of [-1, 1])
        corners.push(new THREE.Vector3((sx * size[0]) / 2, (sy * size[1]) / 2, (sz * size[2]) / 2))
  return corners
}

/**
 * The distance from the target at which every point (relative to the target)
 * fits the canvas, seen along `direction` (from the target towards the camera).
 */
function fitDistance(points: THREE.Vector3[], direction: THREE.Vector3, aspect: number): number {
  const toCamera = direction.clone().normalize()
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), toCamera).normalize()
  const up = new THREE.Vector3().crossVectors(toCamera, right)
  const tanV = Math.tan((FOV * Math.PI) / 360)
  const tanH = tanV * aspect
  let distance = 0
  for (const point of points) {
    const depth = point.dot(toCamera)
    distance = Math.max(distance, depth + Math.abs(point.dot(right)) / tanH, depth + Math.abs(point.dot(up)) / tanV)
  }
  return distance * FIT_MARGIN
}

/**
 * What the All framing fits: the plinth's four top corners and each tower's
 * top, not the whole bounding box, whose top corners hang in empty sky.
 */
function allFrame(site: SiteModel, model: TowerModel): { center: Vec3; points: THREE.Vector3[] } {
  const { min, max } = site.bounds
  const raw: THREE.Vector3[] = []
  for (const x of [min[0], max[0]]) for (const z of [min[2], max[2]]) raw.push(new THREE.Vector3(x, 0, z))
  for (const t of model.towers)
    for (const dx of [-1, 1])
      for (const dz of [-1, 1])
        raw.push(new THREE.Vector3(t.center[0] + (dx * t.size[0]) / 2, t.size[1], t.center[2] + (dz * t.size[2]) / 2))
  const box = new THREE.Box3().setFromPoints(raw)
  const center = box.getCenter(new THREE.Vector3())
  return { center: [center.x, center.y, center.z], points: raw.map((p) => p.clone().sub(center)) }
}

type OrbitLike = { target: THREE.Vector3; update: () => void }

/**
 * Frames the model, or one tower, from the front or the back at the starting
 * height: on mount, when the canvas or the model's shape changes, and on every
 * preset click. It turns the short way round, so Front to Back never swings
 * through the building. A data refresh that only recolours units leaves the
 * camera where the viewer put it.
 */
/** Where the camera stood when its canvas went away. */
type CameraState = { position: THREE.Vector3; target: THREE.Vector3; zoom: number }

export function Framing({
  model,
  site,
  focus,
  side,
  nonce,
  resumeRef,
  tweeningRef,
  paused,
  onFramed,
  onCameraChange
}: {
  paused: boolean
  model: TowerModel
  /** The All framing fits the whole model on its plinth. */
  site: SiteModel
  focus: string | null
  side: Side
  nonce: number
  /** Saved on unmount; the next canvas starts from it instead of the preset. */
  resumeRef: RefObject<CameraState | null>
  /** True while a preset frame or tween is updating the camera, so pan clamping stays out of the way. */
  tweeningRef: RefObject<boolean>
  onFramed?: () => void
  onCameraChange?: () => void
}) {
  const shape = modelKey(model)
  const latest = useRef(model)
  const latestSite = useRef(site)
  const onFramedRef = useRef(onFramed)
  const onCameraChangeRef = useRef(onCameraChange)
  useEffect(() => {
    latest.current = model
    latestSite.current = site
    onFramedRef.current = onFramed
    onCameraChangeRef.current = onCameraChange
  })
  const width = useThree((s) => s.size.width)
  const height = useThree((s) => s.size.height)
  const get = useThree((s) => s.get)
  const first = useRef(true)
  const pausedRef = useRef(paused)
  useEffect(() => {
    pausedRef.current = paused
  })

  useEffect(() => {
    // Inside a unit the interior owns the camera.
    if (pausedRef.current) return
    onCameraChangeRef.current?.()
    const { camera, invalidate } = get()
    const controls = get().controls as unknown as OrbitLike | null
    const current = latest.current
    const tower = focus ? current.towers.find((t) => t.block === focus) : undefined
    const frame = tower
      ? { center: tower.center, points: boxCorners(tower.size) }
      : allFrame(latestSite.current, current)
    const toTarget = new THREE.Vector3(...frame.center)
    const to = new THREE.Spherical(1, START_POLAR, START_AZIMUTH + (side === 'back' ? Math.PI : 0))
    to.radius = fitDistance(frame.points, new THREE.Vector3().setFromSpherical(to), width / Math.max(1, height))
    const fromTarget = controls ? controls.target.clone() : toTarget.clone()
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(fromTarget))
    // The short way round.
    let turn = to.theta - from.theta
    turn = Math.atan2(Math.sin(turn), Math.cos(turn))
    const fromZoom = camera.zoom

    const apply = (t: number) => {
      const target = fromTarget.clone().lerp(toTarget, t)
      const spherical = new THREE.Spherical(
        from.radius + (to.radius - from.radius) * t,
        from.phi + (to.phi - from.phi) * t,
        from.theta + turn * t
      )
      camera.position.copy(target.clone().add(new THREE.Vector3().setFromSpherical(spherical)))
      camera.zoom = fromZoom + (1 - fromZoom) * t
      camera.updateProjectionMatrix()
      if (controls) {
        controls.target.copy(target)
        controls.update()
      } else camera.lookAt(target)
      invalidate()
    }

    if (first.current && resumeRef.current) {
      first.current = false
      const saved = resumeRef.current
      resumeRef.current = null
      tweeningRef.current = true
      try {
        camera.position.copy(saved.position)
        camera.zoom = saved.zoom
        camera.updateProjectionMatrix()
        if (controls) {
          controls.target.copy(saved.target)
          controls.update()
        } else camera.lookAt(saved.target)
        invalidate()
      } finally {
        tweeningRef.current = false
      }
      onFramedRef.current?.()
      return
    }
    if (first.current || prefersReducedMotion()) {
      first.current = false
      tweeningRef.current = true
      try {
        apply(1)
      } finally {
        tweeningRef.current = false
      }
      onFramedRef.current?.()
      return
    }
    tweeningRef.current = true
    let raf = 0
    const start = performance.now()
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / TWEEN_MS)
      apply(1 - (1 - t) * (1 - t))
      if (t < 1) {
        raf = requestAnimationFrame(step)
      } else {
        tweeningRef.current = false
        onFramedRef.current?.()
      }
    }
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      tweeningRef.current = false
    }
  }, [shape, focus, side, nonce, width, height, get, resumeRef, tweeningRef])

  useEffect(
    () => () => {
      const { camera } = get()
      const controls = get().controls as unknown as OrbitLike | null
      resumeRef.current = {
        position: camera.position.clone(),
        target: controls ? controls.target.clone() : new THREE.Vector3(),
        zoom: camera.zoom
      }
    },
    [get, resumeRef]
  )

  return null
}

/** The unit cube every box is scaled from: one per scene, disposed with it, so a remount leaks no renderer. */
function useUnitCube(): THREE.BoxGeometry {
  const cube = useMemo(() => new THREE.BoxGeometry(1, 1, 1), [])
  useEffect(() => () => cube.dispose(), [cube])
  return cube
}

/** Writes each box's position and size into an instanced mesh's matrices. */
function writeBoxMatrices(m: THREE.InstancedMesh, boxes: Box[]) {
  const matrix = new THREE.Matrix4()
  const position = new THREE.Vector3()
  const scale = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const euler = new THREE.Euler()
  boxes.forEach((box, i) => {
    rotation.setFromEuler(euler.set(box.tilt ?? 0, box.yaw ?? 0, 0, 'YXZ'))
    m.setMatrixAt(i, matrix.compose(position.set(...box.center), rotation, scale.set(...box.size)))
  })
  m.instanceMatrix.needsUpdate = true
  m.computeBoundingSphere()
}

/** The units the active filter keeps solid, and the rest. */
function splitUnits(units: ChartUnit[], lit: ReadonlySet<string> | null) {
  const solid: number[] = []
  const ghost: number[] = []
  units.forEach((unit, i) => (lit && !lit.has(unit.code) ? ghost : solid).push(i))
  return { solid, ghost }
}

function UnitMesh({
  units,
  indices,
  model,
  colors,
  ghost,
  part,
  onTop = false,
  cube,
  onHoverIndex,
  onPick
}: {
  units: ChartUnit[]
  indices: number[]
  model: TowerModel
  colors: SceneColors
  ghost: boolean
  /** Only the transparent pass needs separate body and balcony sorting. */
  part: 'body' | 'balcony' | 'both'
  /** A filter's lit units draw over the see-through building, so they show from any side. */
  onTop?: boolean
  cube: THREE.BoxGeometry
  onHoverIndex?: (index: number | null) => void
  onPick?: (index: number) => void
}) {
  const mesh = useRef<THREE.InstancedMesh<THREE.BoxGeometry, THREE.Material>>(null)
  const invalidate = useThree((s) => s.invalidate)
  const boxes = useMemo(() => {
    const bodies = indices.map((index) => model.units.get(units[index]!.code)!)
    if (part === 'body') return bodies
    const balconies = bodies.map((body) => body.balcony)
    return part === 'both' ? [...bodies, ...balconies] : balconies
  }, [indices, model, units, part])
  useLayoutEffect(() => {
    if (!mesh.current) return
    writeBoxMatrices(mesh.current, boxes)
    invalidate()
  }, [boxes, invalidate])

  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    const hadColors = Boolean(m.instanceColor)
    const color = new THREE.Color()
    indices.forEach((unitIndex, i) => {
      const unit = units[unitIndex]!
      m.setColorAt(i, color.set(ghost ? colors.ghost : colors[unit.state]))
      if (part === 'both') m.setColorAt(i + indices.length, color)
    })
    if (m.instanceColor) m.instanceColor.needsUpdate = true
    // The first instance colours change the shader the material needs.
    if (!hadColors) m.material.needsUpdate = true
    invalidate()
  }, [indices, units, colors, ghost, part, invalidate])

  if (indices.length === 0) return null
  return (
    <instancedMesh
      key={`${part}-${ghost}-${onTop}-${indices.length}`}
      ref={mesh}
      args={[cube, undefined, boxes.length]}
      castShadow={!ghost && !onTop}
      receiveShadow={!ghost && !onTop}
      renderOrder={onTop ? 2 : ghost ? 1 : 0}
      // A see-through unit takes no clicks: the lit ones behind it do.
      raycast={ghost ? () => null : undefined}
      onPointerMove={
        onHoverIndex
          ? (event: ThreeEvent<PointerEvent>) => {
              event.stopPropagation()
              if ((event.buttons ?? 0) !== 0) {
                onHoverIndex(null)
                return
              }
              onHoverIndex(event.instanceId === undefined ? null : indices[event.instanceId % indices.length]!)
            }
          : undefined
      }
      onPointerOut={onHoverIndex ? () => onHoverIndex(null) : undefined}
      onClick={
        onPick
          ? (event: ThreeEvent<MouseEvent>) => {
              event.stopPropagation()
              if (event.delta > DRAG_PX || event.instanceId === undefined) return
              onPick(indices[event.instanceId % indices.length]!)
            }
          : undefined
      }
    >
      <BuildingMaterial
        surface="unit"
        // In the see-through pass with the ghosts, so its later render order draws it over them.
        transparent={ghost || onTop}
        opacity={ghost ? GHOST_OPACITY : 1}
        depthWrite={!ghost}
      />
    </instancedMesh>
  )
}

function Structure({
  model,
  colors,
  ghost,
  cube
}: {
  model: TowerModel
  colors: SceneColors
  ghost: boolean
  cube: THREE.BoxGeometry
}) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((st) => st.invalidate)
  useLayoutEffect(() => {
    if (!mesh.current) return
    writeBoxMatrices(mesh.current, model.structure)
    invalidate()
  }, [model, invalidate])
  if (model.structure.length === 0) return null
  return (
    <instancedMesh
      key={model.structure.length}
      ref={mesh}
      args={[cube, undefined, model.structure.length]}
      castShadow={!ghost}
      receiveShadow={!ghost}
      raycast={() => null}
    >
      {/* Keyed by mode: three bakes opacity into the shader and never recompiles it when only transparent changes. */}
      <BuildingMaterial
        surface="structure"
        key={ghost ? 'glass' : 'solid'}
        color={colors.structure}
        glassTint={ghost ? colors.available : undefined}
        transparent={ghost}
        opacity={ghost ? STRUCTURE_GHOST_OPACITY : 1}
        depthWrite={!ghost}
      />
    </instancedMesh>
  )
}

/** The edges drawn round a hovered or selected unit; one per scene, disposed with it. */
function useOutlineGeometry(size: Vec3, scale: number): THREE.EdgesGeometry {
  const [w, h, d] = size
  const geometry = useMemo(() => {
    const box = new THREE.BoxGeometry(w * scale, h * scale, d * scale)
    const edges = new THREE.EdgesGeometry(box)
    box.dispose()
    return edges
  }, [w, h, d, scale])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

function Outline({ at, color, geometry }: { at: Vec3 | undefined; color: string; geometry: THREE.EdgesGeometry }) {
  if (!at) return null
  return (
    <lineSegments position={at} geometry={geometry} raycast={() => null}>
      <lineBasicMaterial color={color} />
    </lineSegments>
  )
}

/** A text label pinned to a point in the scene, drawn in the DOM so it stays crisp Geist. */
interface Anchor {
  key: string
  text: string
  at: Vec3
  className: string
}

const FLOOR_LABEL = 'font-v2-mono text-[10px] text-v2-text-muted'
const FACILITY_LABEL = 'text-[10px] font-medium text-v2-text-muted'
const NAMEPLATE_LABEL =
  'rounded-v2-xs border border-v2-hairline bg-v2-surface px-2 py-0.5 text-[11px] font-medium uppercase tracking-[0.12em] text-v2-text'
const NORTH_LABEL =
  'flex size-6 items-center justify-center rounded-full border border-v2-hairline bg-v2-surface text-[10px] font-medium text-v2-text'
const BLOCK_LABEL =
  'rounded-v2-xs border border-v2-hairline bg-v2-surface px-1.5 py-0.5 text-xs font-medium text-v2-text shadow-v2-card'

/**
 * A pill above each roof; with a block framed, every fifth floor and the top
 * one up the corner that sits leftmost on screen from that side.
 */
function labelAnchors(model: TowerModel, focus: string | null, side: Side, site: SiteModel): Anchor[] {
  const blocks = model.towers.map((tower) => ({
    key: `block-${tower.block}`,
    text: `Block ${tower.block}`,
    at: [tower.center[0], tower.size[1] + 4, tower.center[2]] as Vec3,
    className: BLOCK_LABEL
  }))
  const tower = model.towers.find((t) => t.block === focus)
  const top = model.floors[model.floors.length - 1]
  const corner = (y: number): Vec3 | null =>
    tower
      ? side === 'front'
        ? [tower.left - 2, y, tower.center[2] - tower.size[2] / 2]
        : [tower.left + tower.size[0] + 2, y, tower.front]
      : null
  const floors = tower
    ? model.floors
        .filter((floor, i) => i % 5 === 0 || floor === top)
        .map((floor) => ({
          key: `floor-${floor.label}`,
          text: floor.label,
          at: corner(floor.y)!,
          className: FLOOR_LABEL
        }))
    : []
  // The site's facility labels, name plate and north mark belong to the front
  // All framing; from behind, the towers hide the deck the labels name.
  const sites =
    focus === null && side === 'front'
      ? site.labels.map((l) => ({
          key: l.key,
          text: l.text,
          at: l.at,
          className: l.kind === 'facility' ? FACILITY_LABEL : l.kind === 'nameplate' ? NAMEPLATE_LABEL : NORTH_LABEL
        }))
      : []
  return [...blocks, ...floors, ...sites]
}

/** Moves each label to its anchor's place on screen whenever the scene draws; hides labels behind the camera. */
function LabelProjector({ anchors, labels }: { anchors: Anchor[]; labels: RefObject<Map<string, HTMLSpanElement>> }) {
  const point = useMemo(() => new THREE.Vector3(), [])
  const transform = useMemo(() => new THREE.Matrix4(), [])
  const last = useRef<{ matrix: THREE.Matrix4; width: number; height: number } | null>(null)
  const invalidate = useThree((state) => state.invalidate)
  useLayoutEffect(() => {
    last.current = null
    invalidate()
  }, [anchors, invalidate])
  useFrame(({ camera, size }) => {
    transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const previous = last.current
    if (
      previous &&
      previous.width === size.width &&
      previous.height === size.height &&
      previous.matrix.equals(transform)
    )
      return
    if (previous) {
      previous.matrix.copy(transform)
      previous.width = size.width
      previous.height = size.height
    } else last.current = { matrix: transform.clone(), width: size.width, height: size.height }
    for (const anchor of anchors) {
      const el = labels.current.get(anchor.key)
      if (!el) continue
      point.set(...anchor.at).applyMatrix4(transform)
      if (point.z > 1) {
        el.style.transform = 'translate(-9999px, -9999px)'
        continue
      }
      const x = ((point.x + 1) / 2) * size.width
      const y = ((1 - point.y) / 2) * size.height
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
    }
  })
  return null
}

type HoveredTooltip = {
  unit: ChartUnit
  anchor: TooltipAnchor
  panel: { width: number; height: number }
}

/** Projects the hovered unit's eight corners to screen pixels so a DOM tooltip anchors cleanly over it. */
function TooltipProjector({
  unit,
  box,
  onProject
}: {
  unit: ChartUnit | null
  box: Box | undefined
  onProject: (next: HoveredTooltip | null) => void
}) {
  const invalidate = useThree((s) => s.invalidate)
  const point = useMemo(() => new THREE.Vector3(), [])
  const lastRef = useRef<HoveredTooltip | null>(null)
  const unitRef = useRef(unit)
  const boxRef = useRef(box)
  useEffect(() => {
    unitRef.current = unit
    boxRef.current = box
    if (!unit || !box) lastRef.current = null
    else invalidate()
  }, [unit, box, invalidate])
  useEffect(
    () => () => {
      lastRef.current = null
      onProject(null)
    },
    [onProject]
  )
  useFrame(({ camera, size }) => {
    const currentUnit = unitRef.current
    const currentBox = boxRef.current
    if (!currentUnit || !currentBox) return
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    let allBehind = true
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        for (const sz of [-1, 1]) {
          point.set(
            currentBox.center[0] + (sx * currentBox.size[0]) / 2,
            currentBox.center[1] + (sy * currentBox.size[1]) / 2,
            currentBox.center[2] + (sz * currentBox.size[2]) / 2
          )
          point.project(camera)
          if (point.z <= 1) allBehind = false
          const x = ((point.x + 1) / 2) * size.width
          const y = ((1 - point.y) / 2) * size.height
          minX = Math.min(minX, x)
          maxX = Math.max(maxX, x)
          minY = Math.min(minY, y)
          maxY = Math.max(maxY, y)
        }
      }
    }
    if (allBehind) {
      if (lastRef.current !== null) {
        lastRef.current = null
        onProject(null)
      }
      return
    }
    const next: HoveredTooltip = {
      unit: currentUnit,
      anchor: { x: (minX + maxX) / 2, top: minY, bottom: maxY },
      panel: { width: size.width, height: size.height }
    }
    const prev = lastRef.current
    if (
      prev &&
      prev.unit === next.unit &&
      prev.anchor.x === next.anchor.x &&
      prev.anchor.top === next.anchor.top &&
      prev.anchor.bottom === next.anchor.bottom &&
      prev.panel.width === next.panel.width &&
      prev.panel.height === next.panel.height
    ) {
      return
    }
    lastRef.current = next
    onProject(next)
  })
  return null
}

// WheelZoom and OrbitControls handle these gestures without picking every unit.
const buildingEvents: typeof events = (store) => {
  const manager = events(store)
  const handlers = manager.handlers!
  const move = handlers.onPointerMove
  handlers.onWheel = () => undefined
  handlers.onPointerMove = (event) => {
    if (!(event as PointerEvent).buttons) move(event)
  }
  return manager
}

const MIN_ZOOM = 0.7
const MAX_ZOOM = 8

/**
 * Zooms on plain wheel at desktop widths (1024px+), and only with Ctrl or Meta
 * below that so page scrolling still works. Shifts the target and camera
 * together so the ground point under the pointer stays fixed.
 */
export function WheelZoom({ onCameraChange }: { onCameraChange?: () => void }) {
  const get = useThree((s) => s.get)
  const element = useThree((s) => s.gl.domElement)
  const onCameraChangeRef = useRef(onCameraChange)
  useEffect(() => {
    onCameraChangeRef.current = onCameraChange
  })
  useEffect(() => {
    const raycaster = new THREE.Raycaster()
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
    const ndc = new THREE.Vector2()
    const before = new THREE.Vector3()
    const after = new THREE.Vector3()
    const onWheel = (event: WheelEvent) => {
      if (!isWideViewport() && !event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      onCameraChangeRef.current?.()
      const { camera, invalidate } = get()
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom * Math.exp(-event.deltaY * 0.002)))
      if (zoom === camera.zoom) return
      const controls = get().controls as unknown as OrbitLike | null
      const rect = element.getBoundingClientRect()
      let hitBefore = false
      if (controls && rect.width > 0 && rect.height > 0) {
        ndc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
        raycaster.setFromCamera(ndc, camera)
        hitBefore = raycaster.ray.intersectPlane(plane, before) !== null
      }
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      if (controls && hitBefore) {
        raycaster.setFromCamera(ndc, camera)
        if (raycaster.ray.intersectPlane(plane, after) !== null) {
          before.sub(after)
          before.y = 0
          controls.target.add(before)
          camera.position.add(before)
          controls.update()
        }
      }
      invalidate()
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [element, get])
  return null
}

/** Hands the zoom buttons outside the canvas a way to zoom the camera inside it, within the wheel's limits. */
function ZoomBridge({
  zoomRef,
  onCameraChange
}: {
  zoomRef: RefObject<((factor: number) => void) | null>
  onCameraChange?: () => void
}) {
  const get = useThree((s) => s.get)
  const onCameraChangeRef = useRef(onCameraChange)
  useEffect(() => {
    onCameraChangeRef.current = onCameraChange
  })
  useEffect(() => {
    const zoom = (factor: number) => {
      onCameraChangeRef.current?.()
      const { camera, invalidate } = get()
      camera.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom * factor))
      camera.updateProjectionMatrix()
      invalidate()
    }
    zoomRef.current = zoom
    return () => {
      // The next canvas may already have taken the ref.
      if (zoomRef.current === zoom) zoomRef.current = null
    }
  }, [get, zoomRef])
  return null
}

/** A hemisphere light and one sun from the upper left front, its shadow sized to the model. */
function Lights({ bounds, colors, night }: { bounds: SiteModel['bounds']; colors: SceneColors; night: boolean }) {
  const position = useMemo<Vec3>(() => {
    const { min, max } = bounds
    const span = Math.max(10, Math.hypot(...min), Math.hypot(...max))
    return [-span * 1.2, span * 2, span]
  }, [bounds])
  const shadowSize = 1024
  const sun = useRef<THREE.DirectionalLight>(null)
  useLayoutEffect(() => {
    const light = sun.current
    if (!light) return
    const camera = light.shadow.camera
    camera.position.set(...position)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    // Include the trees just outside the plinth, then fit in light space.
    const box = new THREE.Box3(new THREE.Vector3(...bounds.min), new THREE.Vector3(...bounds.max))
    box.expandByVector(new THREE.Vector3(10, 1, 1)).applyMatrix4(camera.matrixWorldInverse)
    camera.left = box.min.x
    camera.right = box.max.x
    camera.top = box.max.y
    camera.bottom = box.min.y
    camera.near = Math.max(0.1, -box.max.z)
    camera.far = -box.min.z
    camera.updateProjectionMatrix()
  }, [bounds, position])
  return (
    <>
      <hemisphereLight color={colors.sky} groundColor={colors.skyGround} intensity={(night ? 0.92 : 0.72) * Math.PI} />
      <directionalLight
        ref={sun}
        position={position}
        intensity={(night ? 0.27 : 0.3) * Math.PI}
        castShadow
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-bias={-0.00015}
        shadow-normalBias={0.055}
        shadow-radius={shadowSize / 640}
      />
    </>
  )
}

const SITE_COLOR: Record<SiteMaterial, keyof SceneColors> = {
  plinth: 'plinth',
  ground: 'ground',
  paving: 'paving',
  stone: 'stone',
  road: 'road',
  lane: 'lane',
  lawn: 'lawn',
  water: 'water',
  foliage: 'foliage',
  track: 'track',
  structure: 'structure',
  glass: 'available',
  neighbour: 'neighbour',
  band: 'band'
}

/** One instanced mesh of `geometry` per group of boxes; it takes no clicks. */
function ShapeMesh({
  geometry,
  boxes,
  color,
  surface,
  tints,
  glass = false,
  lit = false
}: {
  geometry: THREE.BufferGeometry
  boxes: Box[]
  color?: string
  surface?: SiteMaterial
  tints?: string[]
  glass?: boolean
  lit?: boolean
}) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((st) => st.invalidate)
  useLayoutEffect(() => {
    if (!mesh.current) return
    writeBoxMatrices(mesh.current, boxes)
    invalidate()
  }, [boxes, invalidate])
  useLayoutEffect(() => {
    const batch = mesh.current
    if (!batch || !tints) return
    const tint = new THREE.Color()
    tints.forEach((color, index) => batch.setColorAt(index, tint.set(color)))
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true
    invalidate()
  }, [tints, invalidate])
  if (boxes.length === 0) return null
  return (
    <instancedMesh
      key={boxes.length}
      ref={mesh}
      args={[geometry, undefined, boxes.length]}
      castShadow={!glass && !lit}
      receiveShadow={!lit}
      raycast={() => null}
    >
      {lit ? (
        <meshBasicMaterial color={color} toneMapped={false} />
      ) : glass ? (
        <BuildingMaterial
          surface="glass"
          color={color}
          glassTint={color}
          transparent
          opacity={0.27}
          depthWrite={false}
        />
      ) : surface ? (
        <BuildingMaterial surface={surface} color={color} />
      ) : (
        <meshLambertMaterial color={color} />
      )}
    </instancedMesh>
  )
}

function TowerDetails({
  model,
  site,
  inside,
  colors,
  cube
}: {
  model: TowerModel
  site: SiteModel
  inside?: string
  colors: SceneColors
  cube: THREE.BoxGeometry
}) {
  const parts = useMemo(() => towerDetails(model, site.driveway, inside), [model, site, inside])
  return (
    <>
      <ShapeMesh geometry={cube} boxes={parts.frames} color={colors.frame} />
      <ShapeMesh geometry={cube} boxes={parts.panels} color={colors.panel} surface="structure" />
      <ShapeMesh geometry={cube} boxes={parts.trim} color={colors.structure} surface="structure" />
      <ShapeMesh geometry={cube} boxes={parts.canopies} color={colors.plinth} surface="structure" />
      <ShapeMesh geometry={cube} boxes={parts.lobby} color={colors.lobby} surface="glass" />
      <ShapeMesh geometry={cube} boxes={parts.guards} color={colors.rail} />
      <ShapeMesh geometry={cube} boxes={parts.rails} color={colors.available} glass />
    </>
  )
}

/** Geometry made for this scene and disposed with it, so a remount leaks no renderer. */
function useGeometry<T extends THREE.BufferGeometry>(make: () => T): T {
  const [geometry] = useState(make)
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

function DetailedLandscape({ colors, details }: { colors: SceneColors; details: ReturnType<typeof siteDetails> }) {
  const post = useGeometry(() => new THREE.CylinderGeometry(0.72, 1, 1, 8))
  const sphere = useGeometry(() => new THREE.SphereGeometry(1, 8, 5))
  const parts = useMemo(() => treeCrowns(details.trees), [details])
  return (
    <>
      <ShapeMesh geometry={post} boxes={details.posts} color={colors.band} surface="band" />
      <ShapeMesh geometry={sphere} boxes={details.lamps} color={colors.sky} lit />
      <ShapeMesh geometry={sphere} boxes={parts.shade} color={colors.leaves} />
      <ShapeMesh geometry={sphere} boxes={parts.tips} color={colors.foliage} />
    </>
  )
}

/** Trunks, round canopies for shade trees and flat crowns for palms, each one instanced mesh. */
function Trees({ trees, colors, detailed }: { trees: SiteModel['trees']; colors: SceneColors; detailed: boolean }) {
  const trunkGeometry = useGeometry(() => new THREE.CylinderGeometry(0.18, 0.25, 1, 6))
  const canopyGeometry = useGeometry(() => new THREE.IcosahedronGeometry(1, 0))
  const frondGeometry = useGeometry(() => new THREE.ConeGeometry(1, 0.5, 7))
  const parts = useMemo(() => {
    const trunk: Box[] = []
    const canopy: Box[] = []
    const frond: Box[] = []
    for (const t of trees) {
      trunk.push({ center: [t.at[0], t.at[1] + t.trunk / 2, t.at[2]], size: [1, t.trunk, 1] })
      if (detailed) continue
      if (t.kind === 'palm')
        frond.push({ center: [t.at[0], t.at[1] + t.trunk, t.at[2]], size: [t.canopy, t.canopy * 0.6, t.canopy] })
      else
        canopy.push({
          center: [t.at[0], t.at[1] + t.trunk + t.canopy * 0.55, t.at[2]],
          size: [t.canopy, t.canopy * 0.85, t.canopy]
        })
    }
    return { trunk, canopy, frond }
  }, [trees, detailed])
  return (
    <>
      <ShapeMesh geometry={trunkGeometry} boxes={parts.trunk} color={colors.trunk} />
      <ShapeMesh geometry={canopyGeometry} boxes={parts.canopy} color={colors.foliage} />
      <ShapeMesh geometry={frondGeometry} boxes={parts.frond} color={colors.foliage} />
    </>
  )
}

// Batch only finishes that differ solely by tint in BuildingMaterial.
function siteFinish(surface: SiteMaterial): SiteMaterial {
  switch (surface) {
    case 'water':
    case 'glass':
      return surface
    case 'structure':
    case 'stone':
    case 'paving':
    case 'neighbour':
      return 'structure'
    default:
      return 'ground'
  }
}

/** The plinth, roads, arrival, podium details, deck and neighbours, batched by finish (tint varies per box). */
function Site({
  site,
  colors,
  cube,
  detailed
}: {
  site: SiteModel
  colors: SceneColors
  cube: THREE.BoxGeometry
  detailed: boolean
}) {
  const details = useMemo(() => (detailed ? siteDetails(site) : null), [site, detailed])
  const groups = useMemo(() => {
    const batches = new Map<SiteMaterial, SiteBox[]>()
    for (const box of details ? [...details.surfaces, ...details.boxes] : site.boxes) {
      const finish = siteFinish(box.material)
      const batch = batches.get(finish)
      if (batch) batch.push(box)
      else batches.set(finish, [box])
    }
    return [...batches.entries()]
  }, [site, details])
  const tints = useMemo(() => {
    const palette = details
      ? ({ ...SITE_COLOR, road: 'asphalt', lane: 'frame', foliage: 'leaves', paving: 'lane' } as const)
      : SITE_COLOR
    return groups.map(([, boxes]) => boxes.map(({ material }) => colors[palette[material]]))
  }, [groups, colors, details])
  return (
    <>
      {groups.map(([material, boxes], index) => (
        <ShapeMesh key={material} geometry={cube} boxes={boxes} surface={material} tints={tints[index]} />
      ))}
      {details && <DetailedLandscape colors={colors} details={details} />}
      <Trees trees={details?.trees ?? site.trees} colors={colors} detailed={detailed} />
    </>
  )
}

function Scene({
  units,
  model,
  lit,
  selected,
  focus,
  side,
  onSelect,
  onTooltip,
  onFramed,
  nonce,
  anchors,
  labels,
  site,
  zoomRef,
  resumeRef,
  pointerDown,
  pointerDownRef,
  detailed,
  interior
}: SalesChartBuildingProps & {
  detailed: boolean
  interior: InteriorState | null
  model: TowerModel
  site: SiteModel
  focus: string | null
  side: Side
  nonce: number
  anchors: Anchor[]
  labels: RefObject<Map<string, HTMLSpanElement>>
  zoomRef: RefObject<((factor: number) => void) | null>
  resumeRef: RefObject<CameraState | null>
  pointerDown: boolean
  pointerDownRef: RefObject<boolean>
  onTooltip: (tooltip: HoveredTooltip | null) => void
  onFramed: () => void
}) {
  const { colors, dark } = useSceneColors()
  const [drawn, setDrawn] = useState(false)
  const defer = interior !== null || (selected !== null && focus === null)
  useFrame(() => {
    if (detailed && !drawn && !defer) setDrawn(true)
  })
  const showDetails = detailed && drawn
  const daylight = showDetails && !dark
  const cube = useUnitCube()
  const unitSize = model.units.values().next().value?.size ?? ([1, 1, 1] as Vec3)
  const outline = useOutlineGeometry(unitSize, 1.04)
  const outerRing = useOutlineGeometry(unitSize, 1.12)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const { solid, ghost } = useMemo(() => splitUnits(units, lit), [units, lit])
  const insideIndex = interior ? units.findIndex((u) => u.code === interior.inside.code) : -1
  const solidBody = useMemo(() => solid.filter((i) => i !== insideIndex), [solid, insideIndex])
  const insideBox = interior ? model.units.get(interior.inside.code) : undefined
  const indexOf = useMemo(() => new Map(units.map((unit, i) => [unit.code, i])), [units])
  const selectedUnit = selected !== null ? units[indexOf.get(selected) ?? -1] : undefined
  const hoveredUnit = !interior && hoverIndex !== null ? units[hoverIndex] : undefined
  const activeHoverUnit = hoveredUnit && hoveredUnit.code !== selected ? hoveredUnit : null
  const activeHoverBox = activeHoverUnit ? model.units.get(activeHoverUnit.code) : undefined
  const filtering = lit !== null
  const hovered = useRef<number | null>(null)
  const get = useThree((s) => s.get)
  const refreshShadows = useRefreshShadows()
  useLayoutEffect(refreshShadows, [refreshShadows, site, filtering, insideIndex, detailed, showDetails])
  useEffect(() => {
    const canvas = get().gl.domElement
    canvas.addEventListener('webglcontextrestored', refreshShadows)
    return () => canvas.removeEventListener('webglcontextrestored', refreshShadows)
  }, [get, refreshShadows])
  const boundsRef = useRef(site.bounds)
  const interiorRef = useRef(interior)
  const tweeningRef = useRef(false)
  useEffect(() => {
    boundsRef.current = site.bounds
    interiorRef.current = interior
  }, [site.bounds, interior])

  const clearHover = useCallback(() => {
    if (hovered.current === null) return
    hovered.current = null
    setHoverIndex(null)
    onTooltip(null)
  }, [onTooltip])

  useEffect(() => {
    if (pointerDown) clearHover()
  }, [pointerDown, clearHover])

  useEffect(() => {
    clearHover()
  }, [lit, units, clearHover])

  const handleControlsChange = useCallback(() => {
    clearHover()
    if (interiorRef.current !== null || tweeningRef.current) return
    const { camera, invalidate } = get()
    const controls = get().controls as unknown as OrbitLike | null
    if (!controls) return
    const clamped = clampToBounds(controls.target, boundsRef.current)
    const dx = clamped.x - controls.target.x
    const dz = clamped.z - controls.target.z
    if (dx === 0 && dz === 0) return
    controls.target.x = clamped.x
    controls.target.z = clamped.z
    camera.position.x += dx
    camera.position.z += dz
    camera.updateMatrixWorld()
    invalidate()
  }, [get, clearHover])

  const hover = (index: number | null) => {
    const next = pointerDownRef.current ? null : index
    if (hovered.current === next) return
    hovered.current = next
    setHoverIndex(next)
    const unit = next === null ? null : (units[next] ?? null)
    if (!unit || unit.code === selected) onTooltip(null)
  }
  useEffect(() => {
    if (interior && hovered.current !== null) hovered.current = null
    const canvas = get().gl.domElement
    canvas.style.cursor = !interior && hoverIndex !== null ? 'pointer' : ''
    return () => {
      canvas.style.cursor = ''
    }
  }, [get, interior, hoverIndex])

  return (
    <BuildingMaterials detailed={showDetails} daylight={daylight}>
      <Lights bounds={site.bounds} colors={colors} night={showDetails && dark} />
      <WorldEnvironment colors={colors} site={site} detailed={showDetails} daylight={daylight} />
      <Site site={site} colors={colors} cube={cube} detailed={showDetails} />

      <mesh position={model.podium.center} receiveShadow raycast={() => null}>
        <boxGeometry args={model.podium.size} />
        <BuildingMaterial surface="podium" color={showDetails ? colors.base : colors.podium} />
      </mesh>

      <Structure model={model} colors={colors} ghost={filtering} cube={cube} />
      {showDetails && !filtering && model.towers.length > 0 && (
        <TowerDetails model={model} site={site} colors={colors} cube={cube} inside={insideBox?.code} />
      )}
      {(filtering ? (['body', 'balcony'] as const) : (['both'] as const)).map((part) => (
        <UnitMesh
          key={part}
          units={units}
          indices={solidBody}
          model={model}
          colors={colors}
          ghost={false}
          part={part}
          onTop={filtering}
          cube={cube}
          onHoverIndex={interior ? undefined : hover}
          onPick={
            interior
              ? undefined
              : (index) => {
                  const unit = units[index]
                  if (unit) {
                    onTooltip(null)
                    onSelect(unit)
                  }
                }
          }
        />
      ))}
      {(['body', 'balcony'] as const).map((part) => (
        <UnitMesh
          key={`ghost-${part}`}
          units={units}
          indices={ghost}
          model={model}
          colors={colors}
          ghost
          part={part}
          cube={cube}
        />
      ))}

      {hoveredUnit && hoveredUnit.code !== selected ? (
        <Outline at={model.units.get(hoveredUnit.code)?.center} color={colors.hovered} geometry={outline} />
      ) : null}
      {/* A card-coloured ring inside an ink ring, as the Grid's ring offset, so the
          selection shows on every state, black SPA Signed units included. */}
      {selectedUnit ? (
        <>
          <Outline at={model.units.get(selectedUnit.code)?.center} color={colors.selectedInner} geometry={outline} />
          <Outline at={model.units.get(selectedUnit.code)?.center} color={colors.selected} geometry={outerRing} />
        </>
      ) : null}

      {!interior && <LabelProjector anchors={anchors} labels={labels} />}
      <TooltipProjector unit={activeHoverUnit} box={activeHoverBox} onProject={onTooltip} />
      {interior && insideBox ? (
        <Suspense fallback={null}>
          <UnitInterior
            key={interior.inside.code}
            unit={interior.inside.code}
            plan={interior.inside.plan}
            packId={interior.packId}
            finishId={interior.finishId}
            mode={interior.mode}
            tier={interior.tier}
            roomLight={{ sky: colors.sky, ground: colors.skyGround }}
            detailColors={showDetails ? colors : undefined}
            onReady={interior.onDrawn}
            onEntered={interior.onEntered}
            onExit={interior.onExit}
            leaving={interior.leaving}
            preset={interior.preset}
            towerCam={interior.towerCam}
            place={{
              center: [insideBox.center[0], insideBox.center[1] - insideBox.size[1] / 2, insideBox.center[2]],
              size: [insideBox.size[0], insideBox.size[2]],
              back: insideBox.side === 'back'
            }}
          />
        </Suspense>
      ) : null}

      <OrbitControls
        makeDefault
        enablePan={interior === null}
        screenSpacePanning={false}
        mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
        touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
        enableDamping={false}
        enableZoom={false}
        minPolarAngle={MIN_POLAR}
        maxPolarAngle={MAX_POLAR}
        onStart={clearHover}
        onChange={handleControlsChange}
      />
      <WheelZoom onCameraChange={clearHover} />
      <ZoomBridge zoomRef={zoomRef} onCameraChange={clearHover} />
      <Framing
        model={model}
        site={site}
        focus={focus}
        side={side}
        nonce={nonce}
        resumeRef={resumeRef}
        tweeningRef={tweeningRef}
        paused={interior !== null}
        onFramed={onFramed}
        onCameraChange={clearHover}
      />
    </BuildingMaterials>
  )
}

/** Below 530 px the presets wrap to a second toolbar row; shift the picture down so it clears the block labels. */
function ToolbarClearance() {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera
  const width = useThree((state) => state.size.width)
  const height = useThree((state) => state.size.height)
  const invalidate = useThree((state) => state.invalidate)
  useLayoutEffect(() => {
    if (width >= 530) return
    camera.setViewOffset(width, height, 0, -44, width, height)
    invalidate()
    return () => {
      camera.clearViewOffset()
      invalidate()
    }
  }, [camera, width, height, invalidate])
  return null
}

export function SalesChartBuilding(props: SalesChartBuildingProps) {
  const model = useMemo(() => towerModel(props.units), [props.units])
  const site = useMemo(() => siteModel(model, props.projectName ?? 'The Project'), [model, props.projectName])
  const [focus, setFocus] = useState<string | null>(null)
  const [side, setSide] = useState<Side>('front')
  const anchors = useMemo(() => labelAnchors(model, focus, side, site), [model, focus, side, site])
  const labels = useRef(new Map<string, HTMLSpanElement>())
  // Every click reframes, even on the preset already pressed.
  const [nonce, setNonce] = useState(0)
  const reframe = () => setNonce((n) => n + 1)
  const blocks = [
    { id: null, label: 'All' },
    ...model.towers.map((t) => ({ id: t.block, label: t.block, accessibleLabel: `Block ${t.block}` }))
  ]

  const zoomRef = useRef<((factor: number) => void) | null>(null)
  const resumeRef = useRef<CameraState | null>(null)
  const [tooltip, setTooltip] = useState<HoveredTooltip | null>(null)
  const [pointerDown, setPointerDown] = useState(false)
  const pointerDownRef = useRef(false)

  useEffect(() => {
    const press = () => {
      pointerDownRef.current = true
      setPointerDown(true)
      setTooltip(null)
    }
    const clearDrag = () => {
      setTooltip(null)
    }
    const release = (event: PointerEvent) => {
      if ((event.buttons ?? 0) === 0) {
        pointerDownRef.current = false
        setPointerDown(false)
      }
    }
    const reset = () => {
      pointerDownRef.current = false
      setPointerDown(false)
    }
    window.addEventListener('pointerdown', press, true)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', reset)
    window.addEventListener('blur', reset)
    window.addEventListener('dragstart', clearDrag, true)
    return () => {
      window.removeEventListener('pointerdown', press, true)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', reset)
      window.removeEventListener('blur', reset)
      window.removeEventListener('dragstart', clearDrag, true)
    }
  }, [])

  // Selecting a unit that has a floor plan flies the camera into it.
  const [inside, setInside] = useState<Inside | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [preset, setPreset] = useState({ id: '', n: 0 })
  const towerCam = useRef<TowerCam | null>(null)
  const tier = useMemo(() => detectTier(), [])
  const [detailed, setDetailed] = useState<boolean | null>(null)
  const { selected, onInteriorChange, onCardReady, onClearSelection } = props
  const modelRef = useRef(model)
  const insideRef = useRef(inside)
  const selectedRef = useRef(selected)
  const leavingRef = useRef(leaving)
  const onCardReadyRef = useRef(onCardReady)
  const onClearSelectionRef = useRef(onClearSelection)
  const onInteriorChangeRef = useRef(onInteriorChange)
  const pendingFrameRef = useRef<{ block: string; side: Side } | null>(null)
  const noPlanCodeRef = useRef<string | null>(null)
  const awaitingFrameForRef = useRef<string | null>(null)
  useEffect(() => {
    modelRef.current = model
    insideRef.current = inside
    selectedRef.current = selected
    leavingRef.current = leaving
    onCardReadyRef.current = onCardReady
    onClearSelectionRef.current = onClearSelection
    onInteriorChangeRef.current = onInteriorChange
  })

  // From the click until the first interior frame is drawn, a cover sits over the canvas.
  const [cover, setCover] = useState<string | null>(null)
  const reduceMotion = useReducedMotion()
  const enter = (found: Inside) => {
    if (!modelRef.current.units.has(found.code)) return
    // Re-picking the unit still on screen (during its fly-out) keeps the drawn room, so no cover is needed.
    if (insideRef.current?.code !== found.code) setCover(found.code)
    // Two frames later, so the cover is painted before the room's first render holds the thread.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setLeaving(false)
        setPreset({ id: '', n: 0 })
        setTooltip(null)
        setInside(found)
      })
    )
  }
  const drawn = useCallback(() => setCover(null), [])
  // While the tower sits idle with no room open, fetch and decode the interior so the first walk-in is warm.
  // Leaving a room frees its assets, so this runs again after each exit.
  useEffect(() => {
    if (inside) return
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 1500))
    const cancel = window.cancelIdleCallback ?? window.clearTimeout
    const id = idle(() => void import('./interior/InteriorScene').then((m) => m.prewarmInterior(tier)))
    return () => cancel(id)
  }, [inside, tier])
  const enterRef = useRef(enter)
  useEffect(() => {
    enterRef.current = enter
  })

  const handleEntered = () => {
    if (insideRef.current && insideRef.current.code === selectedRef.current && !leavingRef.current) {
      onCardReadyRef.current?.(true)
    }
  }

  const handleFramed = useCallback(() => {
    const code = awaitingFrameForRef.current
    if (code && selectedRef.current === code && noPlanCodeRef.current === code && !insideRef.current) {
      awaitingFrameForRef.current = null
      onCardReadyRef.current?.(true)
    }
  }, [])

  // Booked units with a package open Renovated, the rest Bare; the viewer's own pick holds for the selected unit.
  const { packages } = useRenovationPackages()
  const offerFor = useMemo(
    () => interiorOffer(packages, props.renovationPackageId),
    [packages, props.renovationPackageId]
  )
  const [pick, setPick] = useState<{ code: string | null; mode: 'bare' | 'renovated'; id: string | null } | null>(null)
  const mine = pick && pick.code === selected ? pick : null
  const shown =
    (mine?.id && packages.find((p) => p.id === mine.id)) || offerFor.renovated || offerFor.offered[0] || null
  const mode: 'bare' | 'renovated' =
    (mine?.mode ?? offerFor.defaultMode) === 'renovated' && shown ? 'renovated' : 'bare'
  const chooseMode = (next: 'bare' | 'renovated') => setPick({ code: selected, mode: next, id: shown?.id ?? null })
  const choosePackage = (id: string) => setPick({ code: selected, mode: 'renovated', id })
  const renovation = packages.length
    ? {
        mode,
        packages,
        packageId: mode === 'renovated' ? (shown?.id ?? null) : null,
        onMode: chooseMode,
        onPackage: choosePackage
      }
    : null

  useLayoutEffect(() => {
    onCardReadyRef.current?.(false)
  }, [selected])

  useEffect(() => {
    awaitingFrameForRef.current = null
    noPlanCodeRef.current = null
    pendingFrameRef.current = null
    if (!selected) return
    let alive = true
    void fetchUnitLayout(selected).then((r) => {
      if (!alive) return
      if (r.plan && modelRef.current.units.has(selected)) {
        enterRef.current({ code: selected, plan: r.plan, layout: r.layout })
        return
      }
      noPlanCodeRef.current = selected
      const box = modelRef.current.units.get(selected)
      if (insideRef.current) {
        pendingFrameRef.current = box ? { block: box.block, side: box.side } : null
        return
      }
      if (box) {
        awaitingFrameForRef.current = selected
        setFocus(box.block)
        setSide(box.side)
        reframe()
        return
      }
      onCardReadyRef.current?.(true)
    })
    return () => {
      alive = false
    }
  }, [selected])

  const exited = useCallback(() => {
    setCover(null)
    setInside(null)
    setLeaving(false)
    towerCam.current = null
    if (selectedRef.current && noPlanCodeRef.current === selectedRef.current) {
      const pending = pendingFrameRef.current
      pendingFrameRef.current = null
      if (pending) {
        awaitingFrameForRef.current = selectedRef.current
        setFocus(pending.block)
        setSide(pending.side)
        reframe()
        return
      }
      onCardReadyRef.current?.(true)
    }
  }, [])

  const resetView = () => {
    if (inside) {
      setPreset((p) => ({ id: '__entry__', n: p.n + 1 }))
      return
    }
    reframe()
  }

  // A unit the tower model has no box for cannot fly out: close it straight away instead of trapping the viewer.
  const back = useCallback(() => {
    onCardReadyRef.current?.(false)
    onClearSelectionRef.current?.()
    if (modelRef.current.units.has(insideRef.current?.code ?? '')) setLeaving(true)
    else exited()
  }, [exited])

  // Bring the viewer, with its Bare / Renovated and package controls, fully on screen when a unit opens.
  const viewerRef = useRef<HTMLDivElement>(null)
  const insideCode = inside?.code
  useEffect(() => {
    if (insideCode)
      viewerRef.current?.scrollIntoView?.({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [insideCode])
  useEffect(() => onInteriorChange?.(inside !== null), [inside, onInteriorChange])
  // A canvas that goes away while inside (an error boundary, a view change) leaves the page's card ready.
  useEffect(
    () => () => {
      onInteriorChangeRef.current?.(false)
      onCardReadyRef.current?.(false)
    },
    []
  )
  useEffect(() => {
    if (!inside || leaving || props.expanded) return
    const onKey = (event: KeyboardEvent) => {
      // An open package list or case panel closes first; a key someone else already took is theirs.
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        document.querySelector('[role="listbox"], [role="dialog"]')
      )
        return
      event.preventDefault()
      // Capture phase, so the page's own Escape never also fires before the fly-out runs.
      event.stopPropagation()
      back()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [inside, leaving, back, props.expanded])
  const interior: InteriorState | null = inside
    ? {
        inside,
        // Selecting another unit, or none, flies out of this one.
        leaving: leaving || inside.code !== selected,
        preset,
        towerCam,
        tier,
        packId: shown?.packId ?? 'bare',
        finishId: shown?.finishId ?? 'bare',
        mode,
        onEntered: handleEntered,
        onExit: exited,
        onDrawn: drawn
      }
    : null

  const presets = (
    <>
      <Segmented
        label="Frame the building"
        toolbar={props.expanded}
        options={blocks}
        value={focus}
        onPick={(id) => {
          setFocus(id)
          reframe()
        }}
      />
      <Segmented
        label="Side of the building"
        toolbar={props.expanded}
        options={[
          { id: 'front' as Side, label: 'Front' },
          { id: 'back' as Side, label: 'Back' }
        ]}
        value={side}
        onPick={(id) => {
          setSide(id)
          reframe()
        }}
      />
    </>
  )

  return (
    <div
      ref={viewerRef}
      className="relative flex h-full flex-col"
      onPointerDownCapture={() => {
        pointerDownRef.current = true
        setPointerDown(true)
        setTooltip(null)
      }}
    >
      <p className="sr-only">
        Building View Of {props.projectName ?? 'The Project'}. Use The Grid View To Move Between Units By Keyboard.
      </p>
      <div className="relative min-h-0 flex-1 w-full overflow-hidden">
        {/* The block island sits 12 px clear of the Building and Grid picker, and its islands 12 px apart, as the picker is. */}
        {!inside &&
          (props.expanded ? (
            props.toolbarPresets && createPortal(presets, props.toolbarPresets)
          ) : (
            <div className="absolute inset-x-4 top-[62px] z-[4] flex flex-wrap gap-3 @[530px]:left-[167px] @[530px]:right-24 @[530px]:top-4">
              {presets}
            </div>
          ))}
        <div aria-hidden="true" className="relative h-full w-full overflow-hidden">
          <div className={cn('pointer-events-none absolute inset-0 z-[1] select-none', inside && 'hidden')}>
            {anchors.map((anchor) => (
              <span
                key={anchor.key}
                ref={(node) => {
                  if (node) labels.current.set(anchor.key, node)
                  else labels.current.delete(anchor.key)
                }}
                className={cn('absolute left-0 top-0 whitespace-nowrap', anchor.className)}
                style={{ transform: 'translate(-9999px, -9999px)' }}
              >
                {anchor.text}
              </span>
            ))}
          </div>
          <Canvas
            gl={{ outputColorSpace: THREE.SRGBColorSpace }}
            shadows={{ type: THREE.PCFShadowMap, autoUpdate: false }}
            frameloop="demand"
            events={buildingEvents}
            onCreated={({ gl }) => setDetailed(supportsDetail(gl))}
            performance={{ debounce: 450 }}
            dpr={detailed === false ? 1 : [1, 1.5]}
            resize={{ offsetSize: true }}
            camera={{ fov: FOV, near: 1, far: 5000, position: [-300, 220, 400] }}
            onContextMenu={(event) => event.preventDefault()}
          >
            {detailed && <DetailBudget onSlow={() => setDetailed(false)} />}
            {!props.expanded && !inside && <ToolbarClearance />}
            <Scene
              {...props}
              detailed={detailed === true}
              model={model}
              site={site}
              focus={focus}
              side={side}
              nonce={nonce}
              anchors={anchors}
              labels={labels}
              zoomRef={zoomRef}
              resumeRef={resumeRef}
              pointerDown={pointerDown}
              pointerDownRef={pointerDownRef}
              interior={interior}
              onTooltip={setTooltip}
              onFramed={handleFramed}
            />
          </Canvas>
          <AnimatePresence>
            {cover ? (
              <motion.div
                key="walk-in-cover"
                initial={false}
                exit={{ opacity: 0, transition: { duration: reduceMotion ? 0 : 0.2 } }}
                className="absolute inset-0 z-[3] flex items-center justify-center bg-v2-canvas font-v2-sans text-[15px] text-v2-text-secondary"
              >
                Walking Into {cover}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
        {tooltip && !pointerDown && !inside && tooltip.unit.code !== selected ? (
          <UnitTooltip unit={tooltip.unit} anchor={tooltip.anchor} panel={tooltip.panel} />
        ) : null}
        <ViewControls onZoom={(factor) => zoomRef.current?.(factor)} onReset={resetView} expanded={props.expanded} />
        {inside && tier === 'desktop' ? (
          <Suspense fallback={null}>
            <div
              className={cn(
                'pointer-events-none absolute inset-0 z-[2] [&>*]:pointer-events-auto [&>button]:rounded-full',
                props.expanded && 'right-(--sales-drawer)'
              )}
            >
              <InteriorChrome
                plan={inside.plan}
                active={preset.id}
                onPreset={(id) => setPreset((p) => ({ id, n: p.n + 1 }))}
                onBack={back}
                renovation={renovation}
                variant="glass"
                drawerOpen={props.drawerOpen}
              />
            </div>
          </Suspense>
        ) : null}
      </div>
      {inside && tier === 'phone' ? (
        <Suspense fallback={null}>
          <div className="shrink-0 border-t border-v2-hairline bg-v2-surface p-3">
            <InteriorChrome
              plan={inside.plan}
              active={preset.id}
              onPreset={(id) => setPreset((p) => ({ id, n: p.n + 1 }))}
              onBack={back}
              renovation={renovation}
              variant="plain"
            />
          </div>
        </Suspense>
      ) : null}
    </div>
  )
}

export default SalesChartBuilding
