import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { practiceServer } from '@/lib/practice'
import { detectTier } from './interior/tier'
import type { SceneColors } from './sceneColors'
import type { SiteModel } from './siteModel'

type WorldProps = { colors: SceneColors; site: SiteModel }
const GROUND_SIZE = 12000
const TILE_SIZE = 12
const LOW_DETAIL_KEY = 'mortar.salesChart.lowDetail'
let reducedInMemory = false

function reducedForSession() {
  try {
    return reducedInMemory || sessionStorage.getItem(LOW_DETAIL_KEY) === '1'
  } catch {
    return reducedInMemory
  }
}

/**
 * Drops to the light tier once, for the session, when rendered frames run slow. Frames render on demand,
 * so the rolling window covers the first still frames and every orbit, zoom and walk-in after them.
 */
export function DetailBudget({ onSlow }: { onSlow: () => void }) {
  const frames = useRef<number[]>([])
  const pending = useRef(0)
  const dropped = useRef(false)
  // The first frames after detail turns on compile shaders and upload textures; they say nothing about the GPU.
  const warmup = useRef(BUDGET_WINDOW)
  useEffect(() => () => cancelAnimationFrame(pending.current), [])
  useFrame(() => {
    if (dropped.current || pending.current || document.hidden) return
    const start = performance.now()
    pending.current = requestAnimationFrame(() => {
      pending.current = 0
      if (document.hidden) return
      const took = performance.now() - start
      if (warmup.current > 0) {
        warmup.current -= 1
        return
      }
      const samples = frames.current
      samples.push(took)
      if (samples.length > BUDGET_WINDOW) samples.shift()
      if (samples.length < BUDGET_WINDOW) return
      const sorted = [...samples].sort((first, second) => first - second)
      // 36 ms, not 33.3: a browser capped at 30 fps sits just over 33.3 ms and must keep full detail.
      if ((sorted[BUDGET_WINDOW / 2 - 1]! + sorted[BUDGET_WINDOW / 2]!) / 2 <= 36) return
      dropped.current = true
      try {
        // The Guided Tour saves nothing, so there the lower detail is kept in memory only.
        if (practiceServer()) reducedInMemory = true
        else sessionStorage.setItem(LOW_DETAIL_KEY, '1')
      } catch {
        reducedInMemory = true
      }
      onSlow()
    })
  })
  return null
}

const BUDGET_WINDOW = 12

/** Full detail off on the phone tier and on software renderers, where the HDRI and textures cost too much. */
export function supportsDetail(renderer: THREE.WebGLRenderer) {
  if (detectTier() === 'phone' || reducedForSession()) return false
  const context = renderer.getContext?.()
  if (!context) return false
  const info = context.getExtension('WEBGL_debug_renderer_info')
  const name = context.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? context.RENDERER)
  return !/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(name)
}

export function useRefreshShadows() {
  const get = useThree((state) => state.get)
  return useCallback(() => {
    const { gl, invalidate } = get()
    gl.shadowMap.needsUpdate = true
    invalidate()
  }, [get])
}

export function tiledTexture(texture: THREE.Texture) {
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.anisotropy = 4
  return texture
}

function MotionResolution() {
  const previous = useRef<{ matrix: THREE.Matrix4; zoom: number } | null>(null)
  const slow = useRef(false)
  const get = useThree((state) => state.get)
  useLayoutEffect(
    () => () => {
      const { gl, viewport } = get()
      if (gl.getPixelRatio() !== viewport.dpr) gl.setPixelRatio(viewport.dpr)
    },
    [get]
  )
  useFrame(({ camera, performance, viewport, gl }, delta) => {
    const last = previous.current
    const moving = last && (!last.matrix.equals(camera.matrixWorld) || last.zoom !== camera.zoom)
    if (last) {
      last.matrix.copy(camera.matrixWorld)
      last.zoom = camera.zoom
    } else {
      previous.current = { matrix: camera.matrixWorld.clone(), zoom: camera.zoom }
    }
    const regressed = performance.current < performance.max
    if (!regressed) slow.current = false
    if (moving) {
      if (regressed && delta > 0.08) slow.current = true
      performance.regress()
    }
    // Keep Canvas's configured DPR stable across React renders during motion.
    const full = viewport.dpr
    const ratio = moving || regressed ? full * (slow.current ? 0.6 : 0.8) : full
    if (gl.getPixelRatio() !== ratio) gl.setPixelRatio(ratio)
  })
  return null
}

function skyPixel(color: THREE.Color) {
  const rgb = color.getHex()
  return [rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255]
}

function radianceMap(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(image, 0, 0)
  const { data } = context.getImageData(0, 0, image.width, image.height)
  const radiance = Uint16Array.from({ length: 256 }, (_, code) => THREE.DataUtils.toHalfFloat(2 ** ((code - 128) / 16)))
  const pixels = new Uint16Array(data.length)
  for (let index = 0; index < data.length; index++) {
    pixels[index] = radiance[index % 4 === 3 ? 128 : data[index]]
  }
  const texture = new THREE.DataTexture(pixels, image.width, image.height, THREE.RGBAFormat, THREE.HalfFloatType)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.LinearSRGBColorSpace
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.flipY = true
  texture.needsUpdate = true
  return texture
}

function Reflections({ daylight }: { daylight: boolean }) {
  const get = useThree((state) => state.get)
  useLayoutEffect(() => {
    const { scene, invalidate } = get()
    const previous = scene.environmentIntensity
    scene.environmentIntensity = daylight ? 0.12 : 0.24
    invalidate()
    return () => {
      scene.environmentIntensity = previous
    }
  }, [get, daylight])
  useEffect(() => {
    const { scene, gl, invalidate } = get()
    let disposed = false
    let target: THREE.WebGLCubeRenderTarget | undefined
    const previous = scene.environment
    const image = new THREE.ImageLoader().load('/sales-chart/kiara_1_dawn.webp', rebuild)
    function rebuild() {
      if (disposed || !image.naturalWidth) return
      const source = radianceMap(image)
      if (!source) return
      const generator = new THREE.PMREMGenerator(gl)
      try {
        const next = generator.fromEquirectangular(source)
        scene.environment = next.texture
        target?.dispose()
        target = next
        invalidate()
      } finally {
        source.dispose()
        generator.dispose()
      }
    }
    gl.domElement.addEventListener('webglcontextrestored', rebuild)
    return () => {
      disposed = true
      gl.domElement.removeEventListener('webglcontextrestored', rebuild)
      if (scene.environment === target?.texture) scene.environment = previous
      target?.dispose()
    }
  }, [get])
  return null
}

function Paving({ colors, site }: WorldProps) {
  const invalidate = useThree((state) => state.invalidate)
  const [maps, setMaps] = useState<THREE.Texture[]>([])
  useEffect(() => {
    const loader = new THREE.TextureLoader()
    let loaded = 0
    let disposed = false
    const textures = ['diff', 'nor', 'rough'].map((map) => {
      const texture = loader.load(`/sales-chart/paving_${map}.webp`, () => {
        if (disposed || ++loaded !== textures.length) return
        setMaps(textures)
        invalidate()
      })
      tiledTexture(texture).repeat.setScalar(GROUND_SIZE / TILE_SIZE)
      if (map === 'diff') texture.colorSpace = THREE.SRGBColorSpace
      return texture
    })
    return () => {
      disposed = true
      textures.forEach((texture) => texture.dispose())
    }
  }, [invalidate])
  if (!maps.length) return null
  return (
    <mesh
      renderOrder={1}
      position={[0, site.bounds.min[1] - 0.01, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      receiveShadow
      raycast={() => null}
    >
      <planeGeometry args={[GROUND_SIZE, GROUND_SIZE]} />
      <meshStandardMaterial color={colors.paving} map={maps[0]} normalMap={maps[1]} roughnessMap={maps[2]} />
    </mesh>
  )
}

export function WorldEnvironment({
  colors,
  site,
  detailed,
  daylight
}: WorldProps & { detailed: boolean; daylight: boolean }) {
  const get = useThree((state) => state.get)
  useLayoutEffect(() => {
    const { gl, invalidate } = get()
    gl.toneMapping = !detailed ? THREE.NoToneMapping : daylight ? THREE.LinearToneMapping : THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = daylight ? 0.94 : 1.35
    invalidate()
  }, [detailed, daylight, get])
  const fog = useRef<THREE.Fog>(null)
  const [initialHorizon] = useState(colors.horizon)
  useFrame(({ camera }) => {
    camera.updateMatrixWorld()
    if (!fog.current) return
    // Only the furthest corner's view-space depth sets the fog range.
    const { min, max } = site.bounds
    const view = camera.matrixWorldInverse.elements
    const depth =
      view[2] * (view[2] < 0 ? max[0] : min[0]) +
      view[6] * (view[6] < 0 ? max[1] : min[1]) +
      view[10] * (view[10] < 0 ? max[2] : min[2]) +
      view[14]
    fog.current.near = -depth + (daylight ? 60 : 0)
    fog.current.far = fog.current.near + (daylight ? 480 : 280)
  }, -0.5)
  const sky = useMemo(() => new Uint8Array(12), [])
  const texture = useRef<THREE.DataTexture>(null)
  useLayoutEffect(() => {
    const horizon = skyPixel(new THREE.Color(colors.horizon))
    sky.set([...horizon, ...horizon, ...skyPixel(new THREE.Color(colors.zenith))])
    if (texture.current) texture.current.needsUpdate = true
    get().invalidate()
  }, [colors.horizon, colors.zenith, sky, get])
  return (
    <>
      {detailed && <MotionResolution />}
      <fog ref={fog} attach="fog" args={[initialHorizon]} color={colors.horizon} />
      <dataTexture
        ref={texture}
        attach="background"
        args={[sky, 1, 3]}
        colorSpace={THREE.SRGBColorSpace}
        minFilter={THREE.LinearFilter}
        magFilter={THREE.LinearFilter}
      />
      {detailed && site.roads.length >= 2 && (
        <>
          <Reflections daylight={daylight} />
          <Paving colors={colors} site={site} />
        </>
      )}
    </>
  )
}
