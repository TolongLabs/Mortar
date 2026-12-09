/**
 * A walk-in unit interior, drawn inside the Sales Chart's single canvas. Lazy: nothing in the tower chunk
 * imports this file except through `lazy(() => import(...))`.
 * Plan mm map to three as (x, up, -y); the whole interior sits in one group scaled to metres.
 */
import {
  Component,
  Suspense,
  createContext,
  startTransition,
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
import { SLAB_LIFT, fovInside, interiorFrame } from './walkIn'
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
  /** True from the frame the room is drawn; until then it stays mounted but hidden while it is prepared. */
  shown: boolean
  /** Called once, when the room's programs, textures, environment map and furniture are ready to draw. */
  onReady: () => void
  /** True while the entry walk moves the camera, so the loose clamp leaves it alone. */
  walking: RefObject<boolean>
}

const FADE = 0.06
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

/** Falls back to `fallback` when a texture or model fails to load, so a bad asset never blanks the unit. */
class Guard extends Component<{ fallback: ReactNode; children: ReactNode; onError?: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(error: unknown) {
    console.warn('interior asset failed, using the plain fallback', error)
    this.props.onError?.()
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

/** The interior's transform: plan mm to tower metres. */
function useFrameOf(plan: PlanJson, place: UnitInteriorProps['place']) {
  return useMemo(() => {
    const f = interiorFrame(plan, place)
    return { ...f, toWorld: (p: { x: number; y: number; h: number }) => new THREE.Vector3(...f.toWorld(p)) }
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

/** How many mounted rooms use each texture: a room swapped out must not free what the room swapped in shares. */
const texUse = new Map<THREE.Texture, number>()

function Textured({
  plan,
  finish,
  tier,
  prefix,
  sky,
  onShell
}: {
  plan: PlanJson
  finish: Finish
  tier: Tier
  prefix: string
  sky: THREE.Texture
  /** Called once the textures are in and the shell is built, so the room can be prepared. */
  onShell: () => void
}) {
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
  useEffect(() => {
    const all = Object.values(tex)
    all.forEach((t) => texUse.set(t, (texUse.get(t) ?? 0) + 1))
    onShell()
    return () => {
      for (const t of all) {
        const left = (texUse.get(t) ?? 1) - 1
        if (left > 0) texUse.set(t, left)
        else texUse.delete(t)
      }
    }
  }, [tex, onShell])
  // Only when the last room using them is gone: free the textures and forget them so the next visit starts clean.
  useUnmount(() => {
    const free = Object.values(keep.current.tex).filter((t) => !texUse.get(t))
    free.forEach((t) => {
      t.dispose()
      // The decoded bitmap the prepare step made is memory the garbage collector cannot see.
      if (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) t.image.close()
    })
    // A cached set holding a freed texture must not be handed out again.
    if (free.length > 0) useTexture.clear(Object.values(keep.current.urls))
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
  plan,
  vps,
  preset,
  leaving,
  towerCam,
  walking,
  onEntered,
  onExit
}: {
  frame: ReturnType<typeof useFrameOf>
  plan: PlanJson
  vps: Viewpoint[]
  preset: UnitInteriorProps['preset']
  leaving: boolean
  towerCam: RefObject<TowerCam | null>
  walking?: RefObject<boolean>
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
    const start = performance.now()
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms)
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
    // With a walk driving the camera in from the tower chunk, the entry is not this component's.
    if (walking) return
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

  // Entry: remember the tower camera, fly in. The controls may mount a frame after this does.
  useEffect(() => {
    startEntry()
    return () => {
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
      if (!flying.current && !walking?.current) get().camera.position.clamp(box.min, box.max)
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

type PmremInternals = {
  _applyPMREM?: (target: unknown) => void
  _blur?: (target: unknown, sigma: number) => void
  _renderCube?: unknown
  _sourceTarget?: unknown
  _ggxMaterial?: THREE.Material | null
  _integrationMaterial?: THREE.Material | null
  _blurMaterial?: THREE.Material | null
}

/**
 * Starts linking the environment map's own shader programs (the GGX filter alone takes 0.3 to 0.6 s to link on an Intel
 * iGPU) in parallel, so `fromScene` finds them ready. three makes those materials on first use, so this runs the two
 * filter steps once with drawing switched off. It leans on private members of the pinned three version; when they are
 * not there it does nothing and `fromScene` builds the same texture, only later.
 */
async function warmEnvironment(gl: THREE.WebGLRenderer, pmrem: THREE.PMREMGenerator, room: THREE.Scene) {
  const p = pmrem as unknown as PmremInternals
  if (typeof p._applyPMREM !== 'function' || typeof p._blur !== 'function') return
  p._renderCube = () => undefined
  p._sourceTarget = { texture: {} }
  try {
    p._applyPMREM({ texture: { mipmaps: [{}] } })
    p._blur({ texture: {} }, 0.04)
  } catch (error) {
    console.warn('environment warm-up skipped', error)
  } finally {
    delete p._renderCube
    p._sourceTarget = null
  }
  const filters = [p._ggxMaterial, p._integrationMaterial, p._blurMaterial].filter((m): m is THREE.Material => !!m)
  if (filters.length === 0) return
  // The programs are keyed on the render target's colour space, tone mapping, camera kind and which attributes the mesh has (it draws a box); match them.
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const group = new THREE.Group()
  filters.forEach((m) => group.add(new THREE.Mesh(geometry, m)))
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 10)
  const target = new THREE.WebGLRenderTarget(1, 1)
  const [previous, tone] = [gl.getRenderTarget(), gl.toneMapping]
  gl.toneMapping = THREE.NoToneMapping
  gl.setRenderTarget(target)
  const pending = [gl.compileAsync(group, camera), gl.compileAsync(room, camera)]
  gl.setRenderTarget(previous)
  gl.toneMapping = tone
  await Promise.all(pending)
  geometry.dispose()
  target.dispose()
}

/** Image-based light for the interior's own materials only: a scene-wide environment would wash out the tower. */
async function buildEnvironment(gl: THREE.WebGLRenderer): Promise<THREE.Texture> {
  const pmrem = new THREE.PMREMGenerator(gl)
  const room = new RoomEnvironment()
  try {
    await warmEnvironment(gl, pmrem, room).catch((error) => console.warn('environment warm-up skipped', error))
    return pmrem.fromScene(room, 0.04).texture
  } finally {
    room.dispose()
    pmrem.dispose()
  }
}

function useEnvironment(gl: THREE.WebGLRenderer) {
  // `texture` is null when the map could not be built: the room is then lit without it rather than never shown.
  const [made, setMade] = useState<{ texture: THREE.Texture | null } | null>(null)
  useEffect(() => {
    let alive = true
    buildEnvironment(gl)
      .catch((error) => {
        console.warn('environment map failed, lighting the room without it', error)
        return null
      })
      .then((texture) => (alive ? setMade({ texture }) : texture?.dispose()))
    return () => {
      alive = false
    }
  }, [gl])
  useUnmount(() => made?.texture?.dispose())
  return { env: made?.texture ?? null, envReady: made !== null }
}

/** Turns the automatic shadow-map redraw on or off; `once` asks for one redraw on the next frame. */
function shadowUpdates(gl: THREE.WebGLRenderer, auto: boolean, once = false) {
  const map = gl.shadowMap as THREE.WebGLShadowMap | undefined
  if (!map) return
  map.autoUpdate = auto
  if (once) map.needsUpdate = true
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

/** Every texture a group's materials hold. */
function texturesOf(root: THREE.Object3D) {
  const found = new Set<THREE.Texture>()
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material
    for (const mat of Array.isArray(m) ? m : m ? [m] : [])
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) found.add(v)
  })
  return found
}

/** Swaps a loaded image for a decoded, flipped bitmap: the same pixels, without the decode on the main thread at upload. */
async function toBitmap(texture: THREE.Texture) {
  const image = texture.image as unknown
  if (!(image instanceof HTMLImageElement) || typeof createImageBitmap !== 'function') return
  // From the file's bytes (already in the browser's cache), which the browser decodes on a worker thread.
  const blob = await fetch(image.currentSrc || image.src).then((r) => r.blob())
  const bitmap = await createImageBitmap(blob, {
    imageOrientation: 'flipY',
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none'
  })
  texture.image = bitmap
  texture.flipY = false
  texture.needsUpdate = true
}

/** One object per distinct material in the scene: what `compile` needs to set every program up. */
function objectsPerMaterial(root: THREE.Object3D) {
  const seen = new Set<THREE.Material>()
  const objects: THREE.Object3D[] = []
  root.traverse((o) => {
    const material = (o as THREE.Mesh).material
    const list = Array.isArray(material) ? material : material ? [material] : []
    if (list.some((m) => !seen.has(m))) objects.push(o)
    list.forEach((m) => seen.add(m))
  })
  return objects
}

/**
 * Links the room's shader programs under the final lights, uploads its textures one per frame and draws the shadow pass
 * once. The room and its lights show only inside the synchronous steps, and the drawing step (`inFrame`, run inside the
 * canvas's own frame callback) looks away from everything, so nothing reaches the screen. A render into a target would
 * not do: the target's colour space changes the program keys and every program would link again.
 * Resolves false when `alive` went false on the way.
 */
async function prepareRoom(
  gl: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  room: THREE.Group,
  lamps: THREE.Group,
  alive: () => boolean,
  inFrame: (step: () => void) => Promise<void>,
  fast: boolean,
  keepers: THREE.Material[]
) {
  const [roomWas, lampsWas] = [room.visible, lamps.visible]
  const show = (on: boolean) => {
    room.visible = on || roomWas
    lamps.visible = on || lampsWas
  }
  // The shadow pass draws casters with depth materials three makes on the fly, one variant per side and kind of mesh; link them too.
  // They stay alive until the interior goes: a material that is disposed takes its programs with it.
  const first = keepers.length === 0
  const box = new THREE.BoxGeometry(1, 1, 1)
  const depths = first
    ? [THREE.FrontSide, THREE.BackSide, THREE.DoubleSide].map((side) => new THREE.MeshDepthMaterial({ side }))
    : []
  keepers.push(...depths)
  const casters = depths.flatMap((depth) => {
    const coloured = new THREE.InstancedMesh(box, depth, 1)
    coloured.setColorAt(0, new THREE.Color())
    return [new THREE.Mesh(box, depth), new THREE.InstancedMesh(box, depth, 1), coloured]
  })
  // The shadow pass draws into a render target, whose colour space is part of a program's key: link those under one.
  const target = new THREE.WebGLRenderTarget(1, 1)
  const previous = gl.getRenderTarget()
  try {
    // Set the programs up a few at a time, one batch per frame, so no single task is long; they link in parallel meanwhile.
    const linking: Promise<unknown>[] = []
    const queue = [
      ...objectsPerMaterial(scene).map((object) => ({ object, depth: false })),
      ...casters.map((object) => ({ object, depth: true }))
    ]
    while (queue.length > 0) {
      await nextFrame()
      if (!alive()) return false
      const begun = performance.now()
      show(true)
      // With reduced motion nothing moves, so there is no frame to protect: set everything up at once.
      while (queue.length > 0 && (fast || performance.now() - begun < 12)) {
        const { object, depth } = queue.shift()!
        gl.setRenderTarget(depth ? target : previous)
        linking.push(gl.compileAsync(object, camera, scene))
      }
      gl.setRenderTarget(previous)
      show(false)
    }
    // One texture per frame: decode it off the main thread (as a flipped bitmap, which uploads as a plain copy), then upload it.
    for (const texture of texturesOf(room)) {
      if (!fast) await nextFrame()
      if (!alive()) return false
      await toBitmap(texture)
      if (!fast) await nextFrame()
      if (!alive()) return false
      gl.initTexture(texture)
    }
    await Promise.all(linking)
    for (let i = 0; i < (fast ? 1 : 8); i++) await nextFrame()
    if (!alive()) return false
    // Draw the room for real, a few parts a frame, so its geometry and textures are on the GPU before it is shown. This runs inside
    // the canvas's own frame callback, just before its draw, so nothing drawn here is ever presented.
    const seen = new THREE.PerspectiveCamera(50, 1, 0.05, 200)
    const centre = room.getWorldPosition(new THREE.Vector3())
    seen.position.copy(centre).add(new THREE.Vector3(0, 8, 12))
    seen.lookAt(centre)
    seen.updateMatrixWorld()
    const parts = [...room.children]
    const wasVisible = parts.map((part) => part.visible)
    // The first pass draws no part: it only creates the shadow map and the lit tower, the heaviest one-time work.
    for (let at = fast ? 0 : -5; at < parts.length; at += fast ? parts.length : 5) {
      if (!alive()) return false
      await inFrame(() => {
        try {
          parts.forEach((part, i) => (part.visible = wasVisible[i]! && i >= at && i < at + (fast ? parts.length : 5)))
          show(true)
          gl.render(scene, seen)
        } finally {
          show(false)
          parts.forEach((part, i) => (part.visible = wasVisible[i]!))
        }
      })
    }
    return alive()
  } finally {
    gl.setRenderTarget(previous)
    show(false)
    box.dispose()
    target.dispose()
    casters.forEach((caster) => (caster as THREE.InstancedMesh).dispose?.())
  }
}

interface Spec {
  key: string
  pack: Manifest['packs'][string] | undefined
  finish: Finish | undefined
  placed: ReturnType<typeof placeFurniture>
  prefix: string
  finishId: string
}

/**
 * One finish of the unit: its shell and furniture. It mounts hidden, loads everything, links every shader program under
 * the final lights, uploads its textures one per frame and draws the shadow pass once off screen, and only then reports
 * ready, so the first real frame that shows it does no heavy work.
 */
function Room({
  spec,
  plan,
  tier,
  sky,
  visible,
  lights,
  models,
  keepers,
  failed,
  onReady
}: {
  spec: Spec
  plan: PlanJson
  tier: Tier
  sky: THREE.Texture
  visible: boolean
  lights: RefObject<THREE.Group | null>
  models: RefObject<Map<string, THREE.Object3D>>
  keepers: RefObject<THREE.Material[]>
  failed: boolean
  onReady: (spec: Spec) => void
}) {
  const gl = useThree((st) => st.gl)
  const scene = useThree((st) => st.scene)
  const camera = useThree((st) => st.camera)
  const group = useRef<THREE.Group>(null)
  const [shell, setShell] = useState(failed || !spec.finish)
  const [furniture, setFurniture] = useState(0)
  // The furniture mounts a few pieces a frame, so cloning fifteen models is never one long task.
  const [mounted, setMounted] = useState(() => (reduced() ? spec.placed.length : 0))
  const { pack, finish, placed, prefix } = spec
  const expected = useMemo(() => placed.filter((p) => pack?.items[p.slot]).length, [placed, pack])
  const reportReady = useRef(onReady)
  const latestSpec = useRef(spec)
  useEffect(() => {
    latestSpec.current = spec
  })
  useEffect(() => {
    reportReady.current = onReady
  })
  // Steps that must run inside the canvas's frame callback, before its own draw, so they are never shown.
  const queued = useRef<(() => void) | null>(null)
  const waiting = useRef<(() => void) | null>(null)
  // Lets a prepare that is waiting for a frame go on (and find it is no longer wanted) when the room goes away.
  const releaseFrameStep = useCallback(() => {
    queued.current = null
    waiting.current?.()
    waiting.current = null
  }, [])
  useFrame(() => {
    const step = queued.current
    queued.current = null
    step?.()
  })
  useFrame(() => {
    if (mounted < spec.placed.length) setMounted((m) => m + 2)
  })
  const inFrame = useCallback(
    (step: () => void) =>
      new Promise<void>((resolve) => {
        waiting.current = resolve
        queued.current = () => {
          try {
            step()
          } catch (error) {
            console.warn('room preparation step failed', error)
          } finally {
            waiting.current = null
            resolve()
          }
        }
      }),
    []
  )
  const shellReady = useCallback(() => setShell(true), [])
  const furnitureDone = useCallback(() => setFurniture((n) => n + 1), [])

  useEffect(() => {
    if (!shell || furniture < expected) return
    let alive = true
    const g = group.current
    const lamps = lights.current
    if (!g || !lamps) return
    void prepareRoom(gl, scene, camera, g, lamps, () => alive, inFrame, reduced(), keepers.current)
      .then((done) => alive && done && reportReady.current(latestSpec.current))
      .catch((error) => {
        // Show the room the way it was drawn before the prepare step existed: everything uploads as it is first used.
        console.warn('room preparation failed, showing the room unprepared', error)
        if (alive) reportReady.current(latestSpec.current)
      })
    return () => {
      alive = false
      releaseFrameStep()
    }
  }, [releaseFrameStep, shell, furniture, expected, gl, scene, camera, lights, inFrame, keepers, spec.key])

  const flatShell = (
    <>
      <Floors plan={plan} tex={null} tile={1200} tier={tier} />
      <Walls plan={plan} tex={null} tile={1200} tier={tier} sky={sky} />
    </>
  )
  return (
    <group ref={group} visible={visible}>
      {failed || !finish ? (
        flatShell
      ) : (
        <Guard key={`${spec.finishId}:${spec.key}`} fallback={flatShell} onError={shellReady}>
          <Suspense fallback={flatShell}>
            <Textured plan={plan} finish={finish} tier={tier} prefix={prefix} sky={sky} onShell={shellReady} />
          </Suspense>
        </Guard>
      )}
      {pack
        ? placed.slice(0, mounted).map((p, i) => {
            const item = pack.items[p.slot]
            if (!item) return null
            const url = `/interior/${prefix}${item.glb}`
            return (
              <Guard key={`${p.slot}:${i}:${url}`} fallback={null} onError={furnitureDone}>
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
                      furnitureDone()
                    }}
                  />
                </Suspense>
              </Guard>
            )
          })
        : null}
    </group>
  )
}

export default function UnitInterior(props: UnitInteriorProps) {
  const { plan, tier, mode, place, shown } = props
  const [manifest, setManifest] = useState<Manifest | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    loadManifest().then(setManifest, () => setFailed(true))
  }, [])
  const frame = useFrameOf(plan, place)
  const vps = useMemo(() => viewpoints(plan), [plan])
  const sky = useSky()
  const invalidate = useThree((s) => s.invalidate)
  const gl = useThree((st) => st.gl)
  const models = useRef(new Map<string, THREE.Object3D>())
  const keepers = useRef<THREE.Material[]>([])
  const { env, envReady } = useEnvironment(gl)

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
  const key = `${props.finishId}:${mode}:${props.packId}`
  const spec = useMemo<Spec | null>(
    () => (manifest || failed ? { key, pack, finish, placed, prefix, finishId: props.finishId } : null),
    [key, manifest, failed, pack, finish, placed, prefix, props.finishId]
  )
  // Start fetching the room's textures and models now; the room itself mounts once the environment map is built.
  useEffect(() => {
    if (!spec?.finish) return
    const url = (f: string) => `/interior/${spec.prefix}${f}`
    const { finish: fin } = spec
    useTexture.preload([
      url(fin.floor),
      url(fin.wet),
      url(fin.wallNormal),
      ...(tier === 'desktop' ? [url(fin.floorNormal), url(fin.wetNormal)] : [])
    ])
    for (const p of spec.placed) {
      const item = spec.pack?.items[p.slot]
      if (item) useGLTF.preload(url(item.glb))
    }
  }, [spec, tier])
  // The room on show and the one the viewer asked for last. The asked-for room is set in a transition (React builds it in
  // slices); the one on show is set at once when its preparation ends. The list that is mounted is worked out from the two
  // on every render, so a late or replayed update can never leave it out of step with what is on show.
  const [liveSpec, setLiveSpec] = useState<Spec | null>(null)
  const [wantedSpec, setWantedSpec] = useState<Spec | null>(null)
  const live = liveSpec?.key ?? null
  const rooms = useMemo<Spec[]>(
    () =>
      liveSpec && wantedSpec && wantedSpec.key !== liveSpec.key
        ? [liveSpec, wantedSpec]
        : liveSpec
          ? [liveSpec]
          : wantedSpec
            ? [wantedSpec]
            : [],
    [liveSpec, wantedSpec]
  )
  const liveRef = useRef<Spec | null>(null)
  // A room that finishes after the viewer moved on must not take over, but is remembered (while it is still mounted) so
  // asking for it again shows it at once.
  const wanted = useRef<string | null>(null)
  const finished = useRef(new Map<string, Spec>())
  const ready = useRef(props.onReady)
  useEffect(() => {
    ready.current = props.onReady
  })
  const roomReady = useCallback(
    (done: Spec) => {
      finished.current.set(done.key, done)
      if (done.key !== wanted.current) return
      const first = liveRef.current === null
      liveRef.current = done
      setLiveSpec(done)
      if (first) ready.current()
      invalidate()
    },
    [invalidate]
  )
  useEffect(() => {
    finished.current.forEach((_, key) => {
      if (!rooms.some((r) => r.key === key)) finished.current.delete(key)
    })
  }, [rooms])
  useEffect(() => {
    if (!spec || !envReady) return
    wanted.current = spec.key
    const done = finished.current.get(spec.key)
    if (done && spec.key !== liveRef.current?.key) {
      setWantedSpec(done)
      roomReady(done)
      return
    }
    // A transition lets React build the room in slices between frames instead of one long task.
    startTransition(() => setWantedSpec(spec))
  }, [spec, envReady, roomReady])
  // While a room is being prepared the scene keeps drawing, so any stall shows up as a missed frame.
  const preparing = useRef(true)
  useEffect(() => {
    preparing.current = live === null || (spec !== null && spec.key !== live) || rooms.some((r) => r.key !== live)
  })
  useFrame(() => {
    if (preparing.current) invalidate()
    // While the camera walks in nothing that casts a shadow moves: draw the shadow map once at the reveal, then reuse it.
    shadowUpdates(gl, !(shown && props.walking.current))
  })
  useEffect(() => {
    if (shown) shadowUpdates(gl, false, true)
  }, [shown, gl])
  useEffect(
    () => () => {
      shadowUpdates(gl, true)
    },
    [gl]
  )
  const lights = useRef<THREE.Group>(null)
  useEffect(() => invalidate(), [invalidate, rooms, live, shown])
  // Once the viewer really leaves: free every model this visit loaded and forget it.
  useUnmount(() => {
    for (const [url, root] of models.current) {
      disposeTree(root, env)
      useGLTF.clear(url)
    }
    models.current.clear()
    keepers.current.forEach((m) => m.dispose())
    keepers.current = []
  })

  return (
    <>
      <Rig
        frame={frame}
        plan={plan}
        vps={vps}
        preset={props.preset}
        leaving={props.leaving}
        towerCam={props.towerCam}
        walking={props.walking}
        onEntered={props.onEntered}
        onExit={props.onExit}
      />
      <EnvCtx.Provider value={env}>
        <group ref={lights} visible={shown && live !== null}>
          <Lights tier={tier} frame={frame} plan={plan} center={place.center} />
        </group>
        <group position={place.center} rotation-y={place.back ? Math.PI : 0}>
          {tier === 'phone' && shown && live ? (
            <ContactShadows
              key={live}
              frames={1}
              position={[0, 0.003, 0]}
              scale={[frame.diag * frame.s * 1.2, frame.diag * frame.s * 1.2]}
              far={0.7}
              blur={2.5}
              opacity={0.5}
            />
          ) : null}
          <group scale={frame.s} position={[-frame.c.x * frame.s, SLAB_LIFT * frame.s, frame.c.y * frame.s]}>
            {envReady
              ? rooms.map((r) => (
                  <Room
                    key={r.key}
                    spec={r}
                    plan={plan}
                    tier={tier}
                    sky={sky}
                    visible={shown && live === r.key}
                    lights={lights}
                    models={models}
                    keepers={keepers}
                    failed={failed}
                    onReady={roomReady}
                  />
                ))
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
