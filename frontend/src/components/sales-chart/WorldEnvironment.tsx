import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { detectTier } from './interior/tier'
import type { SceneColors } from './sceneColors'
import type { SiteModel } from './siteModel'
import type { Box } from './towerModel'

type WorldProps = { colors: SceneColors; site: SiteModel }
const GROUND_SIZE = 12000
const TILE_SIZE = 12

/** Full detail off on the phone tier and on software renderers, where the HDRI and textures cost too much. */
export function supportsDetail(renderer: THREE.WebGLRenderer) {
  if (detectTier() === 'phone') return false
  const context = renderer.getContext?.()
  if (!context) return false
  const info = context.getExtension('WEBGL_debug_renderer_info')
  const name = context.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? context.RENDERER)
  return !/swiftshader|llvmpipe|softpipe|software rasterizer/i.test(name)
}

export function useWorldDetail() {
  const renderer = useThree((state) => state.gl)
  const [detailed] = useState(() => supportsDetail(renderer))
  return detailed
}

function skyPixel(color: string) {
  const rgb = new THREE.Color(color).getHex()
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

function Reflections() {
  const scene = useThree((state) => state.scene)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    let disposed = false
    let texture: THREE.DataTexture | null = null
    const intensity = scene.environmentIntensity
    new THREE.ImageLoader().load('/sales-chart/kiara_1_dawn.webp', (image) => {
      if (disposed) return
      texture = radianceMap(image)
      if (!texture) return
      scene.environment = texture
      scene.environmentIntensity = 0.24
      invalidate()
    })
    return () => {
      disposed = true
      if (texture && scene.environment === texture) {
        scene.environment = null
        scene.environmentIntensity = intensity
      }
      texture?.dispose()
    }
  }, [scene, invalidate])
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
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping
      texture.repeat.setScalar(GROUND_SIZE / TILE_SIZE)
      texture.anisotropy = 4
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

function boundary(site: SiteModel) {
  const { min, max } = site.bounds
  const trunks: Box[] = []
  const crowns: Box[] = []
  const posts: Box[] = []
  const lamps: Box[] = []
  for (const edge of [min[0] - 5, max[0] + 5]) {
    for (const end of [min[2] + 12, max[2] - 12]) {
      for (const offset of [-7, 0, 7]) {
        const east = edge + (offset === 0 ? 1.5 : -1.5)
        const north = end + offset
        const height = 3.8 + offset / 10
        trunks.push({ center: [east, min[1] + height / 2, north], size: [0.22, height, 0.22] })
        crowns.push({ center: [east, min[1] + height + 1, north], size: [3, height * 0.72, 2.8] })
      }
    }
  }
  const [main, side] = site.roads
  const lamp = (east: number, north: number) => {
    posts.push({ center: [east, 3.1, north], size: [0.12, 6, 0.12] })
    lamps.push({ center: [east, 6.25, north], size: [0.62, 0.3, 0.62] })
  }
  for (let east = min[0] + 14; east < max[0] - 10; east += 28) lamp(east, main.max[1] + 0.65)
  for (let north = min[2] + 14; north < main.min[1]; north += 28) lamp(side.max[0] + 1.5, north)
  return { trunks, crowns, posts, lamps }
}

function Instances({
  parts,
  color,
  round = false,
  lit = false
}: {
  parts: Box[]
  color: string
  round?: boolean
  lit?: boolean
}) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((state) => state.invalidate)
  useLayoutEffect(() => {
    const batch = mesh.current
    if (!batch) return
    const matrix = new THREE.Matrix4()
    parts.forEach(({ center, size }, index) =>
      batch.setMatrixAt(index, matrix.makeScale(...size).setPosition(...center))
    )
    batch.instanceMatrix.needsUpdate = true
    batch.computeBoundingSphere()
    invalidate()
  }, [parts, invalidate])
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, parts.length]}
      castShadow={!lit}
      receiveShadow={!lit}
      raycast={() => null}
    >
      {round ? <sphereGeometry args={[1, 10, 7]} /> : <cylinderGeometry args={[0.72, 1, 1, 8]} />}
      {lit ? <meshBasicMaterial color={color} toneMapped={false} /> : <meshStandardMaterial color={color} />}
    </instancedMesh>
  )
}

function Landscape({ colors, site }: WorldProps) {
  const parts = useMemo(() => boundary(site), [site])
  return (
    <>
      <Paving colors={colors} site={site} />
      <Instances parts={parts.trunks} color={colors.trunk} />
      <Instances parts={parts.crowns} color={colors.foliage} round />
      <Instances parts={parts.posts} color={colors.band} />
      <Instances parts={parts.lamps} color={colors.sky} round lit />
    </>
  )
}

export function WorldEnvironment({ colors, site, detailed }: WorldProps & { detailed: boolean }) {
  const get = useThree((state) => state.get)
  useLayoutEffect(() => {
    const { gl, invalidate } = get()
    if (!detailed) gl.toneMapping = THREE.NoToneMapping
    invalidate()
  }, [detailed, colors, get])
  const [drawn, setDrawn] = useState(false)
  const fog = useRef<THREE.Fog>(null)
  const viewBounds = useMemo(() => new THREE.Box3(), [])
  useFrame(({ camera }) => {
    if (detailed && !drawn) setDrawn(true)
    if (!fog.current) return
    camera.updateMatrixWorld()
    viewBounds.min.set(...site.bounds.min)
    viewBounds.max.set(...site.bounds.max)
    viewBounds.applyMatrix4(camera.matrixWorldInverse)
    fog.current.near = -viewBounds.min.z
    fog.current.far = fog.current.near + 280
  })
  const sky = useMemo(() => {
    const horizon = skyPixel(colors.horizon)
    return new Uint8Array([...horizon, ...horizon, ...skyPixel(colors.zenith)])
  }, [colors])
  return (
    <>
      <fog ref={fog} attach="fog" args={[colors.horizon, 500, 780]} />
      <dataTexture
        attach="background"
        args={[sky, 1, 3]}
        colorSpace={THREE.SRGBColorSpace}
        minFilter={THREE.LinearFilter}
        magFilter={THREE.LinearFilter}
        needsUpdate
      />
      {drawn && site.roads.length >= 2 && (
        <>
          <Reflections />
          <Landscape colors={colors} site={site} />
        </>
      )}
    </>
  )
}
