/**
 * A walk-in unit interior, drawn inside the Sales Chart's single canvas. Lazy: nothing in the tower chunk
 * imports this file except through `lazy(() => import(...))`.
 * Plan mm map to three as (x, up, -y); the whole interior sits in one group scaled to metres.
 */
import {
  Component,
  createContext,
  useContext,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { ArrowLeft } from 'lucide-react'
import { ContactShadows, useGLTF, useTexture } from '@react-three/drei'
import { createPortal, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { placeFurniture, type PlanJson, type Wall } from '@mortar/core'
import type { RenovationPackage } from '@mortar/core/cad'
import { formatRm } from '@/components/case/format'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/sales-chart/ViewControls'
import { cn } from '@/lib/utils'
import { useRefreshShadows } from '../WorldEnvironment'
import { useBuildingProbe } from '../materials'
import type { SceneColors } from '../sceneColors'
import { CeilingLights, WallTrim } from './Fittings'
import type { Tier } from './tier'
import type { TowerCam } from './types'
import {
  entryViewpoint,
  floorRepeatMm,
  planCentre,
  roomShape,
  tiledBox,
  viewpoints,
  wallLength,
  wallPieces,
  type Viewpoint
} from './geometry'

interface Finish {
  name: string
  floor: string
  floorNormal: string
  wall: string
  wallNormal: string
  wet: string
  wetNormal: string
  tileMm: number
}
interface Item {
  glb: string
  scale: number
  w: number
  d: number
  h: number
  room: string
  lift?: number
}
interface Manifest {
  phonePrefix: string
  packs: Record<string, { name: string; items: Record<string, Item> }>
  finishes: Record<string, Finish>
}

export type { TowerCam }
export interface UnitInteriorProps {
  unit: string
  plan: PlanJson
  packId: string
  finishId: string
  mode: 'bare' | 'renovated'
  tier: Tier
  roomLight?: { sky: string; ground: string }
  detailColors?: SceneColors
  onReady?: () => void
  /** Called when the fly-in has finished and the camera has landed inside the unit. */
  onEntered?: () => void
  /** Called when the fly-out has finished; the parent then unmounts this. */
  onExit: () => void
  /** Where the unit's floor stands in the tower, in tower units (metres). */
  place: { center: [number, number, number]; size: [number, number]; back: boolean }
  /** True once Back was pressed: fly out, then call onExit. */
  leaving: boolean
  preset: { id: string; n: number }
  /** The tower camera to fly back to; filled on entry if empty. */
  towerCam: RefObject<TowerCam | null>
}

/** Vertical field of view that keeps about 94 degrees across, wider on a tall phone screen, capped at 80. */
const fovInside = (aspect: number) =>
  Math.min(80, Math.max(50, (2 * Math.atan(Math.tan((47 * Math.PI) / 180) / aspect) * 180) / Math.PI))
const DetailColors = createContext<SceneColors | undefined>(undefined)
const FADE = 0.06
/** The tower's slab top sits at the floor line; the interior stands this far (mm) above it so the two never z-fight. */
const SLAB_LIFT = 25
const WET = new Set(['BATH', 'KITCHEN', 'YARD', 'BALCONY'])
/** Painted off-white walls, a pale ceiling; the beige wall normal map gives the plaster its grain. */
const WALL_PAINT = '#e2ddd2'
const CEILING_PAINT = '#ece9e3'
const FLAT = { floor: '#c9b79c', wall: WALL_PAINT, wet: '#d5dde0' }
const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

let manifestCache: Promise<Manifest> | null = null
function loadManifest(): Promise<Manifest> {
  manifestCache ??= fetch('/interior/manifest.json').then((r) => {
    if (!r.ok) throw new Error('manifest')
    return r.json() as Promise<Manifest>
  })
  manifestCache.catch(() => (manifestCache = null))
  return manifestCache
}

/**
 * Fetches and decodes the interior's finishes while the page is idle, so a first walk-in does not wait on the
 * network or on image decoding. Furniture (about 4 MB) loads only when a room needs it.
 * The phone tier warms only the bare finish.
 */
export function prewarmInterior(tier: Tier) {
  loadManifest().then(
    (m) => {
      const prefix = tier === 'phone' ? m.phonePrefix : ''
      const finishes = tier === 'phone' ? [m.finishes.bare] : Object.values(m.finishes)
      for (const f of finishes) {
        if (!f) continue
        // Same order as Textured's `urls`: the loader cache is keyed on the whole list.
        const files = [f.floor, f.wet, f.wallNormal, ...(tier === 'desktop' ? [f.floorNormal, f.wetNormal] : [])]
        useTexture.preload(files.map((file) => `/interior/${prefix}${file}`))
      }
    },
    () => undefined
  )
}

/** Calls `onMount` once it mounts: marks a Suspense or Guard branch as settled. */
function Mounted({ onMount }: { onMount: () => void }) {
  useEffect(() => onMount(), [onMount])
  return null
}

/** Falls back to `fallback` when a texture or model fails to load, so a bad asset never blanks the unit. */
class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.warn('interior asset failed, using the plain fallback', error)
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/** The interior's transform: plan mm to tower metres. */
function useFrameOf(plan: PlanJson, place: UnitInteriorProps['place']) {
  return useMemo(() => {
    const c = planCentre(plan)
    const w = plan.bounds.max.x - plan.bounds.min.x
    const d = plan.bounds.max.y - plan.bounds.min.y
    const s = 0.001 * Math.min(1, (0.96 * place.size[0]) / (w * 0.001), (0.96 * place.size[1]) / (d * 0.001))
    const sign = place.back ? -1 : 1
    const toWorld = (p: { x: number; y: number; h: number }) =>
      new THREE.Vector3(sign * (p.x - c.x) * s, (p.h + SLAB_LIFT) * s, sign * -(p.y - c.y) * s).add(
        new THREE.Vector3(...place.center)
      )
    return { c, s, toWorld, diag: Math.hypot(w, d) }
  }, [plan, place])
}

/**
 * Runs `fn` when the component is really gone. StrictMode's trial unmount/remount keeps the same
 * memoised GPU objects, so freeing them on that first cleanup would leave the remount with dead ones.
 */
function useUnmount(fn: () => void) {
  const alive = useRef(true)
  const latest = useRef(fn)
  useEffect(() => {
    latest.current = fn
  })
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      setTimeout(() => {
        if (!alive.current) latest.current()
      }, 0)
    }
  }, [])
}

/** Frees a loaded model's own geometry, materials and textures. Never touches the shared environment map. */
function disposeTree(root: THREE.Object3D, keep?: THREE.Texture | null) {
  root.traverse((o) => {
    const m = o as THREE.Mesh
    m.geometry?.dispose()
    for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture && v !== keep) v.dispose()
      mat.dispose()
    }
  })
}

type Tex = {
  floor: THREE.Texture
  wet: THREE.Texture
  floorN?: THREE.Texture
  wallN?: THREE.Texture
  wetN?: THREE.Texture
}

function finishMat(
  color: string,
  rough: number,
  env: THREE.Texture | null,
  map?: THREE.Texture,
  normalMap?: THREE.Texture,
  envIntensity = 0.55
) {
  const finish = { color: map ? '#ffffff' : color, map: map ?? null, normalMap: normalMap ?? null }
  return env
    ? new THREE.MeshStandardMaterial({ ...finish, roughness: rough, envMap: env, envMapIntensity: envIntensity })
    : new THREE.MeshLambertMaterial(finish)
}

function Walls({
  plan,
  tex,
  tile,
  tier,
  sky
}: {
  plan: PlanJson
  tex: Tex | null
  tile: number
  tier: Tier
  sky: THREE.Texture
}) {
  // One material per wall so each fades alone. Matte paint with no sky probe: the dawn sky tinted the cream walls pink.
  const wallMat = useMemo(
    () => plan.walls.map(() => finishMat(FLAT.wall, 0.92, null, undefined, tex?.wallN)),
    [plan, tex]
  )
  useEffect(() => () => wallMat.forEach((m) => m.dispose()), [wallMat])
  return (
    <>
      {plan.walls.map((w, i) => (
        <WallMesh key={i} wall={w} plan={plan} mat={wallMat[i]!} tile={tile} tier={tier} sky={sky} />
      ))}
    </>
  )
}

/** Fades a wall that stands between the eye and the room; returns false while it is still moving. */
function fadeWall(a: {
  parent: THREE.Object3D
  camera: THREE.Camera
  cam: THREE.Vector3
  level: { current: number }
  mid: { x: number; y: number }
  n: { x: number; y: number }
  exterior: boolean
  bounds: PlanJson['bounds']
  mat: THREE.Material
  glassMat: THREE.MeshStandardMaterial
  sky: THREE.Object3D | null
}): boolean {
  const { cam, level, mid, n } = a
  a.parent.worldToLocal(cam.copy(a.camera.position))
  // Plan coordinates of the eye: (x, -z).
  const out = (cam.x - mid.x) * n.x + (-cam.z - mid.y) * n.y
  const b = a.bounds
  const away = cam.x < b.min.x || cam.x > b.max.x || -cam.z < b.min.y || -cam.z > b.max.y
  // A partition thins out (but stays drawn) when the eye is above or outside the unit.
  const target = a.exterior ? (out > 0 ? FADE : 1) : cam.y > 2300 || away ? 0.3 : 1
  level.current += (target - level.current) * 0.3
  const settled = Math.abs(target - level.current) < 0.01
  if (settled) level.current = target
  a.mat.transparent = level.current < 0.99
  a.mat.opacity = level.current
  a.mat.depthWrite = level.current > 0.5
  a.glassMat.opacity = 0.16 * level.current
  if (a.sky) a.sky.visible = a.exterior && level.current > 0.9
  return settled
}

function WallMesh({
  wall,
  plan,
  mat,
  tile,
  tier,
  sky
}: {
  wall: Wall
  plan: PlanJson
  mat: THREE.Material
  tile: number
  tier: Tier
  sky: THREE.Texture
}) {
  const colors = useContext(DetailColors)
  const len = wallLength(wall)
  const t = wall.thickness
  const geo = useMemo(() => {
    const { solid, glass, gaps } = wallPieces(wall)
    return {
      solid: solid.map((p) => ({ p, g: tiledBox(p.len, p.h, t, tile) })),
      glass: glass.map((p) => ({ p, g: new THREE.BoxGeometry(p.len, p.h, t * 0.3) })),
      sky: gaps.map((p) => ({ p, g: new THREE.PlaneGeometry(p.len + 1200, p.h + 1200) }))
    }
  }, [wall, t, tile])
  useEffect(
    () => () => {
      for (const k of ['solid', 'glass', 'sky'] as const) geo[k].forEach((e) => e.g.dispose())
    },
    [geo]
  )
  const glassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#cfe8f5',
        transparent: true,
        opacity: 0.16,
        roughness: 0.05,
        depthWrite: false
      }),
    []
  )
  const skyMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: sky, side: THREE.DoubleSide, transparent: true, toneMapped: false }),
    [sky]
  )
  useEffect(() => () => (glassMat.dispose(), skyMat.dispose()), [glassMat, skyMat])

  const dx = wall.b.x - wall.a.x
  const dy = wall.b.y - wall.a.y
  const mid = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 }
  const c = planCentre(plan)
  // The plan normal (-dy, dx) points away from the unit's middle, or it is flipped to.
  const flip = (-dy * (mid.x - c.x) + dx * (mid.y - c.y)) / len < 0 ? -1 : 1
  const n = { x: (-dy / len) * flip, y: (dx / len) * flip }
  const tol = t * 2 + 200
  const b = plan.bounds
  const exterior =
    Math.abs(mid.x - b.min.x) < tol ||
    Math.abs(mid.x - b.max.x) < tol ||
    Math.abs(mid.y - b.min.y) < tol ||
    Math.abs(mid.y - b.max.y) < tol
  // Local +z is the plan normal's opposite (see the module note), so outward is -z when not flipped.
  const outZ = -flip
  const group = useRef<THREE.Group>(null)
  const skyGroup = useRef<THREE.Group>(null)
  const level = useRef(1)
  const cam = useMemo(() => new THREE.Vector3(), [])
  const invalidate = useThree((s) => s.invalidate)
  useFrame(({ camera }) => {
    const parent = group.current?.parent
    if (!parent) return
    const settled = fadeWall({
      parent,
      camera,
      cam,
      level,
      mid,
      n,
      exterior,
      bounds: plan.bounds,
      mat,
      glassMat,
      sky: skyGroup.current
    })
    if (!settled) invalidate()
  })
  const shadows = tier === 'desktop'
  return (
    <group ref={group} position={[mid.x, 0, -mid.y]} rotation-y={Math.atan2(dy, dx)}>
      {colors && <WallTrim wall={wall} material={mat} colors={colors} />}
      {geo.solid.map(({ p, g }, i) => (
        <mesh
          key={i}
          geometry={g}
          material={mat}
          position={[p.s + p.len / 2 - len / 2, p.y + p.h / 2, 0]}
          castShadow={shadows}
          receiveShadow={shadows}
        />
      ))}
      {geo.glass.map(({ p, g }, i) => (
        <mesh
          key={`g${i}`}
          geometry={g}
          material={glassMat}
          position={[p.s + p.len / 2 - len / 2, p.y + p.h / 2, 0]}
          renderOrder={2}
        />
      ))}
      <group ref={skyGroup} visible={exterior}>
        {geo.sky.map(({ p, g }, i) => (
          <mesh
            key={i}
            geometry={g}
            material={skyMat}
            position={[p.s + p.len / 2 - len / 2, p.y + p.h / 2, outZ * (t / 2 + 300)]}
            raycast={() => null}
          />
        ))}
      </group>
    </group>
  )
}

function Floors({
  plan,
  tex,
  tile,
  wetTile = tile,
  tier
}: {
  plan: PlanJson
  tex: Tex | null
  tile: number
  wetTile?: number
  tier: Tier
}) {
  const env = useBuildingProbe()
  const parts = useMemo(
    () =>
      plan.rooms.map((r) => ({
        g: roomShape(r, WET.has(r.type) ? wetTile : tile),
        m: WET.has(r.type)
          ? finishMat(FLAT.wet, 0.7, env, tex?.wet, tex?.wetN, 0.3)
          : finishMat(FLAT.floor, 0.9, env, tex?.floor, tex?.floorN, 0.3)
      })),
    [plan, tex, tile, wetTile, env]
  )
  // Seen from below only (back faces), so the dollhouse view from above stays open.
  const ceiling = useMemo(
    () => new THREE.MeshStandardMaterial({ color: CEILING_PAINT, roughness: 1, side: THREE.BackSide }),
    []
  )
  useEffect(
    () => () => {
      ceiling.dispose()
      parts.forEach((p) => {
        p.g.dispose()
        p.m.dispose()
      })
    },
    [parts, ceiling]
  )
  return (
    <>
      {parts.map((p, i) => (
        <group key={i}>
          <mesh geometry={p.g} material={p.m} rotation-x={-Math.PI / 2} receiveShadow={tier === 'desktop'} />
          <mesh
            geometry={p.g}
            material={ceiling}
            rotation-x={-Math.PI / 2}
            position-y={2800}
            castShadow={tier === 'desktop'}
          />
        </group>
      ))}
    </>
  )
}

function Textured({
  plan,
  finish,
  tier,
  prefix,
  sky
}: {
  plan: PlanJson
  finish: Finish
  tier: Tier
  prefix: string
  sky: THREE.Texture
}) {
  const detailed = useContext(DetailColors)
  const url = (f: string) => `/interior/${prefix}${f}`
  const urls = {
    floor: url(finish.floor),
    wet: url(finish.wet),
    wallN: url(finish.wallNormal),
    ...(tier === 'desktop' ? { floorN: url(finish.floorNormal), wetN: url(finish.wetNormal) } : {})
  }
  const found = useTexture(urls) as unknown as Tex
  // useTexture hands back a fresh object each render; key on the textures so the materials built from it stay put.
  const tex = useMemo(
    () => ({ ...found }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [found.floor, found.wet, found.floorN, found.wallN, found.wetN]
  )
  useMemo(() => {
    for (const [k, t] of Object.entries(tex)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.colorSpace = k.endsWith('N') ? THREE.NoColorSpace : THREE.SRGBColorSpace
      t.anisotropy = 4
      t.needsUpdate = true
    }
  }, [tex])
  const keep = useRef({ tex, urls })
  useEffect(() => {
    keep.current = { tex, urls }
  })
  // Only on exit: free the textures and forget them so the next visit starts clean.
  useUnmount(() => {
    Object.values(keep.current.tex).forEach((t) => t.dispose())
    useTexture.clear(Object.values(keep.current.urls))
  })
  return (
    <>
      <Floors
        plan={plan}
        tex={tex}
        tile={detailed ? floorRepeatMm(finish.floor, finish.tileMm) : finish.tileMm}
        wetTile={detailed ? floorRepeatMm(finish.wet, finish.tileMm) : finish.tileMm}
        tier={tier}
      />
      <Walls plan={plan} tex={tex} tile={finish.tileMm} tier={tier} sky={sky} />
    </>
  )
}

function Furn({
  slot,
  item,
  at,
  rotation,
  url,
  tier,
  onLoaded
}: {
  slot: string
  item: Item
  at: { x: number; y: number }
  rotation: number
  url: string
  tier: Tier
  onLoaded: (url: string, root: THREE.Object3D) => void
}) {
  const gltf = useGLTF(url)
  const env = useBuildingProbe()
  // Each instance owns its materials (clones), so freeing one never breaks a sibling that shares the model.
  const { scene, owned } = useMemo(() => {
    const s = gltf.scene.clone(true)
    const owned: THREE.Material[] = []
    s.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      o.castShadow = o.receiveShadow = tier === 'desktop'
      const cloned = (Array.isArray(m.material) ? m.material : [m.material]).map((mat) => {
        const c = mat.clone()
        if ((c as THREE.MeshStandardMaterial).isMeshStandardMaterial) (c as THREE.MeshStandardMaterial).envMap = env
        owned.push(c)
        return c
      })
      m.material = Array.isArray(m.material) ? cloned : cloned[0]!
    })
    return { scene: s, owned }
  }, [gltf, tier, env])
  useEffect(() => {
    onLoaded(url, gltf.scene)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gltf])
  useEffect(
    () => () => {
      owned.forEach((m) => m.dispose())
    },
    [owned]
  )
  return (
    <primitive
      object={scene}
      name={slot}
      position={[at.x, item.lift ?? 0, -at.y]}
      rotation-y={rotation}
      scale={item.scale}
    />
  )
}

/** Sky seen through the windows: pale blue overhead, near-white at the horizon. */
function useSky() {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 4
    c.height = 128
    const g = c.getContext('2d')
    if (g) {
      const grad = g.createLinearGradient(0, 0, 0, 128)
      grad.addColorStop(0, '#8fbfe8')
      grad.addColorStop(0.65, '#cfe4f3')
      grad.addColorStop(1, '#f1ece0')
      g.fillStyle = grad
      g.fillRect(0, 0, 4, 128)
    }
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  }, [])
  useUnmount(() => tex.dispose())
  return tex
}

/** Flies the camera in, between rooms and back out; keeps the eye inside a loose box round the unit. */
export function Rig({
  frame,
  ready = true,
  plan,
  vps,
  preset,
  leaving,
  towerCam,
  onEntered,
  onExit
}: {
  frame: ReturnType<typeof useFrameOf>
  /** The fly-in waits for this, so it never starts while the room is still loading. */
  ready?: boolean
  plan: PlanJson
  vps: Viewpoint[]
  preset: UnitInteriorProps['preset']
  leaving: boolean
  towerCam: RefObject<TowerCam | null>
  onEntered?: () => void
  onExit: () => void
}) {
  const get = useThree((s) => s.get)
  const raf = useRef(0)
  const entryWait = useRef(0)
  const flying = useRef(false)
  const entered = useRef(onEntered)
  const exit = useRef(onExit)
  const frameRef = useRef(frame)
  const vpsRef = useRef(vps)
  const leavingRef = useRef(leaving)
  const hasEntered = useRef(false)
  const wasLeaving = useRef(false)
  const savedCam = useRef<TowerCam | null>(null)
  const dir = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => {
    entered.current = onEntered
    exit.current = onExit
    frameRef.current = frame
    vpsRef.current = vps
    leavingRef.current = leaving
  })

  type Ctl = {
    target: THREE.Vector3
    update: () => void
    minPolarAngle: number
    maxPolarAngle: number
    minAzimuthAngle: number
    maxAzimuthAngle: number
    addEventListener: (e: string, f: () => void) => void
    removeEventListener: (e: string, f: () => void) => void
  }
  const ctl = () => get().controls as unknown as Ctl | null

  const fly = (
    to: { pos: THREE.Vector3; target: THREE.Vector3; fov: number; zoom: number },
    ms: number,
    done?: () => void
  ) => {
    const { camera, invalidate } = get()
    const c = ctl()
    if (!c) {
      done?.()
      return
    }
    cancelAnimationFrame(raf.current)
    const cam = camera as THREE.PerspectiveCamera
    const [p0, t0, f0, z0] = [cam.position.clone(), c.target.clone(), cam.fov, cam.zoom]
    c.minPolarAngle = 0
    c.maxPolarAngle = Math.PI
    flying.current = true
    const apply = (e: number) => {
      cam.position.lerpVectors(p0, to.pos, e)
      c.target.lerpVectors(t0, to.target, e)
      cam.fov = f0 + (to.fov - f0) * e
      cam.zoom = z0 + (to.zoom - z0) * e
      cam.updateProjectionMatrix()
      c.update()
      invalidate()
    }
    const end = () => {
      flying.current = false
      done?.()
    }
    if (ms === 0 || reduced()) {
      apply(1)
      end()
      return
    }
    let last = performance.now()
    let t = 0
    const step = (now: number) => {
      // Each frame advances at most 1/30 s, so a stalled frame slows the flight instead of skipping part of it.
      t += THREE.MathUtils.clamp(now - last, 0, 1000 / 30)
      last = now
      const k = Math.min(1, t / ms)
      apply(k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)
      if (k < 1) raf.current = requestAnimationFrame(step)
      else end()
    }
    raf.current = requestAnimationFrame(step)
  }

  const pose = (v: Viewpoint) => ({
    pos: frameRef.current.toWorld(v.eye),
    target: frameRef.current.toWorld(v.look),
    fov: fovInside(get().size.width / Math.max(1, get().size.height)),
    zoom: 1
  })
  const land = () => {
    const c = ctl()
    if (c) {
      c.minPolarAngle = 0.25
      c.maxPolarAngle = 1.85
      c.minAzimuthAngle = -Infinity
      c.maxAzimuthAngle = Infinity
      const { camera, invalidate } = get()
      camera.getWorldDirection(dir)
      c.target.copy(camera.position).addScaledVector(dir, 0.5)
      c.update()
      invalidate()
    }
    if (!hasEntered.current && !leavingRef.current) {
      hasEntered.current = true
      entered.current?.()
    }
  }

  const startEntry = () => {
    let tries = 0
    cancelAnimationFrame(entryWait.current)
    const begin = () => {
      if (leavingRef.current) return
      const c = ctl()
      if (!c) {
        if (tries++ < 30) entryWait.current = requestAnimationFrame(begin)
        return
      }
      const cam = get().camera as THREE.PerspectiveCamera
      const tc = (towerCam.current ??= {
        position: cam.position.clone(),
        target: c.target.clone(),
        zoom: cam.zoom,
        fov: cam.fov,
        minPolar: c.minPolarAngle,
        maxPolar: c.maxPolarAngle
      })
      savedCam.current = tc
      c.minAzimuthAngle = -Infinity
      c.maxAzimuthAngle = Infinity
      cam.near = 0.05
      hasEntered.current = false
      fly(pose(entryViewpoint(vpsRef.current, plan)), 1300, land)
    }
    begin()
  }

  // Entry: once the room is ready, remember the tower camera and fly in. The controls may mount a frame after this does.
  const started = useRef(false)
  const startEntryRef = useRef(startEntry)
  useEffect(() => {
    startEntryRef.current = startEntry
  })
  useEffect(() => {
    if (!ready || started.current) return
    started.current = true
    startEntryRef.current()
  }, [ready])
  useEffect(() => {
    return () => {
      started.current = false
      cancelAnimationFrame(entryWait.current)
      cancelAnimationFrame(raf.current)
      const tc = towerCam.current ?? savedCam.current
      const c = ctl()
      const cam = get().camera as THREE.PerspectiveCamera
      cam.near = 1
      cam.fov = tc?.fov ?? 30
      cam.updateProjectionMatrix()
      if (c && tc) {
        c.minPolarAngle = tc.minPolar
        c.maxPolarAngle = tc.maxPolar
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const v =
      preset.id === '__entry__' ? entryViewpoint(vpsRef.current, plan) : vpsRef.current.find((x) => x.id === preset.id)
    if (v && !leaving) fly(pose(v), 900, land)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset.n])

  useEffect(() => {
    if (leaving) {
      wasLeaving.current = true
      cancelAnimationFrame(entryWait.current)
      const tc = towerCam.current ?? savedCam.current
      if (!tc) {
        exit.current()
        return
      }
      savedCam.current = tc
      fly({ pos: tc.position, target: tc.target, fov: tc.fov, zoom: tc.zoom }, 1000, () => exit.current())
      // If leaving is undone mid-flight (another unit picked), the flight stops and never ejects the viewer.
      return () => {
        cancelAnimationFrame(raf.current)
        flying.current = false
      }
    }
    if (wasLeaving.current) {
      wasLeaving.current = false
      startEntry()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving])

  // Loose clamp: the orbit may swing out over the unit but never wander off.
  useEffect(() => {
    const f = frameRef.current
    const box = new THREE.Box3()
    for (const x of [plan.bounds.min.x, plan.bounds.max.x])
      for (const y of [plan.bounds.min.y, plan.bounds.max.y]) box.expandByPoint(f.toWorld({ x, y, h: 0 }))
    const pad = f.diag * f.s * 1.1
    box.min.add(new THREE.Vector3(-pad, 0.3 * f.s * 1000, -pad))
    box.max.add(new THREE.Vector3(pad, f.diag * f.s * 0.9, pad))
    let c: Ctl | null = null
    let wait = 0
    const onChange = () => {
      if (!flying.current) get().camera.position.clamp(box.min, box.max)
    }
    const hook = () => {
      c = ctl()
      if (c) c.addEventListener('change', onChange)
      else wait = requestAnimationFrame(hook)
    }
    hook()
    return () => {
      cancelAnimationFrame(wait)
      c?.removeEventListener('change', onChange)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan])

  return null
}

function Lights({
  tier,
  frame,
  lamps,
  center
}: {
  tier: Tier
  frame: ReturnType<typeof useFrameOf>
  lamps: { x: number; y: number; h: number }[]
  center: [number, number, number]
}) {
  const target = useMemo(() => new THREE.Object3D(), [])
  useLayoutEffect(() => {
    target.position.set(...center)
    target.updateMatrixWorld()
  }, [target, center])
  const span = frame.diag * frame.s * 0.7
  return (
    <>
      <primitive object={target} />
      {lamps.map((at, i) => (
        <pointLight key={i} position={frame.toWorld(at).toArray()} intensity={0.9} distance={6} color="#fff0d8" />
      ))}
      {tier === 'desktop' ? (
        <directionalLight
          target={target}
          position={[center[0] + span * 1.3, center[1] + span * 0.75, center[2] + span * 0.9]}
          intensity={0.6}
          color="#fff1d8"
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-bias={-0.0004}
        >
          <orthographicCamera attach="shadow-camera" args={[-span, span, span, -span, 0.1, span * 5]} />
        </directionalLight>
      ) : null}
    </>
  )
}

function RoomPass({ onDrawn, children }: { onDrawn: () => void; children: ReactNode }) {
  const [room] = useState(() => new THREE.Scene())
  const notified = useRef(false)
  const pending = useRef(0)
  useEffect(() => () => cancelAnimationFrame(pending.current), [])
  useFrame(({ gl, scene, camera }) => {
    const dirty = gl.shadowMap.needsUpdate
    gl.render(scene, camera)
    const clear = gl.autoClear
    const worldDirty = gl.shadowMap.needsUpdate
    try {
      gl.autoClear = false
      gl.shadowMap.needsUpdate = dirty
      gl.render(room, camera)
    } finally {
      gl.autoClear = clear
      gl.shadowMap.needsUpdate = worldDirty
    }
    if (!notified.current) {
      notified.current = true
      pending.current = requestAnimationFrame(onDrawn)
    }
  }, 1)
  return createPortal(children, room)
}

export default function UnitInterior(props: UnitInteriorProps) {
  const { plan, tier, mode, place } = props
  const [manifest, setManifest] = useState<Manifest | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    loadManifest().then(setManifest, () => setFailed(true))
  }, [])
  const frame = useFrameOf(plan, place)
  const vps = useMemo(() => viewpoints(plan), [plan])
  const sky = useSky()
  // Furniture models loaded for the current pack, so the phone's baked shadow is redone once they are all in.
  const [loaded, setLoaded] = useState({ key: '', n: 0 })
  const models = useRef(new Map<string, THREE.Object3D>())
  const env = useBuildingProbe()
  const [roomDrawn, setRoomDrawn] = useState(false)
  const drawn = useCallback(() => setRoomDrawn(true), [])

  const lamps = useMemo(
    () =>
      plan.rooms
        .filter((room) => !WET.has(room.type) || room.type === 'KITCHEN')
        .map((room) => {
          const east = room.outline.map((point) => point.x)
          const north = room.outline.map((point) => point.y)
          return {
            x: (Math.min(...east) + Math.max(...east)) / 2,
            y: (Math.min(...north) + Math.max(...north)) / 2,
            h: 2400
          }
        }),
    [plan]
  )
  const bare = mode === 'bare'
  const pack = manifest?.packs[bare ? 'bare' : props.packId] ?? manifest?.packs.bare
  const finish = manifest?.finishes[bare ? 'bare' : props.finishId] ?? manifest?.finishes.bare
  const placed = useMemo(
    () =>
      pack
        ? placeFurniture(plan, { items: pack.items as unknown as Parameters<typeof placeFurniture>[1]['items'] })
        : [],
    [plan, pack]
  )
  const fixtures = useMemo(
    () =>
      lamps.filter(
        (center) =>
          !placed.some((item) => item.slot === 'LAMP' && Math.hypot(center.x - item.at.x, center.y - item.at.y) < 500)
      ),
    [lamps, placed]
  )
  const prefix = tier === 'phone' ? (manifest?.phonePrefix ?? 'phone/') : ''
  // A model that fails counts as in too: its Guard shows nothing, and the walk-in must not wait on it.
  // Stable, so a failed model's fallback counts it once instead of on every render.
  const countLoaded = useCallback(() => {
    const key = `${mode}:${props.packId}`
    setLoaded((l) => (l.key === key ? { key, n: l.n + 1 } : { key, n: 1 }))
  }, [mode, props.packId])
  const flatShell = (
    <>
      <Floors plan={plan} tex={null} tile={1200} tier={tier} />
      <Walls plan={plan} tex={null} tile={1200} tier={tier} sky={sky} />
    </>
  )
  const setKey = `${mode}:${props.packId}`
  const settled = loaded.key === setKey && loaded.n >= placed.length
  // The fly-in starts once the finish and furniture are in (or failed to their fallback), or after
  // READY_CAP_MS at the latest, so nothing pops in mid-flight.
  const [texDone, setTexDone] = useState(false)
  const texShown = useCallback(() => setTexDone(true), [])
  const assetsIn = (failed || (!!manifest && (texDone || !finish))) && (placed.length === 0 || settled)
  const [capped, setCapped] = useState(false)
  useEffect(() => {
    const id = window.setTimeout(() => setCapped(true), READY_CAP_MS)
    return () => window.clearTimeout(id)
  }, [])
  const ready = roomDrawn && (assetsIn || capped)
  const onReady = useRef(props.onReady)
  useEffect(() => {
    onReady.current = props.onReady
  })
  useEffect(() => {
    if (ready) onReady.current?.()
  }, [ready])
  const refreshShadows = useRefreshShadows()
  useLayoutEffect(refreshShadows, [refreshShadows, placed, finish, loaded])

  // Once the viewer really leaves: free every model this visit loaded and forget it.
  useUnmount(() => {
    for (const [url, root] of models.current) {
      disposeTree(root, env)
      useGLTF.clear(url)
    }
    models.current.clear()
  })

  return (
    <>
      <Rig
        frame={frame}
        ready={ready}
        plan={plan}
        vps={vps}
        preset={props.preset}
        leaving={props.leaving}
        towerCam={props.towerCam}
        onEntered={props.onEntered}
        onExit={props.onExit}
      />
      <RoomPass onDrawn={drawn}>
        {props.roomLight && (
          <hemisphereLight args={[props.roomLight.sky, props.roomLight.ground, (env ? 0.92 : 1.08) * Math.PI]} />
        )}
        <Lights tier={tier} frame={frame} lamps={lamps} center={place.center} />
        <group position={place.center} rotation-y={place.back ? Math.PI : 0}>
          {tier === 'phone' ? (
            <ContactShadows
              key={`${setKey}:${settled}`}
              frames={1}
              position={[0, 0.003, 0]}
              scale={[frame.diag * frame.s * 1.2, frame.diag * frame.s * 1.2]}
              far={0.7}
              blur={2.5}
              opacity={0.5}
            />
          ) : null}
          <group scale={frame.s} position={[-frame.c.x * frame.s, SLAB_LIFT * frame.s, frame.c.y * frame.s]}>
            {props.detailColors && <CeilingLights centers={fixtures} colors={props.detailColors} />}
            <DetailColors value={props.detailColors}>
              {failed || !finish ? (
                flatShell
              ) : (
                <Guard
                  key={`${props.finishId}:${mode}`}
                  fallback={
                    <>
                      {flatShell}
                      <Mounted onMount={texShown} />
                    </>
                  }
                >
                  <Suspense fallback={flatShell}>
                    <Mounted onMount={texShown} />
                    <Textured
                      key={`${props.finishId}:${mode}`}
                      plan={plan}
                      finish={finish}
                      tier={tier}
                      prefix={prefix}
                      sky={sky}
                    />
                  </Suspense>
                </Guard>
              )}
            </DetailColors>
            {pack
              ? placed.map((p, i) => {
                  const item = pack.items[p.slot]
                  if (!item) return null
                  const url = `/interior/${prefix}${item.glb}`
                  return (
                    <Guard key={`${p.slot}:${i}:${url}`} fallback={<Mounted onMount={countLoaded} />}>
                      <Suspense fallback={null}>
                        <Furn
                          slot={p.slot}
                          item={item}
                          at={p.at}
                          rotation={p.rotation}
                          url={url}
                          tier={tier}
                          onLoaded={(u, root) => {
                            models.current.set(u, root)
                            countLoaded()
                          }}
                        />
                      </Suspense>
                    </Guard>
                  )
                })
              : null}
          </group>
        </group>
      </RoomPass>
    </>
  )
}

const READY_CAP_MS = 900

const FINISHES = [
  { id: 'bare', label: 'Bare' },
  { id: 'renovated', label: 'Renovated' }
] as const
/** The package list's `w-56`, and the room Help and Collapse take at the panel's top right. */
const PACKAGE_LIST_W = 224
const CHART_ACTIONS_W = 222

const GLASS =
  'rounded-v2-sm border border-v2-hairline bg-v2-surface/85 text-v2-text shadow-[var(--shadow-overlay)] backdrop-blur-md'

/** Back, finish switch and room presets. Glass over the scene on desktop; plain Mortar controls below it on phones. */
export function InteriorChrome({
  plan,
  active,
  onPreset,
  onBack,
  renovation,
  variant,
  drawerOpen = false
}: {
  plan: PlanJson
  active: string
  onPreset: (id: string) => void
  onBack: () => void
  /** Bare / Renovated toggle and package picker; null when no packages are set up. */
  renovation: {
    mode: 'bare' | 'renovated'
    packages: RenovationPackage[]
    packageId: string | null
    onMode: (mode: 'bare' | 'renovated') => void
    onPackage: (id: string) => void
  } | null
  variant: 'glass' | 'plain'
  /** The expanded chart's unit drawer is in, so the panel is narrower. */
  drawerOpen?: boolean
}) {
  const vps = useMemo(() => viewpoints(plan), [plan])
  const g = variant === 'glass'
  const reduce = useReducedMotion()
  const backRef = useRef<HTMLButtonElement | null>(null)
  const switchRef = useRef<HTMLDivElement | null>(null)
  const roomsRef = useRef<HTMLDivElement | null>(null)
  const [hudFit, setHudFit] = useState({ stackFinish: false, listBelow: false, roomsAlignLeft: false })

  const hasRenovation = Boolean(renovation)

  // Measured from the switch alone, so choosing Renovated never moves it.
  useLayoutEffect(() => {
    if (!g) return
    const panel = (backRef.current?.offsetParent ?? backRef.current?.parentElement) as HTMLElement | null
    if (!panel) return
    const measure = () => {
      const panelW = panel.clientWidth
      if (panelW <= 0) return
      const backW = backRef.current?.offsetWidth ?? 0
      const switchW = switchRef.current?.offsetWidth ?? 0
      const roomsW = roomsRef.current?.scrollWidth ?? 0
      const stackFinish =
        switchW > 0 && (panelW / 2 - switchW / 2 < 12 + backW + 12 || panelW / 2 + switchW / 2 > panelW - 296)
      const listBelow = panelW / 2 + switchW / 2 + 8 + PACKAGE_LIST_W > panelW - CHART_ACTIONS_W
      const roomsAlignLeft = roomsW > panelW - 120
      setHudFit((current) =>
        current.stackFinish === stackFinish &&
        current.listBelow === listBelow &&
        current.roomsAlignLeft === roomsAlignLeft
          ? current
          : { stackFinish, listBelow, roomsAlignLeft }
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [g, hasRenovation, vps.length])

  // The unit drawer narrows the panel, and what is centred in it glides to its new middle with the drawer.
  const glide = {
    layout: g && !reduce ? ('position' as const) : false,
    layoutDependency: `${drawerOpen} ${hudFit.stackFinish} ${hudFit.roomsAlignLeft}`,
    transition: { layout: { duration: 0.25, ease: [0.2, 0.7, 0.3, 1] as const } }
  }

  return (
    <>
      <Button
        ref={backRef}
        type="button"
        variant={g ? 'ghost' : 'secondary'}
        size={g ? 'sm' : 'lg'}
        onClick={onBack}
        className={cn('gap-1.5 whitespace-nowrap', g ? `absolute left-3 top-3 z-[2] h-9 ${GLASS}` : 'w-full')}
      >
        <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
        <span>Back To Building</span>
      </Button>
      {renovation ? (
        <motion.div
          {...glide}
          className={cn(
            g
              ? hudFit.stackFinish
                ? 'absolute left-3 top-14 z-[2] flex max-w-[calc(100%-18.5rem)] flex-wrap items-start gap-2'
                : 'absolute left-1/2 top-3 z-[2] flex -translate-x-1/2'
              : // The controls stand on the viewer's foot, so a row above the switch leaves the switch where it is.
                'mt-2 flex flex-col-reverse items-start gap-2'
          )}
        >
          <Segmented
            ref={switchRef}
            label="Interior finish"
            glass={g}
            touch={!g}
            options={FINISHES}
            value={renovation.mode}
            onPick={renovation.onMode}
          />
          <AnimatePresence initial={false}>
            {renovation.mode === 'renovated' ? (
              <motion.div
                key="packages"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] } }}
                exit={{ opacity: 0, transition: { duration: reduce ? 0 : 0.12, ease: [0.4, 0, 1, 1] } }}
                className={cn(
                  g ? 'w-56' : 'w-full',
                  g &&
                    !hudFit.stackFinish &&
                    (hudFit.listBelow ? 'absolute left-1/2 top-full mt-2 -translate-x-1/2' : 'absolute left-full ml-2')
                )}
              >
                <Select value={renovation.packageId ?? ''} onValueChange={renovation.onPackage}>
                  <SelectTrigger
                    aria-label="Renovation package"
                    className={cn('w-full text-xs', g ? `h-9 ${GLASS}` : 'h-11')}
                  >
                    <SelectValue placeholder="Preview a package" />
                  </SelectTrigger>
                  <SelectContent>
                    {renovation.packages.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} · {formatRm(p.priceRm)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </motion.div>
      ) : null}
      <motion.div
        {...glide}
        className={cn(
          'flex',
          g
            ? hudFit.roomsAlignLeft
              ? 'absolute bottom-3 left-3 right-[60px] z-[2]'
              : 'absolute bottom-3 left-1/2 z-[2] max-w-[calc(100%-7.5rem)] -translate-x-1/2'
            : 'mt-2 max-w-full'
        )}
      >
        <Segmented
          ref={roomsRef}
          label="Rooms"
          glass={g}
          touch={!g}
          options={vps}
          value={active}
          onPick={onPreset}
          className="max-w-full shrink overflow-x-auto"
        />
      </motion.div>
    </>
  )
}
