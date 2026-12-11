/**
 * A walk-in unit interior, drawn inside the Sales Chart's single canvas. Lazy: nothing in the tower chunk
 * imports this file except through `lazy(() => import(...))`.
 * Plan mm map to three as (x, up, -y); the whole interior sits in one group scaled to metres.
 */
import {
  Component,
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from 'react'
import { ArrowLeft } from 'lucide-react'
import { ContactShadows, useGLTF, useTexture } from '@react-three/drei'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { placeFurniture, type PlanJson, type Wall } from '@mortar/core'
import type { RenovationPackage } from '@mortar/core/cad'
import { formatRm } from '@/components/case/format'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { Tier } from './tier'
import type { TowerCam } from './types'
import {
  entryViewpoint,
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
  /** Called once the room's assets are in, its shaders are compiled and its first frame is drawn; the fly-in starts then. */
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
const FADE = 0.06
/** The longest the walk-in waits for the room's assets before it flies in anyway. */
const READY_CAP_MS = 6000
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
 * Fetches and decodes the interior's textures and furniture while the page is idle, so a first walk-in
 * does not wait on the network or on image decoding. The phone tier warms only the bare finish.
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
      if (tier === 'phone') return
      for (const pack of Object.values(m.packs)) {
        for (const item of Object.values(pack.items)) useGLTF.preload(`/interior/${item.glb}`)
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

const EnvCtx = createContext<THREE.Texture | null>(null)

/** A standard material for a finish; maps left out when the texture is missing (flat fallback). */
function finishMat(
  color: string,
  rough: number,
  env: THREE.Texture | null,
  map?: THREE.Texture,
  normalMap?: THREE.Texture,
  envIntensity = 0.55
) {
  const m = new THREE.MeshStandardMaterial({
    color: map ? '#ffffff' : color,
    roughness: rough,
    envMap: env,
    envMapIntensity: envIntensity
  })
  if (map) m.map = map
  if (normalMap) m.normalMap = normalMap
  return m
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
  const env = useContext(EnvCtx)
  // One material per wall so each fades alone.
  const wallMat = useMemo(
    () => plan.walls.map(() => finishMat(FLAT.wall, 0.92, env, undefined, tex?.wallN, 0.4)),
    [plan, tex, env]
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
  mat: THREE.MeshStandardMaterial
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
  mat: THREE.MeshStandardMaterial
  tile: number
  tier: Tier
  sky: THREE.Texture
}) {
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

function Floors({ plan, tex, tile, tier }: { plan: PlanJson; tex: Tex | null; tile: number; tier: Tier }) {
  const env = useContext(EnvCtx)
  const parts = useMemo(
    () =>
      plan.rooms.map((r) => ({
        g: roomShape(r, tile),
        m: WET.has(r.type)
          ? finishMat(FLAT.wet, 0.7, env, tex?.wet, tex?.wetN, 0.3)
          : finishMat(FLAT.floor, 0.9, env, tex?.floor, tex?.floorN, 0.3)
      })),
    [plan, tex, tile, env]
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
  sky,
  onShown
}: {
  plan: PlanJson
  finish: Finish
  tier: Tier
  prefix: string
  sky: THREE.Texture
  onShown: () => void
}) {
  useEffect(() => onShown(), [onShown])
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
      <Floors plan={plan} tex={tex} tile={finish.tileMm} tier={tier} />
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
  const env = useContext(EnvCtx)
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
    // Each frame advances at most 1/30 s, so a stalled frame slows the flight instead of skipping part of it.
    let last = performance.now()
    let t = 0
    const step = (now: number) => {
      t += Math.min(now - last, 1000 / 30)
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
  plan,
  center
}: {
  tier: Tier
  frame: ReturnType<typeof useFrameOf>
  plan: PlanJson
  center: [number, number, number]
}) {
  const target = useMemo(() => new THREE.Object3D(), [])
  useEffect(() => {
    target.position.set(...center)
    target.updateMatrixWorld()
  }, [target, center])
  const span = frame.diag * frame.s * 0.7
  // One soft lamp near the ceiling of each lived-in room; short reach so the tower outside stays as it was.
  const lamps = plan.rooms
    .filter((r) => !WET.has(r.type) || r.type === 'KITCHEN')
    .map((r) => {
      const xs = r.outline.map((p) => p.x)
      const ys = r.outline.map((p) => p.y)
      return frame.toWorld({
        x: (Math.min(...xs) + Math.max(...xs)) / 2,
        y: (Math.min(...ys) + Math.max(...ys)) / 2,
        h: 2400
      })
    })
  return (
    <>
      <primitive object={target} />
      {lamps.map((at, i) => (
        <pointLight key={i} position={at.toArray()} intensity={0.9} distance={6} color="#fff0d8" />
      ))}
      {tier === 'desktop' ? (
        <directionalLight
          target={target}
          position={[center[0] + span * 1.3, center[1] + span * 0.75, center[2] + span * 0.9]}
          intensity={0.6}
          color="#fff1d8"
          castShadow
          shadow-mapSize={[2048, 2048]}
          shadow-bias={-0.0004}
        >
          <orthographicCamera attach="shadow-camera" args={[-span, span, span, -span, 0.1, span * 5]} />
        </directionalLight>
      ) : null}
    </>
  )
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
  const invalidate = useThree((s) => s.invalidate)
  // Furniture models loaded for the current pack, so the phone's baked shadow is redone once they are all in.
  const [loaded, setLoaded] = useState({ key: '', n: 0 })
  const models = useRef(new Map<string, THREE.Object3D>())
  const gl = useThree((st) => st.gl)
  // Image-based light for the interior's own materials only: a scene-wide environment would wash out the tower.
  const env = useMemo(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const texture = pmrem.fromScene(room, 0.04).texture
    room.dispose()
    pmrem.dispose()
    return texture
  }, [gl])
  useUnmount(() => env.dispose())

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
  const prefix = tier === 'phone' ? (manifest?.phonePrefix ?? 'phone/') : ''
  // A model that fails counts as in too: its Guard shows nothing, and the walk-in must not wait on it.
  const countLoaded = () => {
    const key = `${mode}:${props.packId}`
    setLoaded((l) => (l.key === key ? { key, n: l.n + 1 } : { key, n: 1 }))
  }
  const flatShell = (
    <>
      <Floors plan={plan} tex={null} tile={1200} tier={tier} />
      <Walls plan={plan} tex={null} tile={1200} tier={tier} sky={sky} />
    </>
  )
  const setKey = `${mode}:${props.packId}`
  const settled = loaded.key === setKey && loaded.n >= placed.length
  useEffect(() => invalidate(), [invalidate, placed, finish, loaded])

  // Ready for the walk-in once the finish and the furniture are in (loaded or failed to their fallback), or after
  // READY_CAP_MS at the latest. The shaders are compiled before the first frame so it holds the thread only once.
  const [texDone, setTexDone] = useState(false)
  const texShown = useCallback(() => setTexDone(true), [])
  const assetsIn = (failed || (!!manifest && (texDone || !finish))) && (placed.length === 0 || settled)
  const [capped, setCapped] = useState(false)
  useEffect(() => {
    const id = window.setTimeout(() => setCapped(true), READY_CAP_MS)
    return () => window.clearTimeout(id)
  }, [])
  const [ready, setReady] = useState(false)
  const scene = useThree((st) => st.scene)
  const camera = useThree((st) => st.camera)
  const onReady = useRef(props.onReady)
  useEffect(() => {
    onReady.current = props.onReady
  })
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const compiling = useRef(false)
  useEffect(() => {
    if (ready || compiling.current || !(assetsIn || capped)) return
    compiling.current = true
    const done = () => {
      if (!mounted.current) return
      setReady(true)
      invalidate()
      // After the frame that draws the room, so the cover lifts onto a drawn room.
      requestAnimationFrame(() => requestAnimationFrame(() => mounted.current && onReady.current?.()))
    }
    gl.compileAsync(scene, camera).then(done, done)
  }, [ready, assetsIn, capped, gl, scene, camera, invalidate])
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
      <EnvCtx.Provider value={env}>
        <Lights tier={tier} frame={frame} plan={plan} center={place.center} />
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
                  <Textured
                    onShown={texShown}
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
            {pack
              ? placed.map((p, i) => {
                  const item = pack.items[p.slot]
                  if (!item) return null
                  const url = `/interior/${prefix}${item.glb}`
                  return (
                    <Guard key={`${p.slot}:${i}:${url}`} fallback={<Mounted onMount={() => countLoaded()} />}>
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
      </EnvCtx.Provider>
    </>
  )
}

const GLASS =
  'rounded-md border border-border bg-card/85 text-foreground shadow-[var(--shadow-overlay)] backdrop-blur-md'

/** Back, finish switch and room presets. Glass over the scene on desktop; plain Mortar controls below it on phones. */
export function InteriorChrome({
  plan,
  active,
  onPreset,
  onBack,
  renovation,
  variant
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
}) {
  const vps = useMemo(() => viewpoints(plan), [plan])
  const g = variant === 'glass'
  const backRef = useRef<HTMLButtonElement | null>(null)
  const switchRef = useRef<HTMLDivElement | null>(null)
  const selectRef = useRef<HTMLButtonElement | null>(null)
  const roomsRef = useRef<HTMLDivElement | null>(null)
  const [hudFit, setHudFit] = useState({ stackFinish: false, roomsAlignLeft: false })

  const hasRenovation = Boolean(renovation)
  const renovationMode = renovation?.mode
  const renovationPackageId = renovation?.packageId

  useLayoutEffect(() => {
    if (!g) return
    const panel = (backRef.current?.offsetParent ?? backRef.current?.parentElement) as HTMLElement | null
    if (!panel) return
    const measure = () => {
      const panelW = panel.clientWidth
      if (panelW <= 0) return
      const backW = backRef.current?.offsetWidth ?? 0
      const switchW = switchRef.current?.offsetWidth ?? 0
      const selectW = selectRef.current?.offsetWidth ?? 0
      const finishW = switchW + (selectW > 0 ? 8 + selectW : 0)
      const roomsW = roomsRef.current?.scrollWidth ?? 0
      const stackFinish =
        finishW > 0 && (panelW / 2 - finishW / 2 < 12 + backW + 12 || panelW / 2 + finishW / 2 > panelW - 296)
      const roomsAlignLeft = roomsW > panelW - 120
      setHudFit((current) =>
        current.stackFinish === stackFinish && current.roomsAlignLeft === roomsAlignLeft
          ? current
          : { stackFinish, roomsAlignLeft }
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [g, hasRenovation, renovationMode, renovationPackageId, vps.length])

  const btn = (on: boolean) =>
    cn(
      'shrink-0 whitespace-nowrap rounded-sm px-2.5 text-xs font-medium outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-ring',
      g ? 'h-7' : 'h-11 border border-border',
      g
        ? on
          ? 'bg-card text-foreground shadow-card'
          : 'text-muted-foreground hover:text-foreground'
        : on
          ? 'bg-card text-foreground shadow-card'
          : 'bg-muted text-muted-foreground'
    )
  return (
    <>
      <button
        ref={backRef}
        type="button"
        onClick={onBack}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-ring',
          g
            ? `absolute left-3 top-3 z-[2] h-9 px-3 text-xs hover:bg-accent ${GLASS}`
            : 'h-11 w-full rounded-md border border-border bg-card text-sm'
        )}
      >
        <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
        <span>Back To Building</span>
      </button>
      {renovation ? (
        <div
          className={cn(
            g
              ? hudFit.stackFinish
                ? 'absolute left-3 top-14 z-[2] flex max-w-[calc(100%-18.5rem)] flex-wrap items-start gap-2'
                : 'absolute left-1/2 top-3 z-[2] flex -translate-x-1/2 items-start gap-2'
              : 'mt-2 flex flex-col gap-2'
          )}
        >
          <div
            ref={switchRef}
            role="group"
            aria-label="Interior finish"
            className={cn('flex shrink-0 gap-0.5 p-1', g ? GLASS : 'rounded-md bg-muted')}
          >
            {(['bare', 'renovated'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={renovation.mode === m}
                onClick={() => renovation.onMode(m)}
                className={btn(renovation.mode === m)}
              >
                {m === 'bare' ? 'Bare' : 'Renovated'}
              </button>
            ))}
          </div>
          {renovation.mode === 'renovated' ? (
            <Select value={renovation.packageId ?? ''} onValueChange={renovation.onPackage}>
              <SelectTrigger
                ref={selectRef}
                aria-label="Renovation package"
                className={cn('text-xs', g ? `h-9 w-auto min-w-40 max-w-full ${GLASS}` : 'h-11 w-full')}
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
          ) : null}
        </div>
      ) : null}
      <div
        ref={roomsRef}
        role="group"
        aria-label="Rooms"
        className={cn(
          g
            ? hudFit.roomsAlignLeft
              ? `absolute bottom-3 left-3 right-[60px] z-[2] flex gap-0.5 overflow-x-auto p-1 ${GLASS}`
              : `absolute bottom-3 left-1/2 z-[2] flex max-w-[calc(100%-7.5rem)] -translate-x-1/2 gap-0.5 overflow-x-auto p-1 ${GLASS}`
            : 'mt-2 flex max-w-full gap-2 overflow-x-auto'
        )}
      >
        {vps.map((v) => (
          <button
            key={v.id}
            type="button"
            aria-pressed={active === v.id}
            onClick={() => onPreset(v.id)}
            className={btn(active === v.id)}
          >
            {v.label}
          </button>
        ))}
      </div>
    </>
  )
}
